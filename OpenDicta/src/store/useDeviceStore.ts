import {create} from 'zustand';
import type {Device, ConnectionState} from '../models/Device';

interface DeviceStore {
  connectedDevice: Device | null;
  connectionState: ConnectionState;
  batteryLevel: number | null;
  pairedDevices: Device[];

  setConnectedDevice: (device: Device | null) => void;
  setConnectionState: (state: ConnectionState) => void;
  setBatteryLevel: (level: number) => void;
  addPairedDevice: (device: Device) => void;
  removePairedDevice: (deviceId: string) => void;
  updateDevice: (deviceId: string, updates: Partial<Device>) => void;
}

export const useDeviceStore = create<DeviceStore>((set, get) => ({
  connectedDevice: null,
  connectionState: 'disconnected',
  batteryLevel: null,
  pairedDevices: [],

  setConnectedDevice: device =>
    set({connectedDevice: device}),

  setConnectionState: connectionState =>
    set({connectionState}),

  setBatteryLevel: batteryLevel =>
    set({batteryLevel}),

  addPairedDevice: device =>
    set(state => ({
      pairedDevices: [
        ...state.pairedDevices.filter(d => d.id !== device.id),
        device,
      ],
    })),

  removePairedDevice: deviceId =>
    set(state => ({
      pairedDevices: state.pairedDevices.filter(d => d.id !== deviceId),
    })),

  updateDevice: (deviceId, updates) =>
    set(state => ({
      pairedDevices: state.pairedDevices.map(d =>
        d.id === deviceId ? {...d, ...updates} : d,
      ),
      connectedDevice:
        state.connectedDevice?.id === deviceId
          ? {...state.connectedDevice, ...updates}
          : state.connectedDevice,
    })),
}));
