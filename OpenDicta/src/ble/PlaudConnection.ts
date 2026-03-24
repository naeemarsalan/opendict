// Original BLE connection state machine for the PLAUD protocol.
// Implements the full handshake sequence from scan to connected state.

import {BleManager, Device, Subscription} from 'react-native-ble-plx';
import {Buffer} from 'buffer';
import {
  PLAUD_SERVICE_UUID,
  NOTIFY_CHAR_UUID,
  WRITE_CHAR_UUID,
  BATTERY_SERVICE_UUID,
  BATTERY_CHAR_UUID,
  CMD,
  PACKET_TYPE,
  HANDSHAKE_STATUS,
  SYNC_TIME_RETRY_COUNT,
  STREAMING_COMMANDS,
} from './constants';
import {
  buildHandshakePacket,
  buildTwoHandshakePacket,
  buildSyncTimePacket,
} from './PacketBuilder';
import {
  parsePacketType,
  parseCommandId,
  parseHandshakeResponse,
  parseSsnResponse,
  readUint16LE,
  type HandshakeResponse,
} from './PacketParser';
import {PlaudCrypto} from './PlaudCrypto';
import type {ConnectionState} from '../models/Device';

type NotificationHandler = (data: Uint8Array) => void;
type CommandResponseResolver = {
  resolve: (data: Uint8Array) => void;
  reject: (error: Error) => void;
  streaming: boolean;
};

export class PlaudConnection {
  private bleManager: BleManager;
  private device: Device;
  private notifySub: Subscription | null = null;
  private batterySub: Subscription | null = null;
  private commandQueue: Map<number, CommandResponseResolver> = new Map();
  private fileDataHandler: NotificationHandler | null = null;
  private onBatteryUpdate: ((level: number) => void) | null = null;
  private onStateChange: ((state: ConnectionState) => void) | null = null;
  private crypto: PlaudCrypto | null = null;
  private portVersion = 0;
  private ssn = '';
  private _isConnected = false;

  constructor(bleManager: BleManager, device: Device) {
    this.bleManager = bleManager;
    this.device = device;
  }

  get isConnected(): boolean {
    return this._isConnected;
  }

  get devicePortVersion(): number {
    return this.portVersion;
  }

  /**
   * Set state change callback.
   */
  setStateChangeHandler(handler: (state: ConnectionState) => void): void {
    this.onStateChange = handler;
  }

  /**
   * Set battery update callback.
   */
  setBatteryHandler(handler: (level: number) => void): void {
    this.onBatteryUpdate = handler;
  }

  /**
   * Set handler for incoming file data packets.
   */
  setFileDataHandler(handler: NotificationHandler | null): void {
    this.fileDataHandler = handler;
  }

  private emitState(state: ConnectionState): void {
    this.onStateChange?.(state);
  }

  /**
   * Enable BLE notifications on the notify and battery characteristics.
   */
  async enableNotifications(): Promise<void> {
    this.emitState('enabling_notifications');

    // Subscribe to the main notify characteristic (0x1910 service)
    console.log(`[BLE DEBUG] Subscribing to notifications on ${PLAUD_SERVICE_UUID} / ${NOTIFY_CHAR_UUID}`);
    this.notifySub = this.device.monitorCharacteristicForService(
      PLAUD_SERVICE_UUID,
      NOTIFY_CHAR_UUID,
      (error, characteristic) => {
        if (error) {
          console.warn('Notification error (2bb0):', error.message);
          return;
        }
        if (!characteristic?.value) return;
        const data = Buffer.from(characteristic.value, 'base64');
        console.log(`[BLE DEBUG] <<< 2bb0 notify ${data.length}b`);
        this.handleNotification(new Uint8Array(data));
      },
    );

    // Also subscribe to the 000002fd service notify chars (Note Pro uses these)
    const FD_SERVICE = '000002fd-3c17-d293-8e48-14fe2e4da212';
    const FD_NOTIFY = '0000fd04-0000-1000-8000-00805f9b34fb';
    const FD_COMBO = '0000fd05-0000-1000-8000-00805f9b34fb';
    try {
      this.device.monitorCharacteristicForService(
        FD_SERVICE, FD_NOTIFY,
        (error, characteristic) => {
          if (error) { console.warn('Notification error (fd04):', error.message); return; }
          if (!characteristic?.value) return;
          const data = Buffer.from(characteristic.value, 'base64');
          const hex = Array.from(new Uint8Array(data).slice(0, 20)).map(b => b.toString(16).padStart(2, '0')).join(' ');
          console.log(`[BLE DEBUG] <<< fd04 notify ${data.length}b: ${hex}...`);
          this.handleNotification(new Uint8Array(data));
        },
      );
      console.log('[BLE DEBUG] Subscribed to fd04');
    } catch (e: any) {
      console.warn('[BLE DEBUG] fd04 subscribe failed:', e.message);
    }
    try {
      this.device.monitorCharacteristicForService(
        FD_SERVICE, FD_COMBO,
        (error, characteristic) => {
          if (error) { console.warn('Notification error (fd05):', error.message); return; }
          if (!characteristic?.value) return;
          const data = Buffer.from(characteristic.value, 'base64');
          const hex = Array.from(new Uint8Array(data).slice(0, 20)).map(b => b.toString(16).padStart(2, '0')).join(' ');
          console.log(`[BLE DEBUG] <<< fd05 notify ${data.length}b: ${hex}...`);
          this.handleNotification(new Uint8Array(data));
        },
      );
      console.log('[BLE DEBUG] Subscribed to fd05');
    } catch (e: any) {
      console.warn('[BLE DEBUG] fd05 subscribe failed:', e.message);
    }

    // Also subscribe to indicate char on 0x1910
    try {
      this.device.monitorCharacteristicForService(
        PLAUD_SERVICE_UUID,
        '0000b004-0000-1000-8000-00805f9b34fb',
        (error, characteristic) => {
          if (error) { console.warn('Indicate error (b004):', error.message); return; }
          if (!characteristic?.value) return;
          const data = Buffer.from(characteristic.value, 'base64');
          const hex = Array.from(new Uint8Array(data).slice(0, 20)).map(b => b.toString(16).padStart(2, '0')).join(' ');
          console.log(`[BLE DEBUG] <<< b004 indicate ${data.length}b: ${hex}...`);
          this.handleNotification(new Uint8Array(data));
        },
      );
      console.log('[BLE DEBUG] Subscribed to b004');
    } catch (e: any) {
      console.warn('[BLE DEBUG] b004 subscribe failed:', e.message);
    }

    // Subscribe to battery characteristic
    try {
      this.batterySub = this.device.monitorCharacteristicForService(
        BATTERY_SERVICE_UUID,
        BATTERY_CHAR_UUID,
        (error, characteristic) => {
          if (error) return;
          if (!characteristic?.value) return;
          const data = Buffer.from(characteristic.value, 'base64');
          if (data.length > 0) {
            this.onBatteryUpdate?.(data[0]);
          }
        },
      );
    } catch {
      // Battery service may not be available on all devices
    }
  }

