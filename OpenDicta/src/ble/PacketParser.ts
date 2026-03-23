// Original packet parsing code for PLAUD BLE protocol responses.
// All parsing logic written from scratch based on discovered byte layouts.

import {PACKET_TYPE, EMPTY_PACKAGE_OFFSET} from './constants';

/**
 * Read a uint16 in little-endian from the given offset.
 */
export function readUint16LE(data: Uint8Array, offset: number): number {
  return data[offset] | (data[offset + 1] << 8);
}

/**
 * Read a uint32 in little-endian from the given offset.
 */
export function readUint32LE(data: Uint8Array, offset: number): number {
  return (
    (data[offset] |
      (data[offset + 1] << 8) |
      (data[offset + 2] << 16) |
      (data[offset + 3] << 24)) >>>
    0
  );
}

/**
 * Get the packet type (first byte).
 */
export function parsePacketType(data: Uint8Array): number {
  return data[0];
}

/**
 * Get the command ID from a command response (bytes 1-2, uint16 LE).
 */
export function parseCommandId(data: Uint8Array): number {
  return readUint16LE(data, 1);
}

// --- Handshake Response ---

export interface HandshakeResponse {
  status: number;
  portVersion: number;
  timezone: number;
  audioChannel: number;
  supportWifi: boolean;
  noNsAgc: boolean;
  isOggAudio: boolean;
  versionType: string;
  firmwareVersion: string;
}

/**
 * Parse a handshake response packet.
 * Layout: [type(1), cmdId(2), status(1), portVersion(2), timezone(1), reserved(1),
 *          audioChannel(1), supportWifi(1), noNsAgc(1), isOggAudio(1), ...,
 *          versionType(1@len-4), versionNumber(3@len-3)]
 */
export function parseHandshakeResponse(data: Uint8Array): HandshakeResponse {
  const status = data[3];
  const portVersion = readUint16LE(data, 4);
  const timezone = data[6];
  const audioChannel = data[8];
  const supportWifi = data[9] !== 0;
  const noNsAgc = data[10] !== 0;
  const isOggAudio = data[11] !== 0;

  const len = data.length;
  const versionType = len >= 4 ? String.fromCharCode(data[len - 4]) : 'V';
  const versionNum =
    len >= 3
      ? (data[len - 3] | (data[len - 2] << 8) | (data[len - 1] << 16))
      : 0;
  const firmwareVersion = `${versionType}${versionNum.toString().padStart(4, '0')}`;

  return {
    status,
    portVersion,
    timezone,
    audioChannel,
    supportWifi,
    noNsAgc,
    isOggAudio,
    versionType,
    firmwareVersion,
  };
}

// --- SSN Response ---

/**
 * Parse a GetSsnRsp to extract the serial number string.
 * SSN is a null-terminated string starting at byte 3, up to 55 chars.
 */
export function parseSsnResponse(data: Uint8Array): string {
  let end = 3;
  while (end < Math.min(data.length, 58) && data[end] !== 0) {
    end++;
  }
  const decoder = new TextDecoder('ascii');
  return decoder.decode(data.slice(3, end));
}

// --- File Data Packet ---

export interface FileDataPacket {
  sessionId: number;
  offset: number;
  chunkLength: number;
  data: Uint8Array;
}

/**
 * Parse a file data packet (Type 0x02) for portVersion >= 7.
 * Layout: [type(1), sessionId(4), offset(4), chunkLen(1), data...]
 */
export function parseFileDataPacket(data: Uint8Array): FileDataPacket {
  const sessionId = readUint32LE(data, 1);
  const offset = readUint32LE(data, 5);
  const chunkLength = data[9];
  const fileData = data.slice(10, 10 + chunkLength);
  return {sessionId, offset, chunkLength, data: fileData};
}

/**
 * Parse a file data packet for legacy portVersion < 7.
 * Layout: [type(1), offset(4), chunkLen(1), data...]
 */
export function parseFileDataPacketLegacy(data: Uint8Array): FileDataPacket {
  const offset = readUint32LE(data, 1);
  const chunkLength = data[5];
  const fileData = data.slice(6, 6 + chunkLength);
  return {sessionId: 0, offset, chunkLength, data: fileData};
}

/**
 * Check if a file data offset represents an empty/end-of-file package.
 */
export function isEmptyPackage(offset: number): boolean {
  return offset === EMPTY_PACKAGE_OFFSET;
}

/**
 * Parse the status byte from an empty package.
 * Status 1 = success/normal end, > 1 = error.
 */
export function parseEmptyPackageStatus(data: Uint8Array, portVersion: number): number {
  // Status byte follows the offset field
  const statusOffset = portVersion >= 7 ? 9 : 5;
  return data.length > statusOffset ? data[statusOffset] : 0;
}

// --- File List Response ---

export interface FileListEntry {
  fileType: number;
  fileIndex: number;
  fileSize: number;
  timestamp: number;
}

/**
 * Parse a GetFileList response into an array of file entries.
 * Response payload starts at byte 3; each entry is 10 bytes:
 * [fileType(1), fileIndex(1), fileSize(4), timestamp(4)]
 */
export function parseFileListResponse(data: Uint8Array): FileListEntry[] {
  const entries: FileListEntry[] = [];
  const payload = data.slice(3);
  const entrySize = 10;

  for (let i = 0; i + entrySize <= payload.length; i += entrySize) {
    entries.push({
      fileType: payload[i],
      fileIndex: payload[i + 1],
      fileSize: readUint32LE(payload, i + 2),
      timestamp: readUint32LE(payload, i + 6),
    });
  }

  return entries;
}

// --- FileSyncPrepare Response ---

export interface FileSyncPrepareResponse {
  sessionId: number;
  fileSize: number;
}

/**
 * Parse a FileSyncPrepare response.
 * Payload at byte 3: [sessionId(4), fileSize(4)]
 */
export function parseFileSyncPrepareResponse(data: Uint8Array): FileSyncPrepareResponse {
  return {
    sessionId: readUint32LE(data, 3),
    fileSize: readUint32LE(data, 7),
  };
}

// --- Pre-Handshake Response ---

export interface PreHandshakeChunkResponse {
  totalChunks: number;
  chunkIndex: number;
  data: Uint8Array;
}

/**
 * Parse a pre-handshake RSA response (0xFE12).
 * Layout: [type(1), cmdId(2), subCmdId(2), chunkIndex(1), totalChunks(1), data...]
 */
export function parsePreHandshakeResponse(data: Uint8Array): PreHandshakeChunkResponse {
  return {
    chunkIndex: data[5],
    totalChunks: data[6],
    data: data.slice(7),
  };
}
