// Original encryption layer for PLAUD BLE protocol (portVersion >= 20).
// Uses ChaCha20-Poly1305 via a native iOS module (Apple CryptoKit)
// and RSA via a native module. No code from the APK is used.

import {NativeModules} from 'react-native';
import {CMD, CHUNK_SIZE} from './constants';
import {
  buildPreHandshakeChunk,
  splitIntoChunks,
  base64ToBytes,
  bytesToBase64,
  concatBuffers,
  writeUint32LE,
} from './PacketBuilder';
import {parsePreHandshakeResponse} from './PacketParser';
import type {PlaudConnection} from './PlaudConnection';

const {ChaCha20Module} = NativeModules;

interface SessionKeys {
  key: Uint8Array;   // 32 bytes
  nonce: Uint8Array; // 12 bytes
  ad: Uint8Array;    // 12 bytes
}

export class PlaudCrypto {
  private keys: SessionKeys | null = null;
  private sendCounter = 0;
  private receiveCounter = 0;

  /**
   * Perform the v20+ pre-handshake: send SN signature and RSA public key,
   * receive and decrypt session keys.
   */
  async performPreHandshake(
    connection: PlaudConnection,
    snSignatureBase64: string,
    rsaPublicKeyPem: string,
    rsaPrivateKeyPem: string,
  ): Promise<void> {
    // Step 1: Send SN signature in 100-byte chunks
    const snBytes = base64ToBytes(snSignatureBase64);
    const snChunks = splitIntoChunks(snBytes, CHUNK_SIZE);

    for (let i = 0; i < snChunks.length; i++) {
      const packet = buildPreHandshakeChunk(
        CMD.PRE_HANDSHAKE,
        snChunks.length,
        i,
        snChunks[i],
      );
      await connection.writeCommand(packet);
    }

    // Step 2: Send RSA public key in 100-byte chunks
    const pubKeyBytes = new TextEncoder().encode(rsaPublicKeyPem);
    const pubKeyChunks = splitIntoChunks(pubKeyBytes, CHUNK_SIZE);

    for (let i = 0; i < pubKeyChunks.length; i++) {
      const packet = buildPreHandshakeChunk(
        CMD.SEND_RSA_PUBKEY,
        pubKeyChunks.length,
        i,
        pubKeyChunks[i],
      );
      await connection.writeCommand(packet);
    }

    // Step 3: Receive encrypted session keys from device
    // The device responds with chunks containing RSA-encrypted key material.
    // We collect all chunks, reassemble, and RSA-decrypt.
    const responseChunks: Map<number, Uint8Array> = new Map();
    let totalExpected = -1;

    // Register a temporary handler for pre-handshake confirmation responses
    const keyMaterial = await new Promise<Uint8Array>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Pre-handshake key exchange timed out'));
      }, 15000);

      connection.setFileDataHandler(data => {
        try {
          const parsed = parsePreHandshakeResponse(data);
          totalExpected = parsed.totalChunks;
          responseChunks.set(parsed.chunkIndex, parsed.data);

          if (responseChunks.size >= totalExpected) {
            clearTimeout(timeout);
            // Reassemble in order
            const ordered: Uint8Array[] = [];
            for (let i = 0; i < totalExpected; i++) {
              const chunk = responseChunks.get(i);
              if (!chunk) {
                reject(new Error(`Missing pre-handshake chunk ${i}`));
                return;
              }
              ordered.push(chunk);
            }
            resolve(concatBuffers(...ordered));
          }
        } catch (err) {
          clearTimeout(timeout);
          reject(err);
        }
      });
    });

    connection.setFileDataHandler(null);

    // Step 4: RSA decrypt the key material
    const decrypted = await this.rsaDecrypt(keyMaterial, rsaPrivateKeyPem);

    // Step 5: Extract session keys
    // Layout: key(32), nonce(12), AD(12), verification payload
    if (decrypted.length < 56) {
      throw new Error('Decrypted key material too short');
    }

    this.keys = {
      key: decrypted.slice(0, 32),
      nonce: decrypted.slice(32, 44),
      ad: decrypted.slice(44, 56),
    };

    // Step 6: Verify by checking for "PLAUD.AI" in the remaining bytes
    if (decrypted.length > 56) {
      const verificationBytes = decrypted.slice(56);
      try {
        const verifyResult = await this.chacha20Decrypt(verificationBytes);
        const verifyStr = new TextDecoder().decode(verifyResult);
        if (!verifyStr.includes('PLAUD.AI')) {
          console.warn('Pre-handshake verification string mismatch');
        }
      } catch {
        console.warn('Pre-handshake verification decryption failed');
      }
    }

    this.sendCounter = 0;
    this.receiveCounter = 0;
  }

  /**
   * Encrypt a command packet for transmission.
   * Prepends 4-byte LE sequence counter, then ChaCha20-Poly1305 seals it.
   */
  encrypt(plaintext: Uint8Array): Uint8Array {
    if (!this.keys) return plaintext;

    this.sendCounter++;
    const counterBytes = new Uint8Array(4);
    writeUint32LE(counterBytes, 0, this.sendCounter);

    const toEncrypt = concatBuffers(counterBytes, plaintext);
    return this.chacha20EncryptSync(toEncrypt);
  }

  /**
   * Decrypt an incoming packet.
   * ChaCha20-Poly1305 opens it, verifies sequence counter, returns inner payload.
   */
  decrypt(ciphertext: Uint8Array): Uint8Array {
    if (!this.keys) return ciphertext;

    const decrypted = this.chacha20DecryptSync(ciphertext);

    // Verify and strip sequence counter
    const counter =
      decrypted[0] |
      (decrypted[1] << 8) |
      (decrypted[2] << 16) |
      (decrypted[3] << 24);

    if (counter <= this.receiveCounter) {
      console.warn(`Replay detected: got counter ${counter}, expected > ${this.receiveCounter}`);
    }
    this.receiveCounter = counter;

    return decrypted.slice(4);
  }

  /**
   * ChaCha20-Poly1305 encrypt using native module.
   */
  private chacha20EncryptSync(plaintext: Uint8Array): Uint8Array {
    if (!this.keys || !ChaCha20Module) {
      throw new Error('Encryption not available');
    }

    // This will be called asynchronously in practice via the native bridge
    // For synchronous path, we buffer and the native module handles it
    const result = ChaCha20Module.encryptSync(
      bytesToBase64(plaintext),
      bytesToBase64(this.keys.key),
      bytesToBase64(this.keys.nonce),
      bytesToBase64(this.keys.ad),
    );

    return base64ToBytes(result);
  }

  /**
   * ChaCha20-Poly1305 decrypt using native module.
   */
  private chacha20DecryptSync(ciphertext: Uint8Array): Uint8Array {
    if (!this.keys || !ChaCha20Module) {
      throw new Error('Decryption not available');
    }

    const result = ChaCha20Module.decryptSync(
      bytesToBase64(ciphertext),
      bytesToBase64(this.keys.key),
      bytesToBase64(this.keys.nonce),
      bytesToBase64(this.keys.ad),
    );

    return base64ToBytes(result);
  }

  /**
   * ChaCha20-Poly1305 decrypt (async version).
   */
  private async chacha20Decrypt(ciphertext: Uint8Array): Promise<Uint8Array> {
    if (!this.keys || !ChaCha20Module) {
      throw new Error('Decryption not available');
    }

    const result = await ChaCha20Module.decrypt(
      bytesToBase64(ciphertext),
      bytesToBase64(this.keys.key),
      bytesToBase64(this.keys.nonce),
      bytesToBase64(this.keys.ad),
    );

    return base64ToBytes(result);
  }

  /**
   * RSA decrypt using native module.
   */
  private async rsaDecrypt(
    data: Uint8Array,
    privateKeyPem: string,
  ): Promise<Uint8Array> {
    if (!ChaCha20Module?.rsaDecrypt) {
      throw new Error('RSA decryption not available');
    }

    const result = await ChaCha20Module.rsaDecrypt(
      bytesToBase64(data),
      privateKeyPem,
    );

    return base64ToBytes(result);
  }
}
