// Original packet assembly code for the PLAUD BLE protocol.
// Implements little-endian binary encoding for all command packets.

import {CMD, PACKET_TYPE, MTU_INDICATOR, CHUNK_SIZE} from './constants';

/**
 * Write a uint16 in little-endian at the given offset.
 */
export function writeUint16LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >> 8) & 0xff;
}

/**
 * Write a uint32 in little-endian at the given offset.
 */
export function writeUint32LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >> 8) & 0xff;
  buf[offset + 2] = (value >> 16) & 0xff;
  buf[offset + 3] = (value >> 24) & 0xff;
}

/**
 * Concatenate multiple Uint8Arrays into one.
 */
export function concatBuffers(...buffers: Uint8Array[]): Uint8Array {
  const totalLength = buffers.reduce((sum, b) => sum + b.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const buf of buffers) {
    result.set(buf, offset);
    offset += buf.length;
  }
  return result;
}

/**
 * Encode a string as zero-padded bytes to a fixed length.
 */
export function zeroPadString(str: string, length: number): Uint8Array {
  const buf = new Uint8Array(length);
  for (let i = 0; i < Math.min(str.length, length); i++) {
    buf[i] = str.charCodeAt(i);
  }
  return buf;
}

/**
 * Build a standard command packet: [type, cmdId_lo, cmdId_hi, ...payload]
 */
export function buildCommandPacket(cmdId: number, payload?: Uint8Array): Uint8Array {
  const header = new Uint8Array(3);
  header[0] = PACKET_TYPE.COMMAND;
  writeUint16LE(header, 1, cmdId);
  return payload ? concatBuffers(header, payload) : header;
}

/**
 * Build the Handshake command (0x01).
 * Sends bind token, MTU indicator, and port version.
 */
export function buildHandshakePacket(
  bindToken: string,
  portVersion: number,
): Uint8Array {
  const tokenLength = portVersion >= 9 ? 32 : 16;
  const tokenBytes = zeroPadString(bindToken, tokenLength);
  // Spec order: MTU indicator + [portVersion if >= 3] + token
  const parts: Uint8Array[] = [MTU_INDICATOR];
  if (portVersion >= 3) {
    parts.push(new Uint8Array([portVersion & 0xff]));
  }
  parts.push(tokenBytes);
  const payload = concatBuffers(...parts);
  return buildCommandPacket(CMD.HANDSHAKE, payload);
}

/**
 * Build the Two-Handshake command (for portVersion >= 20).
 * Same as handshake but appends 8-byte SSN.
 */
export function buildTwoHandshakePacket(
  bindToken: string,
  portVersion: number,
  ssn: string,
): Uint8Array {
  const tokenLength = portVersion >= 9 ? 32 : 16;
  const tokenBytes = zeroPadString(bindToken, tokenLength);
  const ssnBytes = zeroPadString(ssn, 8);
  // Spec order: MTU indicator + portVersion + token + SSN
  const payload = concatBuffers(
    MTU_INDICATOR,
    new Uint8Array([portVersion & 0xff]),
    tokenBytes,
    ssnBytes,
  );
  return buildCommandPacket(CMD.HANDSHAKE, payload);
}

/**
 * Build the SyncTime command (0x04).
 * Sends current Unix timestamp and timezone offset.
 */
export function buildSyncTimePacket(): Uint8Array {
  const now = Math.floor(Date.now() / 1000);
  const tzOffsetMinutes = new Date().getTimezoneOffset();
  const tzOffsetHours = Math.round(-tzOffsetMinutes / 60);

  const payload = new Uint8Array(5);
  writeUint32LE(payload, 0, now);
  payload[4] = tzOffsetHours & 0xff;
  return buildCommandPacket(CMD.SYNC_TIME, payload);
}

/**
 * Build the GetFileList command (0x0A).
 */
export function buildGetFileListPacket(fileType: number): Uint8Array {
  return buildCommandPacket(CMD.GET_FILE_LIST, new Uint8Array([fileType]));
}

/**
 * Build the FileSyncPrepare command (0x14).
 */
export function buildFileSyncPreparePacket(fileType: number, fileIndex: number): Uint8Array {
  return buildCommandPacket(CMD.FILE_SYNC_PREPARE, new Uint8Array([fileType, fileIndex]));
}

/**
 * Build the SyncFileHead command (0x1C).
 * Initiates or resumes file data streaming.
 */
export function buildSyncFileHeadPacket(
  sessionId: number,
  startPosition: number,
  fileSize: number,
): Uint8Array {
  const payload = new Uint8Array(12);
  writeUint32LE(payload, 0, sessionId);
  writeUint32LE(payload, 4, startPosition);
  writeUint32LE(payload, 8, fileSize);
  return buildCommandPacket(CMD.SYNC_FILE_HEAD, payload);
}

/**
 * Build the FileSyncStop command (0x16).
 */
export function buildFileSyncStopPacket(sessionId: number, reason: number): Uint8Array {
  const payload = new Uint8Array(5);
  writeUint32LE(payload, 0, sessionId);
  payload[4] = reason;
  return buildCommandPacket(CMD.FILE_SYNC_STOP, payload);
}

/**
 * Build the GetDeviceInfo command (0x09).
 */
export function buildGetDeviceInfoPacket(): Uint8Array {
  return buildCommandPacket(CMD.GET_DEVICE_INFO);
}

/**
 * Build the GetStorageInfo command (0x0D).
 */
export function buildGetStorageInfoPacket(): Uint8Array {
  return buildCommandPacket(CMD.GET_STORAGE_INFO);
}

/**
 * Build a pre-handshake chunk packet (0xFE10/0xFE20 for SN, 0xFE12 for RSA pubkey).
 * Data is sent in 100-byte chunks.
 * 
 * Packet structure (matches si.d0.java):
 * - Byte 0: Type (0x01)
 * - Bytes 1-2: Command ID (uint16 LE, e.g., 0xFE12)
 * - Byte 3: Chunk index
 * - Byte 4: Total chunks
 * - Bytes 5+: Data (up to 100 bytes)
 */
export function buildPreHandshakeChunk(
  cmdId: number,
  totalChunks: number,
  chunkIndex: number,
  chunkData: Uint8Array,
): Uint8Array {
  const payload = concatBuffers(
    new Uint8Array([chunkIndex, totalChunks]), // Bytes 3-4: index first, then total
    chunkData,                                 // Bytes 5+: data
  );
  return buildCommandPacket(cmdId, payload);
}

/**
 * Split data into chunks for pre-handshake transmission.
 */
export function splitIntoChunks(data: Uint8Array, chunkSize: number = CHUNK_SIZE): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    chunks.push(data.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Encode a base64 string to Uint8Array.
 */
export function base64ToBytes(base64: string): Uint8Array {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encode Uint8Array to base64.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
