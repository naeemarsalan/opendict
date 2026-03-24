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

  get isReady(): boolean {
    return this.keys !== null;
  }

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
    console.log(`[PreHS] Using opcode 0x${preHandshakeCmd.toString(16)}`);

    // Step 1: Register for 0xFE11 confirmation, then send SN signature
    const confirmPromise = connection.waitForResponse(CMD.PRE_HANDSHAKE_CNF, 10000);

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

    // Step 2: Wait for 0xFE11 — device says "send me the RSA public key"
    console.log('[PreHS] Waiting for 0xFE11...');
    const confirmData = await confirmPromise;
    console.log(`[PreHS] Got 0xFE11 (${confirmData.length} bytes)`);

    // Step 3: Collect 0xFE12 response chunks, then send RSA public key
    const rsaResponseChunks: Map<number, Uint8Array> = new Map();
    let totalExpected = -1;

    const keyMaterialPromise = new Promise<Uint8Array>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Pre-handshake key exchange timed out'));
      }, 15000);

      // 0xFE12 responses come as notifications — handle via command queue streaming
      const origHandler = connection.commandQueue;
      connection.commandQueue.set(CMD.SEND_RSA_PUBKEY, {
        resolve: (data: Uint8Array) => {
          // Response format: bytes[0-1]=opcode, byte[2]=totalPackets, byte[3]=chunkIndex, bytes[4+]=data
          const total = data[2];
          const idx = data[3];
          const payload = data.slice(4);
          console.log(`[PreHS] Got 0xFE12 chunk ${idx}/${total} (${payload.length} bytes)`);
          rsaResponseChunks.set(idx, payload);
          totalExpected = total;

          if (rsaResponseChunks.size >= totalExpected) {
            clearTimeout(timeout);
            connection.commandQueue.delete(CMD.SEND_RSA_PUBKEY);
            const ordered: Uint8Array[] = [];
            for (let j = 0; j < totalExpected; j++) {
              const chunk = rsaResponseChunks.get(j);
              if (!chunk) {
                reject(new Error(`Missing chunk ${j}`));
                return;
              }
              ordered.push(chunk);
            }
            resolve(concatBuffers(...ordered));
          }
        },
        reject: (err: Error) => {
          clearTimeout(timeout);
          reject(err);
        },
        streaming: true, // Keep handler active for multiple chunks
      });
    });

    console.log('[PreHS] Sending RSA public key...');
    const pubKeyBytes = new Uint8Array(rsaPublicKeyPem.length);
    for (let i = 0; i < rsaPublicKeyPem.length; i++) {
      pubKeyBytes[i] = rsaPublicKeyPem.charCodeAt(i);
    }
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

    // Step 4: Wait for all 0xFE12 response chunks (encrypted session keys)
    console.log('[PreHS] Waiting for session keys...');
    const keyMaterial = await keyMaterialPromise;
    console.log(`[PreHS] Got ${keyMaterial.length} bytes of key material`);

    // Step 4: RSA decrypt the key material
    console.log(`[PreHS] RSA decrypting ${keyMaterial.length} bytes...`);
    const decrypted = await this.rsaDecrypt(keyMaterial, rsaPrivateKeyPem);
    console.log(`[PreHS] RSA decrypted: ${decrypted.length} bytes`);

    // Step 5: Extract session keys
    // Layout: key(32), nonce(12), AD(12), verification payload
    if (decrypted.length < 56) {
      throw new Error(`Decrypted key material too short: ${decrypted.length} bytes`);
    }

    this.keys = {
      key: decrypted.slice(0, 32),
      nonce: decrypted.slice(32, 44),
      ad: decrypted.slice(44, 56),
    };

    const keyHex = Array.from(this.keys.key.slice(0, 8)).map(b => b.toString(16).padStart(2, '0')).join('');
    const nonceHex = Array.from(this.keys.nonce).map(b => b.toString(16).padStart(2, '0')).join('');
    const adHex = Array.from(this.keys.ad).map(b => b.toString(16).padStart(2, '0')).join('');
    console.log(`[PreHS] Key(first 8): ${keyHex}, Nonce: ${nonceHex}, AD: ${adHex}`);

    // Step 6: Verify by checking for "PLAUD.AI" in the remaining bytes
    if (decrypted.length > 56) {
      const verificationBytes = decrypted.slice(56);
      console.log(`[PreHS] Verification ciphertext: ${verificationBytes.length} bytes`);
      try {
        const verifyResult = await this.chacha20Decrypt(verificationBytes);
        const verifyStr = Array.from(verifyResult).map(b => String.fromCharCode(b)).join('');
        console.log(`[PreHS] Verification result: "${verifyStr}"`);
        if (!verifyStr.includes('PLAUD.AI')) {
          console.error('[PreHS] VERIFICATION FAILED - keys may be wrong!');
        } else {
          console.log('[PreHS] Verification PASSED - keys are correct');
        }
      } catch (err: any) {
        console.error(`[PreHS] Verification decrypt FAILED: ${err.message}`);
      }
    } else {
      console.warn('[PreHS] No verification payload in decrypted data');
    }

    // Counter starts at 1 (matches decompiled r4.java: H=1, then H++ before first use → first packet counter=2)
    this.sendCounter = 1;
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

    // Counter INSIDE encryption (confirmed from decompiled r4.java line 1087-1093)
    const toEncrypt = concatBuffers(counterBytes, plaintext);
    const ptHex = Array.from(toEncrypt.slice(0, 20)).map(b => b.toString(16).padStart(2, '0')).join(' ');
    console.log(`[Crypto] Encrypting ${toEncrypt.length}b (counter=${this.sendCounter}): ${ptHex}...`);

    return this.chacha20Encrypt(toEncrypt);
  }

  /**
   * Decrypt an incoming packet.
   * ChaCha20-Poly1305 opens it, verifies sequence counter, returns inner payload.
   */
  async decrypt(ciphertext: Uint8Array): Promise<Uint8Array> {
    if (!this.keys) return ciphertext;

    // Entire blob is encrypted; counter is first 4 bytes of decrypted data
    const decrypted = await this.chacha20Decrypt(ciphertext);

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
