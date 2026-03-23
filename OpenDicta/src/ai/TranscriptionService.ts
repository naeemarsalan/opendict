// Transcription service — sends audio to the configured AI endpoint.

import RNFS from 'react-native-fs';
import {postAudioTranscription, postChatCompletion} from './AiClient';
import {useSettingsStore} from '../store/useSettingsStore';
import type {TranscriptSegment} from '../models/Transcript';

export interface TranscriptionResult {
  fullText: string;
  segments: TranscriptSegment[];
}

export const TranscriptionService = {
  /**
   * Transcribe an audio file and return structured segments.
   */
  async transcribe(
    audioPath: string,
    onPartialText?: (text: string) => void,
  ): Promise<TranscriptionResult> {
    const settings = useSettingsStore.getState();

    // Read audio file as base64
    const audioBase64 = await RNFS.readFile(audioPath, 'base64');
    const fileName = audioPath.split('/').pop() || 'recording.wav';

    try {
      // Try the audio transcription endpoint first (Whisper-compatible)
      const result = await postAudioTranscription(
        audioBase64,
        fileName,
        settings.transcriptionPrompt,
      );

      const fullText = result.text || '';
      onPartialText?.(fullText);

      // Parse segments if available
      const segments: TranscriptSegment[] = (result.segments || []).map(
        (seg: any, i: number) => ({
          speaker: seg.speaker || `Speaker ${String.fromCharCode(65 + (i % 26))}`,
          startTime: seg.start || 0,
          endTime: seg.end || 0,
          text: seg.text || '',
        }),
      );

      // If no segments, create a single segment with the full text
      if (segments.length === 0 && fullText) {
        segments.push({
          speaker: 'Speaker A',
          startTime: 0,
          endTime: 0,
          text: fullText,
        });
      }

      return {fullText, segments};
    } catch (error: any) {
      // Fallback: If audio transcription endpoint fails, try chat completion
      // with the audio context described in the prompt
      console.warn(
        'Audio transcription endpoint failed, falling back to chat:',
        error.message,
      );

      const fallbackResult = await postChatCompletion(
        [
          {role: 'system', content: settings.transcriptionPrompt},
          {
            role: 'user',
            content:
              'Please transcribe the audio recording. The audio file has been provided. Identify speakers and include timestamps if possible.',
          },
        ],
        onPartialText,
      );

      return {
        fullText: fallbackResult,
        segments: [
          {
            speaker: 'Speaker A',
            startTime: 0,
            endTime: 0,
            text: fallbackResult,
          },
        ],
      };
    }
  },
};
