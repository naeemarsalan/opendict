// Manages BLE connection lifecycle including caching credentials for fast reconnect.

import forge from 'node-forge';
import {PlaudBleManager} from './PlaudBleManager';
import {PlaudAPI} from '../plaud-sdk/PlaudAPI';
import {useDeviceStore} from '../store/useDeviceStore';
import type {Device} from '../models/Device';

interface CachedCredentials {
  snSignature: string;
  rsaPublicKey: string;
  rsaPrivateKey: string;
  serialNumber: string;
}

let cachedCreds: CachedCredentials | null = null;

export const ConnectionManager = {
  /**
   * Connect to a device, using cached credentials if available.
   */
  async connect(device: Device): Promise<void> {
    const store = useDeviceStore.getState();
    store.setConnectionState('connecting');

    try {
      let snSignature: string | undefined;
      let rsaPublicKey: string | undefined;
      let rsaPrivateKey: string | undefined;

      if (device.portVersion >= 20 && device.serialNumber) {
        // Reuse cached credentials if they match the same device
        if (cachedCreds && cachedCreds.serialNumber === device.serialNumber) {
          console.log('[BLE] Reusing cached credentials');
          snSignature = cachedCreds.snSignature;
          rsaPublicKey = cachedCreds.rsaPublicKey;
          rsaPrivateKey = cachedCreds.rsaPrivateKey;
        } else {
          // Generate new RSA key pair
          console.log('[BLE] Generating RSA key pair...');
          const keypair = forge.pki.rsa.generateKeyPair({bits: 2048});
          rsaPublicKey = forge.pki.publicKeyToPem(keypair.publicKey);
          rsaPrivateKey = forge.pki.privateKeyToPem(keypair.privateKey);
          console.log('[BLE] Generated RSA key pair');

          // Get SN signature
          console.log(`[BLE] Getting SN signature for ${device.serialNumber}`);
          snSignature = await PlaudAPI.getSnSignature(
            device.serialNumber,
            rsaPublicKey,
          );
          console.log('[BLE] Got SN signature');

          // Cache for reconnect
          cachedCreds = {
            snSignature,
            rsaPublicKey,
            rsaPrivateKey,
            serialNumber: device.serialNumber,
          };
        }
      }

      const connection = await PlaudBleManager.connect(device.id);
      connection.setStateChangeHandler(state => {
        store.setConnectionState(state);
      });
      connection.setBatteryHandler(level => {
        store.setBatteryLevel(level);
      });

      const hsResponse = await connection.performFullHandshake(
        device.bindToken,
        device.portVersion,
        snSignature,
        rsaPublicKey,
        rsaPrivateKey,
        device.projectCode,
      );
      console.log('[BLE] Handshake complete:', JSON.stringify(hsResponse));
    } catch (error: any) {
      console.error('[BLE] Connection failed:', error.message);
      store.setConnectionState('disconnected');
      throw error;
    }
  },

  /**
   * Reconnect to the last connected device.
   */
  async reconnect(): Promise<void> {
    const device = useDeviceStore.getState().connectedDevice;
    if (!device) {
      throw new Error('No device to reconnect to');
    }
    console.log(`[BLE] Reconnecting to ${device.name}...`);
    await this.connect(device);
  },

  /**
   * Clear cached credentials (e.g., on logout or device forget).
   */
  clearCache(): void {
    cachedCreds = null;
  },
};
