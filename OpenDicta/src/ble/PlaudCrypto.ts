// Original encryption layer for PLAUD BLE protocol (portVersion >= 20).
// Uses ChaCha20-Poly1305 via a native iOS module (Apple CryptoKit)
// and RSA via a native module. No code from the APK is used.

import forge from 'node-forge';
import {chacha20poly1305} from '@noble/ciphers/chacha';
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
   * 
   * @param isNotePro - If true, use alternate opcode 0xFE20 (for project 881/888 devices)
   */
  async performPreHandshake(
    connection: PlaudConnection,
    snSignatureBase64: string,
    rsaPublicKeyPem: string,
    rsaPrivateKeyPem: string,
    isNotePro: boolean = false,
  ): Promise<void> {
    // Use alternate opcode for Note Pro devices
    const preHandshakeCmd = isNotePro ? CMD.PRE_HANDSHAKE_NEW : CMD.PRE_HANDSHAKE;
    console.log(`[PreHS] Using opcode 0x${preHandshakeCmd.toString(16)} for ${isNotePro ? 'Note Pro' : 'standard'} device`);
    
    // Register to wait for response BEFORE sending anything
    const responsePromise = connection.waitForResponse(CMD.PRE_HANDSHAKE_CNF, 15000);

    // Step 1: Send SN signature in 100-byte chunks
    console.log('[PreHS] Sending SN signature...');
    const snBytes = base64ToBytes(snSignatureBase64);
    const snChunks = splitIntoChunks(snBytes, CHUNK_SIZE);

    for (let i = 0; i < snChunks.length; i++) {
      const packet = buildPreHandshakeChunk(
        preHandshakeCmd,
        snChunks.length,
        i,
        snChunks[i],
      );
      await connection.writeCommand(packet);
    }

    // Step 2: Set up response handler BEFORE sending RSA key
    // The device responds immediately with encrypted session keys
    const responseChunks: Map<number, Uint8Array> = new Map();
    let totalExpected = -1;

    const keyMaterialPromise = new Promise<Uint8Array>((resolve, reject) => {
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

    // Step 3: Send RSA public key in 100-byte chunks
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

    // Step 4: Wait for encrypted session keys from device
    const keyMaterial = await keyMaterialPromise;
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
        const verifyStr = Array.from(verifyResult).map(b => String.fromCharCode(b)).join('');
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
  async encrypt(plaintext: Uint8Array): Promise<Uint8Array> {
    if (!this.keys) return plaintext;

    this.sendCounter++;
    const counterBytes = new Uint8Array(4);
    writeUint32LE(counterBytes, 0, this.sendCounter);

    const toEncrypt = concatBuffers(counterBytes, plaintext);
    return this.chacha20Encrypt(toEncrypt);
  }

  /**
   * Decrypt an incoming packet.
   * ChaCha20-Poly1305 opens it, verifies sequence counter, returns inner payload.
   */
  async decrypt(ciphertext: Uint8Array): Promise<Uint8Array> {
    if (!this.keys) return ciphertext;

    const decrypted = await this.chacha20Decrypt(ciphertext);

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
   * ChaCha20-Poly1305 encrypt using @noble/ciphers (pure JS).
   */
  private async chacha20Encrypt(plaintext: Uint8Array): Promise<Uint8Array> {
    if (!this.keys) {
      throw new Error('Encryption not available');
    }

    const cipher = chacha20poly1305(this.keys.key, this.keys.nonce, this.keys.ad);
    return cipher.encrypt(plaintext);
  }

  /**
   * ChaCha20-Poly1305 decrypt using @noble/ciphers (pure JS).
   */
  private async chacha20Decrypt(ciphertext: Uint8Array): Promise<Uint8Array> {
    if (!this.keys) {
      throw new Error('Decryption not available');
    }

    const cipher = chacha20poly1305(this.keys.key, this.keys.nonce, this.keys.ad);
    return cipher.decrypt(ciphertext);
  }

  /**
   * RSA decrypt using node-forge (pure JS).
   */
  private async rsaDecrypt(
    data: Uint8Array,
    privateKeyPem: string,
  ): Promise<Uint8Array> {
    const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
    const encrypted = forge.util.binary.raw.encode(data);
    const decrypted = privateKey.decrypt(encrypted, 'RSAES-PKCS1-V1_5');
    const bytes = new Uint8Array(decrypted.length);
    for (let i = 0; i < decrypted.length; i++) {
      bytes[i] = decrypted.charCodeAt(i);
    }
    return bytes;
  }
}
