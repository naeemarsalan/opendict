// PLAUD SDK React Native bridge
// Wraps the native ObjC modules from the official PLAUD SDK

import {NativeModules, NativeEventEmitter, Platform} from 'react-native';
import {EnvironmentManager} from './environments';

const {
  PlaudSDK: PlaudSDKNative,
  PlaudBluetooth: PlaudBluetoothNative,
  PlaudRecording: PlaudRecordingNative,
  PlaudFileManager: PlaudFileManagerNative,
  PlaudPermissionModule: PlaudPermissionNative,
} = NativeModules;

const PlaudBluetoothEmitter = PlaudBluetoothNative
  ? new NativeEventEmitter(PlaudBluetoothNative)
  : null;
const PlaudFileManagerEmitter = PlaudFileManagerNative
  ? new NativeEventEmitter(PlaudFileManagerNative)
  : null;

export const PlaudSDK = {
  async initialize(): Promise<any> {
    if (!PlaudSDKNative) {
      throw new Error('PlaudSDK native module not available');
    }
    const env = await EnvironmentManager.getCurrentEnvironment();
    console.log('[PlaudSDK] Initializing with environment:', env.displayName);
    return PlaudSDKNative.initSdk({
      appKey: env.appKey,
      appSecret: env.appSecret,
      environment: env.serverEnvironment,
    });
  },
};

export const PlaudBluetooth = {
  async startScan(): Promise<any> {
    if (!PlaudBluetoothNative) {
      throw new Error('PlaudBluetooth native module not available');
    }
    return PlaudBluetoothNative.startScan({});
  },

  async stopScan(): Promise<any> {
    return PlaudBluetoothNative.stopScan();
  },

  async connect(serialNumber: string, token: string = ''): Promise<any> {
    return PlaudBluetoothNative.connect(serialNumber, token, {});
  },

  async disconnect(): Promise<any> {
    return PlaudBluetoothNative.disconnect();
  },

  async isConnected(): Promise<boolean> {
    return PlaudBluetoothNative.isConnected();
  },

  onDeviceFound(callback: (device: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onDeviceFound', callback);
  },

  onDeviceConnected(callback: (info: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onDeviceConnected', callback);
  },

  onDeviceDisconnected(callback: (info: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onDeviceDisconnected', callback);
  },

  onConnectionStatusChanged(callback: (status: any) => void) {
    return PlaudBluetoothEmitter?.addListener(
      'onConnectionStatusChanged',
      callback,
    );
  },

  onFileListUpdated(callback: (files: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onFileListUpdated', callback);
  },

  onDeviceStateChanged(callback: (state: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onDeviceStateChanged', callback);
  },

  onStorageInfoUpdated(callback: (info: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onStorageInfoUpdated', callback);
  },

  onBatteryInfoUpdated(callback: (info: any) => void) {
    return PlaudBluetoothEmitter?.addListener('onBatteryInfoUpdated', callback);
  },
};

export const PlaudFileManager = {
  async getFileList(): Promise<any> {
    return PlaudFileManagerNative.getFileList();
  },

  async getStorageInfo(): Promise<any> {
    return PlaudFileManagerNative.getStorageInfo();
  },

  async getBatteryStatus(): Promise<any> {
    return PlaudFileManagerNative.getBatteryStatus();
  },

  async downloadFile(sessionId: number, options: any = {}): Promise<any> {
    return PlaudFileManagerNative.downloadFile(sessionId, options);
  },

  async deleteFile(sessionId: number): Promise<any> {
    return PlaudFileManagerNative.deleteFile(sessionId);
  },

  onDownloadProgress(callback: (progress: any) => void) {
    return PlaudFileManagerEmitter?.addListener(
      'onDownloadProgress',
      callback,
    );
  },

  onDownloadComplete(callback: (result: any) => void) {
    return PlaudFileManagerEmitter?.addListener(
      'onDownloadCompleted',
      callback,
    );
  },
};

export const PlaudPermission = {
  async checkPermissions(): Promise<any> {
    if (!PlaudPermissionNative) {
      throw new Error('PlaudPermissionModule not available');
    }
    return PlaudPermissionNative.checkPermissions();
  },

  async requestPermissions(): Promise<any> {
    if (!PlaudPermissionNative) {
      throw new Error('PlaudPermissionModule not available');
    }
    return PlaudPermissionNative.requestPermissions();
  },
};
