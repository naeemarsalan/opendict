import React, {useCallback, useState} from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  Alert,
  ActivityIndicator,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useDeviceStore} from '../store/useDeviceStore';
import {useRecordingsStore} from '../store/useRecordingsStore';
import {DeviceCard} from '../components/DeviceCard';
import {RecordingListItem} from '../components/RecordingListItem';
import {PlaudFileSync} from '../ble/PlaudFileSync';
import {ConnectionManager} from '../ble/ConnectionManager';
import type {FileListEntry} from '../ble/PacketParser';
import type {Recording} from '../models/Recording';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export function HomeScreen({navigation}: Props) {
  const {connectedDevice, connectionState, batteryLevel} = useDeviceStore();
  const {recordings} = useRecordingsStore();
  const [deviceFiles, setDeviceFiles] = useState<FileListEntry[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<string | null>(null);

  const sortedRecordings = [...recordings].sort(
    (a, b) => b.createdAt - a.createdAt,
  );

  const handleFetchFiles = useCallback(async () => {
    setSyncing(true);
    try {
      console.log('[Sync] Fetching file list...');
      const files = await PlaudFileSync.getFileList(0);
      console.log(`[Sync] Found ${files.length} files:`, JSON.stringify(files));
      setDeviceFiles(files);
      if (files.length === 0) {
        Alert.alert('No Files', 'No recordings found on device');
      }
    } catch (err: any) {
      console.error('[Sync] File list error:', err.message);
      Alert.alert('Error', err.message);
    }
    setSyncing(false);
  }, []);

  const handleDownloadFile = useCallback(async (file: FileListEntry) => {
    try {
      setDownloadProgress('Starting...');
      console.log(`[Sync] Downloading file index=${file.fileIndex} type=${file.fileType} size=${file.fileSize}`);
      const path = await PlaudFileSync.downloadFile(
        `recording_${file.timestamp}`,
        file.fileIndex,
        file.fileType,
        (progress, bytes) => {
          const pct = Math.round(progress * 100);
          setDownloadProgress(`${pct}% (${bytes}/${file.fileSize})`);
        },
      );
      setDownloadProgress(null);
      console.log(`[Sync] Downloaded to: ${path}`);
      Alert.alert('Downloaded', `Saved to: ${path}`);
    } catch (err: any) {
      setDownloadProgress(null);
      console.error('[Sync] Download error:', err.message);
      Alert.alert('Download Error', err.message);
    }
  }, []);

  const handleRecordingPress = useCallback(
    (recording: Recording) => {
      switch (recording.status) {
        case 'on_device':
          navigation.navigate('Syncing', {recordingId: recording.id});
          break;
        case 'synced':
          navigation.navigate('Processing', {recordingId: recording.id});
          break;
        case 'completed':
          navigation.navigate('Summary', {recordingId: recording.id});
          break;
        default:
          break;
      }
    },
    [navigation],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>OPENDICTA</Text>
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => navigation.navigate('Settings')}>
            <Text style={styles.settingsIcon}>{'[=]'}</Text>
          </TouchableOpacity>
        </View>

        {connectedDevice ? (
          <>
            <DeviceCard
              name={connectedDevice.name}
              connectionState={connectionState}
              batteryLevel={batteryLevel}
            />
            {connectionState === 'disconnected' && (
              <TouchableOpacity
                style={styles.syncButton}
                onPress={async () => {
                  try {
                    await ConnectionManager.reconnect();
                  } catch (err: any) {
                    Alert.alert('Reconnect Failed', err.message);
                  }
                }}>
                <Text style={styles.syncButtonText}>Reconnect</Text>
              </TouchableOpacity>
            )}
          </>
        ) : (
          <View style={styles.noDevice}>
            <Text style={styles.noDeviceText}>No device connected</Text>
            <Text style={styles.noDeviceHint}>
              Tap + to scan for devices
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.addButton}
          onPress={() => navigation.navigate('Scanner')}>
          <Text style={styles.addButtonText}>+</Text>
        </TouchableOpacity>

        {connectionState === 'connected' && (
          <TouchableOpacity
            style={styles.syncButton}
            onPress={handleFetchFiles}
            disabled={syncing}>
            {syncing ? (
              <ActivityIndicator color={theme.colors.text} size="small" />
            ) : (
              <Text style={styles.syncButtonText}>Fetch Files from Device</Text>
            )}
          </TouchableOpacity>
        )}

        {downloadProgress && (
          <View style={styles.progressRow}>
            <ActivityIndicator color={theme.colors.primary} size="small" />
            <Text style={styles.progressText}>{downloadProgress}</Text>
          </View>
        )}

        {deviceFiles.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>ON DEVICE ({deviceFiles.length})</Text>
            <FlatList
              data={deviceFiles}
              keyExtractor={item => `${item.fileType}-${item.fileIndex}`}
              renderItem={({item}) => {
                const date = new Date(item.timestamp * 1000);
                const sizeKB = Math.round(item.fileSize / 1024);
                return (
                  <TouchableOpacity
                    style={styles.fileItem}
                    onPress={() => handleDownloadFile(item)}>
                    <View>
                      <Text style={styles.fileName}>
                        Recording {item.fileIndex + 1}
                      </Text>
                      <Text style={styles.fileMeta}>
                        {date.toLocaleDateString()} {date.toLocaleTimeString()} - {sizeKB} KB
                      </Text>
                    </View>
                    <Text style={styles.downloadIcon}>↓</Text>
                  </TouchableOpacity>
                );
              }}
              showsVerticalScrollIndicator={false}
              style={{maxHeight: 300}}
            />
          </>
        )}

        <Text style={styles.sectionTitle}>RECENT RECORDINGS</Text>

        {sortedRecordings.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No recordings yet</Text>
            <Text style={styles.emptyHint}>
              Connect a device to sync recordings
            </Text>
          </View>
        ) : (
          <FlatList
            data={sortedRecordings}
            keyExtractor={item => item.id}
            renderItem={({item}) => (
              <RecordingListItem
                recording={item}
                onPress={handleRecordingPress}
              />
            )}
            showsVerticalScrollIndicator={false}
          />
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
    fontSize: theme.fontSize.xxl,
    fontWeight: '800',
    letterSpacing: 2,
  },
  settingsButton: {
    padding: theme.spacing.sm,
  },
  settingsIcon: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xl,
  },
  noDevice: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  noDeviceText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.lg,
  },
  noDeviceHint: {
    color: theme.colors.textTertiary,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.xs,
  },
  addButton: {
    backgroundColor: theme.colors.surfaceLight,
    borderRadius: theme.borderRadius.sm,
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: theme.spacing.lg,
  },
  addButtonText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xxl,
    fontWeight: '300',
  },
  sectionTitle: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: theme.spacing.md,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: theme.spacing.xl,
  },
  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.lg,
  },
  emptyHint: {
    color: theme.colors.textTertiary,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.xs,
  },
  syncButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  syncButtonText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  progressText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginLeft: theme.spacing.sm,
  },
  fileItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  fileName: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  fileMeta: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginTop: 2,
  },
  downloadIcon: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.xl,
  },
});
