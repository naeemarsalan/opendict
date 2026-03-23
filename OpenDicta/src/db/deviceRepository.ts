import {getDb} from './database';
import type {Device} from '../models/Device';

export const deviceRepository = {
  save(device: Device): void {
    const db = getDb();
    if (!db) return;

    db.execute(
      `INSERT OR REPLACE INTO devices
        (id, name, macAddress, serialNumber, projectCode, portVersion,
         firmwareVersion, bindToken, audioChannel, isOggAudio, supportWifi,
         lastConnected, batteryLevel)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        device.id,
        device.name,
        device.macAddress,
        device.serialNumber,
        device.projectCode,
        device.portVersion,
        device.firmwareVersion,
        device.bindToken,
        device.audioChannel,
        device.isOggAudio ? 1 : 0,
        device.supportWifi ? 1 : 0,
        device.lastConnected || null,
        device.batteryLevel || null,
      ],
    );
  },

  getAll(): Device[] {
    const db = getDb();
    if (!db) return [];

    const result = db.execute('SELECT * FROM devices ORDER BY lastConnected DESC');
    const devices: Device[] = [];

    for (let i = 0; i < (result.rows?.length || 0); i++) {
      const row = result.rows.item(i);
      devices.push({
        ...row,
        isOggAudio: !!row.isOggAudio,
        supportWifi: !!row.supportWifi,
      });
    }

    return devices;
  },

  delete(id: string): void {
    const db = getDb();
    if (!db) return;
    db.execute('DELETE FROM devices WHERE id = ?', [id]);
  },
};
