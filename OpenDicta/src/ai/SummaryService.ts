// Summary generation service — sends transcript to the configured AI endpoint.

import {postChatCompletion} from './AiClient';
import {useSettingsStore} from '../store/useSettingsStore';

export interface SummaryResult {
  title: string;
  summary: string;
}

export const SummaryService = {
  /**
   * Generate a structured summary from a transcript.
   */
  async summarize(
    transcriptText: string,
    onChunk?: (text: string) => void,
  ): Promise<SummaryResult> {
    const settings = useSettingsStore.getState();

    const result = await postChatCompletion(
      [
        {role: 'system', content: settings.summaryPrompt},
        {role: 'user', content: transcriptText},
      ],
      onChunk,
    );

    // Parse the AI response to extract title and summary
    return parseResult(result);
  },
};

/**
 * Extract title and summary from the AI's response text.
 * Tries to find a title line and structured bullet points.
 */
function parseResult(text: string): SummaryResult {
  const lines = text.split('\n').filter(l => l.trim());

  // Look for a title — first line that looks like a heading
  let title = '';
  let summaryStart = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // Check for markdown heading or title-like patterns
    if (line.startsWith('#')) {
      title = line.replace(/^#+\s*/, '').replace(/\*+/g, '').trim();
      summaryStart = i + 1;
      break;
    }
    // Check for "Title:" prefix
    if (/^title[:\s]/i.test(line)) {
      title = line.replace(/^title[:\s]*/i, '').replace(/\*+/g, '').trim();
      summaryStart = i + 1;
      break;
    }
  }

  if (!title && lines.length > 0) {
    // Use first line as title if no explicit heading found
    title = lines[0].replace(/\*+/g, '').trim();
    summaryStart = 1;
  }

  const summary = lines.slice(summaryStart).join('\n');

  return {title: title || 'Untitled', summary: summary || text};
}
