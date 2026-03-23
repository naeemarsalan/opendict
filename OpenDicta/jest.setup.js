import React from 'react';

jest.mock('react-native-screens', () => ({
  enableScreens: jest.fn(),
  screensEnabled: jest.fn(() => false),
  Screen: ({children}) => children,
  ScreenContainer: ({children}) => children,
  NativeScreen: ({children}) => children,
  NativeScreenContainer: ({children}) => children,
  ScreenStack: ({children}) => children,
  ScreenStackHeaderConfig: () => null,
  ScreenStackHeaderSubview: ({children}) => children,
  ScreenStackHeaderLeftView: ({children}) => children,
  ScreenStackHeaderRightView: ({children}) => children,
  ScreenStackHeaderCenterView: ({children}) => children,
  ScreenStackHeaderSearchBarView: ({children}) => children,
  FullWindowOverlay: ({children}) => children,
  GestureDetector: ({children}) => children,
  GestureHandlerRootView: ({children}) => children,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({children}) => children,
  SafeAreaView: ({children}) => children,
  useSafeAreaInsets: jest.fn(() => ({top: 0, left: 0, right: 0, bottom: 0})),
  useSafeAreaFrame: jest.fn(() => ({x: 0, y: 0, width: 390, height: 844})),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  NavigationContainer: ({children}) => children,
}));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({children}) => children,
    Screen: ({children}) => children,
  }),
}));

jest.mock('react-native-ble-plx', () => ({
  BleManager: jest.fn().mockImplementation(() => ({
    startDeviceScan: jest.fn(),
    stopDeviceScan: jest.fn(),
    connectToDevice: jest.fn(),
    isDeviceConnected: jest.fn(),
    discoverAllServicesAndCharacteristicsForDevice: jest.fn(),
  })),
}));

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock/path',
  writeFile: jest.fn(),
  readFile: jest.fn(),
  exists: jest.fn(),
  mkdir: jest.fn(),
  readDir: jest.fn(),
}));

jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn().mockImplementation(() => ({
    getString: jest.fn(),
    set: jest.fn(),
    getNumber: jest.fn(),
    getBoolean: jest.fn(),
    delete: jest.fn(),
    getAllKeys: jest.fn(),
  })),
}));
