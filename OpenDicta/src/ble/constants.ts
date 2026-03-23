// BLE Service and Characteristic UUIDs discovered from protocol analysis.
// All code in this file is original — only the byte-level protocol is reused.

export const PLAUD_SERVICE_UUID = '00001910-0000-1000-8000-00805f9b34fb';
export const NOTIFY_CHAR_UUID = '00002bb0-0000-1000-8000-00805f9b34fb';
export const WRITE_CHAR_UUID = '00002bb1-0000-1000-8000-00805f9b34fb';
export const BATTERY_SERVICE_UUID = '0000180f-0000-1000-8000-00805f9b34fb';
export const BATTERY_CHAR_UUID = '00002a19-0000-1000-8000-00805f9b34fb';
export const CCCD_UUID = '00002902-0000-1000-8000-00805f9b34fb';

// Manufacturer IDs found in BLE advertising data
// BLE company IDs and PLAUD project codes found in advertising data
// Company ID 93 (0x5D) is the BLE chip vendor; project codes are embedded in mfg data
export const MANUFACTURER_CODES = [93, 712, 880, 881, 882, 888];

// Command IDs — discovered byte values for each protocol command
export const CMD = {
  HANDSHAKE: 0x01,
  GET_SSN: 0x02,
  GET_DEVICE_STATUS: 0x03,
  SYNC_TIME: 0x04,
  RECORD_SWITCH: 0x05,
  GET_DEVICE_INFO: 0x09,
  GET_FILE_LIST: 0x0a,
  GET_STORAGE_INFO: 0x0d,
  FILE_SYNC_PREPARE: 0x14,
  FILE_SYNC_START: 0x15,
  FILE_SYNC_STOP: 0x16,
  FILE_SYNC_CONFIG: 0x17,
  DELETE_FILE: 0x18,
  SYNC_FILE_HEAD: 0x1c,
  SYNC_FILE_TAIL: 0x1d,
  PRE_HANDSHAKE: 0xfe10,
  PRE_HANDSHAKE_NEW: 0xfe20,  // Note Pro uses alternate opcode
  PRE_HANDSHAKE_CNF: 0xfe11,
  SEND_RSA_PUBKEY: 0xfe12,
} as const;

export const PACKET_TYPE = {
  COMMAND: 0x01,
  FILE_DATA: 0x02,
  FILE_DATA_ALT: 0x03,
  FILE_DATA_ALT2: 0x05,
} as const;

// Offset value that signals end-of-file or empty package
export const EMPTY_PACKAGE_OFFSET = 0x0000ffff;

// Timeouts
export const CONNECTION_TIMEOUT_MS = 30000;
export const HANDSHAKE_TIMEOUT_MS = 10000;
export const SYNC_TIME_RETRY_COUNT = 3;

// Pre-handshake chunk size for SN signature and RSA public key
export const CHUNK_SIZE = 100;

// MTU indicator bytes sent during handshake
export const MTU_INDICATOR = new Uint8Array([0x02, 0x00]);

// Commands that may produce multiple response packets (streaming)
export const STREAMING_COMMANDS = new Set([
  0x08, 0x0b, 0x13, 0x14, 0x1a, 0x1c, 0x23, 0x32, 0x34, 0x3d, 0x8f,
]);

// Device handshake status codes
export const HANDSHAKE_STATUS = {
  SUCCESS: 0,
  TOKEN_NOT_MATCH: 1,
  RECORDING_NOW: 2,
  USER_REFUSE: 3,
  SSN_FAILED: 4,
  MODE_NOT_MATCH: 255,
} as const;
