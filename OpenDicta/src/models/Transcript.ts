export interface TranscriptSegment {
  speaker: string;
  startTime: number;
  endTime: number;
  text: string;
}

export interface Transcript {
  id: string;
  recordingId: string;
  fullText: string;
  segments: TranscriptSegment[];
  summary?: string;
  title?: string;
  createdAt: number;
  updatedAt: number;
}
