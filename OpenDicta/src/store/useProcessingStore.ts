import {create} from 'zustand';

export type ProcessingPhase = 'idle' | 'transcribing' | 'summarizing' | 'complete' | 'error';

interface ProcessingStore {
  phase: ProcessingPhase;
  progress: number;
  partialTranscript: string;
  errorMessage: string | null;
  currentRecordingId: string | null;

  setPhase: (phase: ProcessingPhase) => void;
  setProgress: (progress: number) => void;
  appendTranscript: (text: string) => void;
  setError: (message: string) => void;
  startProcessing: (recordingId: string) => void;
  reset: () => void;
}

export const useProcessingStore = create<ProcessingStore>(set => ({
  phase: 'idle',
  progress: 0,
  partialTranscript: '',
  errorMessage: null,
  currentRecordingId: null,

  setPhase: phase => set({phase}),
  setProgress: progress => set({progress}),
  appendTranscript: text =>
    set(state => ({partialTranscript: state.partialTranscript + text})),
  setError: message => set({errorMessage: message, phase: 'error'}),
  startProcessing: recordingId =>
    set({
      phase: 'transcribing',
      progress: 0,
      partialTranscript: '',
      errorMessage: null,
      currentRecordingId: recordingId,
    }),
  reset: () =>
    set({
      phase: 'idle',
      progress: 0,
      partialTranscript: '',
      errorMessage: null,
      currentRecordingId: null,
    }),
}));
