// Generate waveform amplitude data from an audio file for visualization.

import RNFS from 'react-native-fs';

/**
 * Extract amplitude samples from a WAV file for waveform display.
 * Reads the raw PCM data and computes RMS amplitudes for each bucket.
 */
export async function generateWaveformData(
  wavPath: string,
  barCount: number = 40,
): Promise<number[]> {
  try {
    // Read the WAV file header to find data offset and format
    const headerBase64 = await RNFS.read(wavPath, 44, 0, 'base64');
    const headerBytes = base64ToUint8(headerBase64);

    // WAV header: bytes 22-23 = channels, 24-27 = sample rate, 34-35 = bits per sample
    const channels = headerBytes[22] | (headerBytes[23] << 8);
    const bitsPerSample = headerBytes[34] | (headerBytes[35] << 8);
    const bytesPerSample = bitsPerSample / 8;

    // Read file size to determine audio data length
    const fileInfo = await RNFS.stat(wavPath);
    const dataSize = fileInfo.size - 44; // Subtract WAV header
    const totalSamples = Math.floor(dataSize / (bytesPerSample * channels));
    const samplesPerBar = Math.max(1, Math.floor(totalSamples / barCount));

    const amplitudes: number[] = [];

    for (let bar = 0; bar < barCount; bar++) {
      const offset = 44 + bar * samplesPerBar * bytesPerSample * channels;
      const readSize = Math.min(
        samplesPerBar * bytesPerSample * channels,
        1024,
      );

      try {
        const chunkBase64 = await RNFS.read(wavPath, readSize, offset, 'base64');
        const chunkBytes = base64ToUint8(chunkBase64);

        // Compute RMS amplitude for this chunk
        let sumSquares = 0;
        let count = 0;

        for (let i = 0; i + bytesPerSample <= chunkBytes.length; i += bytesPerSample * channels) {
          let sample: number;
          if (bytesPerSample === 2) {
            sample = (chunkBytes[i] | (chunkBytes[i + 1] << 8));
            if (sample > 32767) sample -= 65536;
            sample /= 32768;
          } else {
            sample = (chunkBytes[i] - 128) / 128;
          }
          sumSquares += sample * sample;
          count++;
        }

        const rms = count > 0 ? Math.sqrt(sumSquares / count) : 0;
        amplitudes.push(Math.min(rms * 3, 1)); // Scale up for visibility
      } catch {
        amplitudes.push(0.1);
      }
    }

    return amplitudes;
  } catch {
    // Return default flat waveform if file reading fails
    return Array.from({length: barCount}, () => 0.3);
  }
}

function base64ToUint8(base64: string): Uint8Array {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}
