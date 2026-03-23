import {create} from 'zustand';
import {createMMKV} from 'react-native-mmkv';
import type {MMKV} from 'react-native-mmkv';
import type {Settings} from '../models/Settings';
import {DEFAULT_SETTINGS} from '../models/Settings';

let storage: MMKV | null = null;

function getStorage(): MMKV | null {
  if (!storage) {
    try {
      storage = createMMKV({id: 'opendicta-settings'});
    } catch {
      console.warn('MMKV not available');
    }
  }
  return storage;
}

function loadSettings(): Settings {
  const mmkv = getStorage();
  if (!mmkv) return DEFAULT_SETTINGS;
  const json = mmkv.getString('settings');
  if (json) {
    try {
      return {...DEFAULT_SETTINGS, ...JSON.parse(json)};
    } catch {
      return DEFAULT_SETTINGS;
    }
  }
  return DEFAULT_SETTINGS;
}

function persistSettings(settings: Settings): void {
  const mmkv = getStorage();
  if (mmkv) {
    mmkv.set('settings', JSON.stringify(settings));
  }
}

interface SettingsStore extends Settings {
  updateSettings: (updates: Partial<Settings>) => void;
  resetSettings: () => void;
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...loadSettings(),

  updateSettings: updates => {
    set(updates);
    const state = get();
    const settings: Settings = {
      aiEndpointUrl: state.aiEndpointUrl,
      aiApiKey: state.aiApiKey,
      aiModel: state.aiModel,
      transcriptionPrompt: state.transcriptionPrompt,
      summaryPrompt: state.summaryPrompt,
      autoSyncOnConnect: state.autoSyncOnConnect,
    };
    persistSettings(settings);
  },

  resetSettings: () => {
    set(DEFAULT_SETTINGS);
    persistSettings(DEFAULT_SETTINGS);
  },
}));
