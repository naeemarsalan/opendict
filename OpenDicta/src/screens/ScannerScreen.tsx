import React, {useState, useEffect, useCallback} from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {PlaudBleManager} from '../ble/PlaudBleManager';
import {useDeviceStore} from '../store/useDeviceStore';
import {generateId} from '../utils/formatters';
import {ConnectionManager} from '../ble/ConnectionManager';
import type {Device} from '../models/Device';

type Props = NativeStackScreenProps<RootStackParamList, 'Scanner'>;

interface ScannedDevice {
  id: string;
  name: string;
  rssi: number;
  macAddress: string;
  serialNumber: string;
  projectCode: number;
  portVersion: number;
}

export function ScannerScreen({navigation}: Props) {
  const [scanning, setScanning] = useState(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<ScannedDevice[]>([]);
  const [connecting, setConnecting] = useState(false);
  const {addPairedDevice, setConnectedDevice, setConnectionState} = useDeviceStore();

  const startScan = useCallback(async () => {
    setScanning(true);
    setDiscoveredDevices([]);

    try {
      await PlaudBleManager.startScan((device: ScannedDevice) => {
        setDiscoveredDevices(prev => {
          if (prev.find(d => d.id === device.id)) return prev;
          return [...prev, device];
        });
      });
    } catch (error) {
      console.warn('Scan error:', error);
    }

    setTimeout(() => {
      PlaudBleManager.stopScan();
      setScanning(false);
    }, 10000);
  }, []);

  useEffect(() => {
    startScan();
    return () => {
      PlaudBleManager.stopScan();
    };
  }, [startScan]);

  const handleDeviceSelect = useCallback(
    async (scanned: ScannedDevice) => {
      setConnecting(true);
      PlaudBleManager.stopScan();
      setScanning(false);

      const bindToken = generateId();
      const device: Device = {
        id: scanned.id,
        name: scanned.name || `PLAUD-${scanned.serialNumber.slice(-4)}`,
        macAddress: scanned.macAddress,
        serialNumber: scanned.serialNumber,
        projectCode: scanned.projectCode,
        portVersion: scanned.portVersion,
        firmwareVersion: '',
        bindToken,
        audioChannel: 1,
        isOggAudio: false,
        supportWifi: false,
        lastConnected: Date.now(),
      };

      addPairedDevice(device);
      setConnectedDevice(device);
      setConnectionState('connecting');
      navigation.goBack();

      // Initiate BLE connection via ConnectionManager (handles caching)
      try {
        await ConnectionManager.connect(device);
      } catch (error: any) {
        console.error('[BLE] Connection failed:', error.message);
      }
    },
    [addPairedDevice, setConnectedDevice, setConnectionState, navigation],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Scan for Devices</Text>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.closeButton}>X</Text>
          </TouchableOpacity>
        </View>

        {scanning && (
          <View style={styles.scanningRow}>
            <ActivityIndicator color={theme.colors.primary} size="small" />
            <Text style={styles.scanningText}>Scanning for PLAUD devices...</Text>
          </View>
        )}

        {discoveredDevices.length === 0 && !scanning && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No devices found</Text>
            <TouchableOpacity style={styles.retryButton} onPress={startScan}>
              <Text style={styles.retryText}>Scan Again</Text>
            </TouchableOpacity>
          </View>
        )}

        <FlatList
          data={discoveredDevices}
          keyExtractor={item => item.id}
          renderItem={({item}) => (
            <TouchableOpacity
              style={styles.deviceItem}
              onPress={() => handleDeviceSelect(item)}
              disabled={connecting}>
              <View style={styles.deviceInfo}>
                <Text style={styles.deviceName}>
                  {item.name || `PLAUD-${item.serialNumber.slice(-4)}`}
                </Text>
                <Text style={styles.deviceMeta}>
                  SN: {item.serialNumber} · v{item.portVersion}
                </Text>
              </View>
              <Text style={styles.rssi}>{item.rssi} dBm</Text>
            </TouchableOpacity>
          )}
        />

        {!scanning && discoveredDevices.length > 0 && (
          <TouchableOpacity style={styles.scanButton} onPress={startScan}>
            <Text style={styles.scanButtonText}>Scan Again</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: theme.spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
  },
  closeButton: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xl,
    padding: theme.spacing.sm,
  },
  scanningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  scanningText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.md,
    marginLeft: theme.spacing.sm,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: theme.spacing.xl,
  },
  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.lg,
    marginBottom: theme.spacing.md,
  },
  retryButton: {
    backgroundColor: theme.colors.surfaceLight,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  retryText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  deviceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    color: theme.colors.text,
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
  },
  deviceMeta: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginTop: 2,
  },
  rssi: {
    color: theme.colors.textTertiary,
    fontSize: theme.fontSize.sm,
  },
  scanButton: {
    backgroundColor: theme.colors.surfaceLight,
    borderRadius: theme.borderRadius.sm,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  scanButtonText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
});
