export type RecordingStatus =
  | 'on_device'
  | 'syncing'
  | 'synced'
  | 'processing'
  | 'completed';

export interface Recording {
  id: string;
  deviceId: string;
  fileIndex: number;
  fileType: number;
  fileSize: number;
  localPath?: string;
  duration?: number;
  status: RecordingStatus;
  syncProgress?: number;
  bytesTransferred?: number;
  createdAt: number;
  downloadedAt?: number;
}
