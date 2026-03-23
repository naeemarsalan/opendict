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

    // Subscribe to the main notify characteristic
    this.notifySub = this.device.monitorCharacteristicForService(
      PLAUD_SERVICE_UUID,
      NOTIFY_CHAR_UUID,
      (error, characteristic) => {
        if (error) {
          console.warn('Notification error:', error.message);
          return;
        }
        if (!characteristic?.value) return;

        const data = Buffer.from(characteristic.value, 'base64');
        this.handleNotification(new Uint8Array(data));
      },
    );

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
    // If encryption is active, decrypt first
    if (this.crypto) {
      try {
        data = this.crypto.decrypt(data);
      } catch (err) {
        console.warn('Decryption error:', err);
        return;
      }
    }

    const packetType = parsePacketType(data);

    if (packetType === PACKET_TYPE.FILE_DATA) {
      // File data packet — forward to file sync handler
      this.fileDataHandler?.(data);
      return;
    }

    if (packetType === PACKET_TYPE.COMMAND) {
      const cmdId = parseCommandId(data);
      const handler = this.commandQueue.get(cmdId);
      if (handler) {
        if (!handler.streaming) {
          this.commandQueue.delete(cmdId);
        }
        handler.resolve(data);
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
      dataToSend = this.crypto.encrypt(packet);
    }

    const base64Data = Buffer.from(dataToSend).toString('base64');
    await this.device.writeCharacteristicWithResponseForService(
      PLAUD_SERVICE_UUID,
      WRITE_CHAR_UUID,
      base64Data,
    );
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
  ): Promise<HandshakeResponse> {
    this.portVersion = portVersion;

    // Step 1: Enable notifications
    await this.enableNotifications();

    // Step 2: Pre-handshake for v20+ devices
    if (portVersion >= 20 && snSignature && rsaPublicKey && rsaPrivateKey) {
      this.emitState('pre_handshake');
      this.crypto = new PlaudCrypto();
      await this.crypto.performPreHandshake(
        this,
        snSignature,
        rsaPublicKey,
        rsaPrivateKey,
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
