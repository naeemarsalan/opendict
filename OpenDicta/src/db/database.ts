// SQLite database initialization and schema management.
// Uses react-native-quick-sqlite for fast local storage.

// Note: react-native-quick-sqlite is an optional dependency.
// If not installed, the app falls back to in-memory storage via Zustand.

let db: any = null;

const SCHEMA_VERSION = 1;

const MIGRATIONS: Record<number, string[]> = {
  1: [
    `CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      macAddress TEXT NOT NULL,
      serialNumber TEXT,
      projectCode INTEGER,
      portVersion INTEGER,
      firmwareVersion TEXT,
      bindToken TEXT,
      audioChannel INTEGER DEFAULT 1,
      isOggAudio INTEGER DEFAULT 0,
      supportWifi INTEGER DEFAULT 0,
      lastConnected INTEGER,
      batteryLevel INTEGER
    )`,
    `CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY,
      deviceId TEXT NOT NULL,
      fileIndex INTEGER,
      fileType INTEGER,
      fileSize INTEGER,
      localPath TEXT,
      duration REAL,
      status TEXT DEFAULT 'on_device',
      syncProgress REAL DEFAULT 0,
      bytesTransferred INTEGER DEFAULT 0,
      createdAt INTEGER,
      downloadedAt INTEGER,
      FOREIGN KEY (deviceId) REFERENCES devices(id)
    )`,
    `CREATE TABLE IF NOT EXISTS transcripts (
      id TEXT PRIMARY KEY,
      recordingId TEXT NOT NULL UNIQUE,
      fullText TEXT,
      segments TEXT,
      summary TEXT,
      title TEXT,
      createdAt INTEGER,
      updatedAt INTEGER,
      FOREIGN KEY (recordingId) REFERENCES recordings(id)
    )`,
    `CREATE TABLE IF NOT EXISTS schema_version (version INTEGER)`,
    `INSERT INTO schema_version (version) VALUES (${SCHEMA_VERSION})`,
  ],
};

export async function initDatabase(): Promise<void> {
  try {
    const {open} = require('react-native-quick-sqlite');
    db = open({name: 'opendicta.db'});

    // Run migrations
    const currentVersion = getSchemaVersion();
    for (let v = currentVersion + 1; v <= SCHEMA_VERSION; v++) {
      const statements = MIGRATIONS[v];
      if (statements) {
        for (const sql of statements) {
          db.execute(sql);
        }
      }
    }
  } catch (error) {
    console.warn('SQLite not available, using in-memory storage:', error);
  }
}

function getSchemaVersion(): number {
  if (!db) return 0;
  try {
    const result = db.execute('SELECT version FROM schema_version LIMIT 1');
    if (result.rows?.length > 0) {
      return result.rows.item(0).version;
    }
  } catch {
    // Table doesn't exist yet
  }
  return 0;
}

export function getDb(): any {
  return db;
}
