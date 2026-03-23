export interface Device {
  id: string;
  name: string;
  macAddress: string;
  serialNumber: string;
  projectCode: number;
  portVersion: number;
  firmwareVersion: string;
  bindToken: string;
  audioChannel: number;
  isOggAudio: boolean;
  supportWifi: boolean;
  lastConnected?: number;
  batteryLevel?: number;
}

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'enabling_notifications'
  | 'pre_handshake'
  | 'handshake'
  | 'two_handshake'
  | 'sync_time'
  | 'connected';
