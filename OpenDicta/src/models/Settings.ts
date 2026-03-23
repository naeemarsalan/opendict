export interface Settings {
  aiEndpointUrl: string;
  aiApiKey: string;
  aiModel: string;
  transcriptionPrompt: string;
  summaryPrompt: string;
  autoSyncOnConnect: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  aiEndpointUrl: 'https://api.openai.com/v1',
  aiApiKey: '',
  aiModel: 'gpt-4o',
  transcriptionPrompt:
    'Transcribe the following audio recording. Identify distinct speakers and label them (Speaker A, Speaker B, etc.). Include timestamps for each speaker segment.',
  summaryPrompt:
    'Given the following transcript, generate:\n1) A concise title\n2) Key takeaways as bullet points\n3) Action items if any\n\nKeep the summary under 200 words. Format with markdown.',
  autoSyncOnConnect: false,
};
