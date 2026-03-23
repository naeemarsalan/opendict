// Original BLE scanning and connection orchestrator.
// Uses react-native-ble-plx to interact with CoreBluetooth.

import {BleManager, Device, State} from 'react-native-ble-plx';
import {PLAUD_SERVICE_UUID, MANUFACTURER_CODES} from './constants';
import {PlaudConnection} from './PlaudConnection';
import {requestBlePermissions} from '../utils/permissions';

export interface ScannedPlaudDevice {
  id: string;
  name: string;
  rssi: number;
  macAddress: string;
  serialNumber: string;
  projectCode: number;
  portVersion: number;
}

class PlaudBleManagerImpl {
  private bleManager: BleManager;
  private connection: PlaudConnection | null = null;
  private isScanning = false;

  constructor() {
    this.bleManager = new BleManager();
  }

  /**
   * Wait for BLE to be powered on.
   */
  private async waitForPoweredOn(): Promise<void> {
    return new Promise((resolve, reject) => {
      const sub = this.bleManager.onStateChange(state => {
        if (state === State.PoweredOn) {
          sub.remove();
          resolve();
        } else if (state === State.Unauthorized || state === State.Unsupported) {
          sub.remove();
          reject(new Error(`BLE not available: ${state}`));
        }
      }, true);
    });
  }

  /**
   * Parse manufacturer data from advertisement to identify PLAUD devices.
   * Returns device info if it's a recognized PLAUD device, null otherwise.
   */
  private parseAdvertisement(device: Device): ScannedPlaudDevice | null {
    const manufacturerData = device.manufacturerData;
    if (!manufacturerData) return null;

    // Decode base64 manufacturer data
    let bytes: Uint8Array;
    try {
      const raw = atob(manufacturerData);
      bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        bytes[i] = raw.charCodeAt(i);
      }
    } catch {
      return null;
    }

    if (bytes.length < 4) return null;

    // BLE company ID is first 2 bytes (little-endian)
    const companyId = bytes[0] | (bytes[1] << 8);

    // Manufacturer-specific data starts after company ID (index 2+)
    // Project code is at bytes[3-4] LE in the raw data (offset 1-2 in mfg-specific)
    const projectCode = bytes.length > 4 ? (bytes[3] | (bytes[4] << 8)) : companyId;

    // Check if company ID OR project code matches known PLAUD codes
    if (!MANUFACTURER_CODES.includes(companyId) && !MANUFACTURER_CODES.includes(projectCode)) {
      return null;
    }

    // Port version offset depends on model:
    // Note Pro (881) and 888: byte offset 20 in raw data (18 in mfg-specific)
    // Other models: byte offset 17 in raw data (15 in mfg-specific)
    let portVersion = 0;
    if (projectCode === 881 || projectCode === 888) {
      portVersion = bytes.length > 20 ? bytes[20] : 0;
    } else {
      portVersion = bytes.length > 17 ? bytes[17] : 0;
    }

    console.log(
      `[BLE DEBUG] Ad parse: companyId=${companyId} projectCode=${projectCode} portVersion=${portVersion} rawLen=${bytes.length}`,
    );

    // Serial number from advertising data
    // For Note Pro (881): bytes 11-18 as uppercase hex string (e.g. "8810B30251258773")
    // Bytes 8-9 are flags, byte 10 is length (0x08), bytes 11-18 are SN
    let serialNumber = '';
    if (bytes.length >= 19) {
      serialNumber = Array.from(bytes.slice(11, 19))
        .map(b => b.toString(16).padStart(2, '0').toUpperCase())
        .join('');
    }

    return {
      id: device.id,
      name: device.name || device.localName || `PLAUD-${projectCode}`,
      rssi: device.rssi ?? -100,
      macAddress: device.id, // On iOS, device.id is a UUID (not MAC)
      serialNumber,
      projectCode,
      portVersion,
    };
  }

  /**
   * Scan for PLAUD BLE devices.
   */
  async startScan(
    onDeviceFound: (device: ScannedPlaudDevice) => void,
  ): Promise<void> {
    await requestBlePermissions();
    await this.waitForPoweredOn();

    if (this.isScanning) {
      this.bleManager.stopDeviceScan();
    }

    this.isScanning = true;

    this.bleManager.startDeviceScan(
      null, // scan all services, filter by manufacturer data
      {allowDuplicates: false},
      (error, device) => {
        if (error) {
          console.warn('Scan error:', error.message);
          return;
        }
        if (!device) return;

        // DEBUG: Log ALL discovered devices to diagnose scanning issues
        console.log(
          `[BLE DEBUG] Found: name=${device.name || device.localName || '(none)'} id=${device.id} rssi=${device.rssi} mfgData=${device.manufacturerData || '(none)'} serviceUUIDs=${JSON.stringify(device.serviceUUIDs)}`,
        );

        const plaudDevice = this.parseAdvertisement(device);
        if (plaudDevice) {
          onDeviceFound(plaudDevice);
        }
      },
    );
  }

  /**
   * Stop scanning.
   */
  stopScan(): void {
    if (this.isScanning) {
      this.bleManager.stopDeviceScan();
      this.isScanning = false;
    }
  }

  /**
   * Connect to a specific device and return a PlaudConnection for protocol operations.
   */
  async connect(deviceId: string): Promise<PlaudConnection> {
    await this.waitForPoweredOn();

    const device = await this.bleManager.connectToDevice(deviceId, {
      requestMTU: 512,
      timeout: 30000,
    });

    await device.discoverAllServicesAndCharacteristics();

    this.connection = new PlaudConnection(this.bleManager, device);
    return this.connection;
  }

  /**
   * Disconnect the currently connected device.
   */
  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.disconnect();
      this.connection = null;
    }
  }

  /**
   * Get the current active connection, if any.
   */
  getConnection(): PlaudConnection | null {
    return this.connection;
  }

  /**
   * Destroy the BLE manager (call on app shutdown).
   */
  destroy(): void {
    this.stopScan();
    this.bleManager.destroy();
  }
}

export const PlaudBleManager = new PlaudBleManagerImpl();
