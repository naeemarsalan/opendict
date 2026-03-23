import {getDb} from './database';
import type {Transcript} from '../models/Transcript';

export const transcriptRepository = {
  save(transcript: Transcript): void {
    const db = getDb();
    if (!db) return;

    db.execute(
      `INSERT OR REPLACE INTO transcripts
        (id, recordingId, fullText, segments, summary, title, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transcript.id,
        transcript.recordingId,
        transcript.fullText,
        JSON.stringify(transcript.segments),
        transcript.summary || null,
        transcript.title || null,
        transcript.createdAt,
        transcript.updatedAt,
      ],
    );
  },

  getForRecording(recordingId: string): Transcript | null {
    const db = getDb();
    if (!db) return null;

    const result = db.execute(
      'SELECT * FROM transcripts WHERE recordingId = ? LIMIT 1',
      [recordingId],
    );

    if (result.rows?.length > 0) {
      const row = result.rows.item(0);
      return {
        ...row,
        segments: JSON.parse(row.segments || '[]'),
      };
    }
    return null;
  },

  delete(id: string): void {
    const db = getDb();
    if (!db) return;
    db.execute('DELETE FROM transcripts WHERE id = ?', [id]);
  },

  deleteForRecording(recordingId: string): void {
    const db = getDb();
    if (!db) return;
    db.execute('DELETE FROM transcripts WHERE recordingId = ?', [recordingId]);
  },
};
