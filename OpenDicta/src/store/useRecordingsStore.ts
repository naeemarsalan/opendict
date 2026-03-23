import {create} from 'zustand';
import type {Recording, RecordingStatus} from '../models/Recording';

interface RecordingsStore {
  recordings: Recording[];

  setRecordings: (recordings: Recording[]) => void;
  addRecording: (recording: Recording) => void;
  updateRecording: (id: string, updates: Partial<Recording>) => void;
  removeRecording: (id: string) => void;
  getRecording: (id: string) => Recording | undefined;
}

export const useRecordingsStore = create<RecordingsStore>((set, get) => ({
  recordings: [],

  setRecordings: recordings => set({recordings}),

  addRecording: recording =>
    set(state => ({
      recordings: [
        ...state.recordings.filter(r => r.id !== recording.id),
        recording,
      ],
    })),

  updateRecording: (id, updates) =>
    set(state => ({
      recordings: state.recordings.map(r =>
        r.id === id ? {...r, ...updates} : r,
      ),
    })),

  removeRecording: id =>
    set(state => ({
      recordings: state.recordings.filter(r => r.id !== id),
    })),

  getRecording: id => get().recordings.find(r => r.id === id),
}));
