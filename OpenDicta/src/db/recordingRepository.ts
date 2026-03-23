import {getDb} from './database';
import type {Recording} from '../models/Recording';

export const recordingRepository = {
  save(recording: Recording): void {
    const db = getDb();
    if (!db) return;

    db.execute(
      `INSERT OR REPLACE INTO recordings
        (id, deviceId, fileIndex, fileType, fileSize, localPath, duration,
         status, syncProgress, bytesTransferred, createdAt, downloadedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        recording.id,
        recording.deviceId,
        recording.fileIndex,
        recording.fileType,
        recording.fileSize,
        recording.localPath || null,
        recording.duration || null,
        recording.status,
        recording.syncProgress || 0,
        recording.bytesTransferred || 0,
        recording.createdAt,
        recording.downloadedAt || null,
      ],
    );
  },

  getAllForDevice(deviceId: string): Recording[] {
    const db = getDb();
    if (!db) return [];

    const result = db.execute(
      'SELECT * FROM recordings WHERE deviceId = ? ORDER BY createdAt DESC',
      [deviceId],
    );

    const recordings: Recording[] = [];
    for (let i = 0; i < (result.rows?.length || 0); i++) {
      recordings.push(result.rows.item(i));
    }
    return recordings;
  },

  getAll(): Recording[] {
    const db = getDb();
    if (!db) return [];

    const result = db.execute('SELECT * FROM recordings ORDER BY createdAt DESC');
    const recordings: Recording[] = [];
    for (let i = 0; i < (result.rows?.length || 0); i++) {
      recordings.push(result.rows.item(i));
    }
    return recordings;
  },

  delete(id: string): void {
    const db = getDb();
    if (!db) return;
    db.execute('DELETE FROM recordings WHERE id = ?', [id]);
  },
};