  /**
   * Handle incoming notification data from the device.
   */
  private handleNotification(data: Uint8Array): void {
    // Log ALL incoming notifications for debugging
    const hex = Array.from(data.slice(0, Math.min(data.length, 30)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join(' ');
    console.log(`[BLE DEBUG] <<< Notify ${data.length} bytes: ${hex}${data.length > 30 ? '...' : ''}`);

    // If encryption is active, decrypt first (async)
    if (this.crypto) {
      this.crypto.decrypt(data).then(
        decrypted => this.processNotification(decrypted),
        err => console.warn('Decryption error:', err),
      );
      return;
    }

    this.processNotification(data);
  }

  private processNotification(data: Uint8Array): void {
    if (data.length < 2) return;

    // Pre-handshake responses have opcode directly at bytes 0-1 (no 0x01 type prefix)
    const rawOpcode = readUint16LE(data, 0);
    if (rawOpcode === CMD.PRE_HANDSHAKE_CNF || rawOpcode === CMD.SEND_RSA_PUBKEY ||
        rawOpcode === CMD.PRE_HANDSHAKE || rawOpcode === CMD.PRE_HANDSHAKE_NEW) {
      console.log(`[BLE DEBUG] Pre-handshake response opcode 0x${rawOpcode.toString(16)}`);
      const handler = this.commandQueue.get(rawOpcode);
      if (handler) {
        if (!handler.streaming) {
          this.commandQueue.delete(rawOpcode);
        }
        handler.resolve(data);
      }
      return;
    }

    // Regular command/data packets have 0x01 type prefix
    const packetType = parsePacketType(data);

    if (packetType === PACKET_TYPE.FILE_DATA) {
      this.fileDataHandler?.(data);
      return;
    }

    if (packetType === PACKET_TYPE.COMMAND) {
      const cmdId = parseCommandId(data);
      const handler = this.commandQueue.get(cmdId);
      if (handler) {
        console.log(`[BLE DEBUG] Found handler for cmd 0x${cmdId.toString(16)}`);
        if (!handler.streaming) {
          this.commandQueue.delete(cmdId);
        }
        handler.resolve(data);
      } else {
        console.log(`[BLE DEBUG] No handler for cmd 0x${cmdId.toString(16)}`);
      }
    }
  }

  /**
   * Write a command packet to the device.
   * Handles encryption wrapping if active.
   */
  async writeCommand(packet: Uint8Array): Promise<void> {
    let dataToSend = packet;
    if (this.crypto) {
      dataToSend = await this.crypto.encrypt(packet);
    }

    const base64Data = Buffer.from(dataToSend).toString('base64');
    const hex = Array.from(dataToSend).map(b => b.toString(16).padStart(2, '0')).join(' ');
    console.log(`[BLE DEBUG] >>> Writing ${dataToSend.length} bytes: ${hex}`);

    await this.device.writeCharacteristicWithoutResponseForService(
      PLAUD_SERVICE_UUID,
      WRITE_CHAR_UUID,
      base64Data,
    );
    console.log('[BLE DEBUG] >>> Write completed');
  }

  /**
   * Wait for a command response without sending anything.
   * Used when the command was already sent (e.g. pre-handshake chunks).
   */
  async waitForResponse(
    cmdId: number,
    timeoutMs: number = 10000,
  ): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.commandQueue.delete(cmdId);
        reject(new Error(`Wait for 0x${cmdId.toString(16)} timed out`));
      }, timeoutMs);

