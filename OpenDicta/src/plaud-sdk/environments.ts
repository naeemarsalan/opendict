import AsyncStorage from '@react-native-async-storage/async-storage';

export const ENVIRONMENTS = {
  development: {
    name: 'development',
    displayName: 'US Production Environment',
    baseUrl: 'https://platform.plaud.ai',
    appKey: 'plaud-rVDQilOD-1749538697969',
    appSecret: 'aksk_3OWsepikIeI3EGsaPSmUUf5TAaNSktEh',
    serverEnvironment: 'US_PROD',
  },
  test: {
    name: 'test',
    displayName: 'Common Test Environment',
    baseUrl: 'https://platform-beta.plaud.ai',
    appKey: 'plaud-uj5LWcHX-1755488820087',
    appSecret: 'aksk_SRzfcAAGnr4q9ZIK1kCaAjLEbaPX9Sfg',
    serverEnvironment: 'COMMON_TEST',
  },
} as const;

export type EnvironmentName = keyof typeof ENVIRONMENTS;

const STORAGE_KEY = 'plaud_current_environment';
const DEFAULT_ENVIRONMENT: EnvironmentName = 'development';

let currentEnvironment: EnvironmentName | null = null;

export const EnvironmentManager = {
  async initialize() {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved && saved in ENVIRONMENTS) {
        currentEnvironment = saved as EnvironmentName;
      } else {
        currentEnvironment = DEFAULT_ENVIRONMENT;
      }
    } catch {
      currentEnvironment = DEFAULT_ENVIRONMENT;
    }
  },

  async getCurrentEnvironment() {
    if (!currentEnvironment) {
      await this.initialize();
    }
    return ENVIRONMENTS[currentEnvironment || DEFAULT_ENVIRONMENT];
  },

  getAllEnvironments() {
    return Object.values(ENVIRONMENTS);
  },

  async setEnvironment(envName: EnvironmentName) {
    await AsyncStorage.setItem(STORAGE_KEY, envName);
    currentEnvironment = envName;
    return ENVIRONMENTS[envName];
  },
};
