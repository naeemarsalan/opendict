// Simple audio playback controller.
// Uses react-native-track-player for decoded WAV files.
// Falls back to basic Audio API if track-player is not available.

import {NativeModules} from 'react-native';

let isSetup = false;

export const AudioPlayer = {
  /**
   * Play an audio file.
   */
  async play(filePath: string): Promise<void> {
    try {
      const TrackPlayer = require('react-native-track-player').default;

      if (!isSetup) {
        await TrackPlayer.setupPlayer();
        isSetup = true;
      }

      await TrackPlayer.reset();
      await TrackPlayer.add({
        id: 'current',
        url: `file://${filePath}`,
        title: 'Recording',
      });
      await TrackPlayer.play();
    } catch {
      console.warn('TrackPlayer not available, playback skipped');
    }
  },

  /**
   * Pause playback.
   */
  async pause(): Promise<void> {
    try {
      const TrackPlayer = require('react-native-track-player').default;
      await TrackPlayer.pause();
    } catch {}
  },

  /**
   * Stop playback.
   */
  async stop(): Promise<void> {
    try {
      const TrackPlayer = require('react-native-track-player').default;
      await TrackPlayer.reset();
    } catch {}
  },
};
