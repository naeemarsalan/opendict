// Generic OpenAI-compatible API client.
// Works with any endpoint that follows the OpenAI API format.

import {useSettingsStore} from '../store/useSettingsStore';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TranscriptionResult {
  text: string;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
    speaker?: string;
  }>;
}

function getSettings() {
  return {
    baseUrl: useSettingsStore.getState().aiEndpointUrl.replace(/\/+$/, ''),
    apiKey: useSettingsStore.getState().aiApiKey,
    model: useSettingsStore.getState().aiModel,
  };
}

/**
 * Send audio file for transcription.
 * POST /audio/transcriptions (Whisper-compatible endpoint).
 */
export async function postAudioTranscription(
  audioBase64: string,
  fileName: string,
  systemPrompt: string,
): Promise<TranscriptionResult> {
  const {baseUrl, apiKey, model} = getSettings();

  if (!apiKey) {
    throw new Error('API key not configured. Go to Settings to add your key.');
  }

  // Build multipart form data
  const boundary = `----OpenDictaBoundary${Date.now()}`;
  const audioBytes = atob(audioBase64);
  const binaryData = new Uint8Array(audioBytes.length);
  for (let i = 0; i < audioBytes.length; i++) {
    binaryData[i] = audioBytes.charCodeAt(i);
  }

  const formParts: string[] = [];
  formParts.push(`--${boundary}\r\n`);
  formParts.push(`Content-Disposition: form-data; name="model"\r\n\r\n`);
  formParts.push(`${model}\r\n`);

  if (systemPrompt) {
    formParts.push(`--${boundary}\r\n`);
    formParts.push(`Content-Disposition: form-data; name="prompt"\r\n\r\n`);
    formParts.push(`${systemPrompt}\r\n`);
  }

  formParts.push(`--${boundary}\r\n`);
  formParts.push(`Content-Disposition: form-data; name="response_format"\r\n\r\n`);
  formParts.push(`verbose_json\r\n`);

  formParts.push(`--${boundary}\r\n`);
  formParts.push(
    `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n`,
  );
  formParts.push(`Content-Type: audio/wav\r\n\r\n`);

  const textParts = formParts.join('');
  const endPart = `\r\n--${boundary}--\r\n`;

  // Combine text + binary + end
  const textEncoder = new TextEncoder();
  const startBytes = textEncoder.encode(textParts);
  const endBytes = textEncoder.encode(endPart);
  const body = new Uint8Array(
    startBytes.length + binaryData.length + endBytes.length,
  );
  body.set(startBytes, 0);
  body.set(binaryData, startBytes.length);
  body.set(endBytes, startBytes.length + binaryData.length);

  const response = await fetch(`${baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: body,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Transcription failed: ${response.status} ${errorText}`);
  }

  return response.json();
}

/**
 * Send a chat completion request.
 * POST /chat/completions
 */
export async function postChatCompletion(
  messages: ChatMessage[],
  onChunk?: (text: string) => void,
): Promise<string> {
  const {baseUrl, apiKey, model} = getSettings();

  if (!apiKey) {
    throw new Error('API key not configured. Go to Settings to add your key.');
  }

  const stream = !!onChunk;

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Chat completion failed: ${response.status} ${errorText}`);
  }

  if (stream && response.body) {
    // Handle SSE streaming
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, {stream: true});
      const lines = chunk.split('\n').filter(l => l.startsWith('data: '));

      for (const line of lines) {
        const data = line.slice(6);
        if (data === '[DONE]') continue;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            onChunk?.(delta);
          }
        } catch {
          // Skip malformed SSE lines
        }
      }
    }

    return fullText;
  }

  const result = await response.json();
  return result.choices?.[0]?.message?.content || '';
}