      this.commandQueue.set(cmdId, {
        resolve: (data: Uint8Array) => {
          clearTimeout(timer);
          resolve(data);
        },
        reject: (err: Error) => {
          clearTimeout(timer);
          reject(err);
        },
        streaming: false,
      });
    });
  }

  /**
   * Send a command and wait for its response.
   */
  async sendCommand(
    packet: Uint8Array,
    cmdId: number,
    timeoutMs: number = 10000,
  ): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      const streaming = STREAMING_COMMANDS.has(cmdId);

      const timer = setTimeout(() => {
        this.commandQueue.delete(cmdId);
        reject(new Error(`Command 0x${cmdId.toString(16)} timed out`));
      }, timeoutMs);

      this.commandQueue.set(cmdId, {
        resolve: (data: Uint8Array) => {
          clearTimeout(timer);
          resolve(data);
        },
        reject: (err: Error) => {
          clearTimeout(timer);
          reject(err);
        },
        streaming,
      });

      this.writeCommand(packet).catch(err => {
        clearTimeout(timer);
        this.commandQueue.delete(cmdId);
        reject(err);
      });
    });
  }

  /**
   * Run the full connection sequence.
   */
  async performFullHandshake(
    bindToken: string,
    portVersion: number,
    snSignature?: string,
    rsaPublicKey?: string,
    rsaPrivateKey?: string,
    projectCode?: number,
  ): Promise<HandshakeResponse> {
    this.portVersion = portVersion;

    // Step 1: Enable notifications
    await this.enableNotifications();

    // Step 2: Pre-handshake for v20+ devices
    if (portVersion >= 20 && snSignature && rsaPublicKey && rsaPrivateKey) {
      this.emitState('pre_handshake');
      this.crypto = new PlaudCrypto();
      // Note Pro devices (project 881/888) use alternate opcode 0xFE20
      const isNotePro = projectCode === 881 || projectCode === 888;
      await this.crypto.performPreHandshake(
        this,
        snSignature,
        rsaPublicKey,
        rsaPrivateKey,
        isNotePro,
      );
    }

    // Step 3: Main handshake
    this.emitState('handshake');
    const handshakePacket = buildHandshakePacket(bindToken, portVersion);
    const response = await this.sendCommand(handshakePacket, CMD.HANDSHAKE);
    const hsResponse = parseHandshakeResponse(response);

    if (hsResponse.status !== HANDSHAKE_STATUS.SUCCESS) {
      const statusName = Object.entries(HANDSHAKE_STATUS).find(
        ([_, v]) => v === hsResponse.status,
      )?.[0];
      throw new Error(
        `Handshake failed: ${statusName || hsResponse.status}`,
      );
    }

    this.portVersion = hsResponse.portVersion;

    // Step 4: Two-handshake for v20+
    if (hsResponse.portVersion >= 20) {
      this.emitState('two_handshake');
      // Wait for SSN response (comes as cmd 0x02)
      const ssnData = await this.sendCommand(
        new Uint8Array(0), // SSN is sent automatically after handshake
        CMD.GET_SSN,
        5000,
      ).catch(() => null);

      if (ssnData) {
        this.ssn = parseSsnResponse(ssnData);
        const twoHsPacket = buildTwoHandshakePacket(
          bindToken,
          hsResponse.portVersion,
          this.ssn,
        );
        await this.writeCommand(twoHsPacket);
      }
    }

    // Step 5: Sync time (retry up to 3 times)
    this.emitState('sync_time');
    let timeSynced = false;
    for (let attempt = 0; attempt < SYNC_TIME_RETRY_COUNT; attempt++) {
      try {
        const timePacket = buildSyncTimePacket();
        const timeResponse = await this.sendCommand(
          timePacket,
          CMD.SYNC_TIME,
          5000,
        );
        // Check for success status in response
        if (timeResponse.length > 3 && timeResponse[3] === 0) {
          timeSynced = true;
          break;
        }
      } catch {
        // Retry
      }
    }

    if (!timeSynced) {
      console.warn('Time sync failed after retries, continuing anyway');
    }

    this._isConnected = true;
    this.emitState('connected');
    return hsResponse;
  }

  /**
   * Disconnect from the device.
   */
  async disconnect(): Promise<void> {
    this._isConnected = false;
    this.notifySub?.remove();
    this.batterySub?.remove();
    this.commandQueue.clear();
    this.fileDataHandler = null;

    try {
      await this.device.cancelConnection();
    } catch {
      // Device may already be disconnected
    }

    this.emitState('disconnected');
  }
}
