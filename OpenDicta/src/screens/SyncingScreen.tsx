import React, {useEffect, useCallback} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useRecordingsStore} from '../store/useRecordingsStore';
import {useDeviceStore} from '../store/useDeviceStore';
import {CircularProgress} from '../components/CircularProgress';
import {formatFileSize} from '../utils/formatters';
import {PlaudFileSync} from '../ble/PlaudFileSync';

type Props = NativeStackScreenProps<RootStackParamList, 'Syncing'>;

export function SyncingScreen({navigation, route}: Props) {
  const {recordingId} = route.params;
  const recording = useRecordingsStore(s =>
    s.recordings.find(r => r.id === recordingId),
  );
  const updateRecording = useRecordingsStore(s => s.updateRecording);
  const connectedDevice = useDeviceStore(s => s.connectedDevice);

  const progress = recording?.syncProgress ?? 0;
  const bytesTransferred = recording?.bytesTransferred ?? 0;
  const fileSize = recording?.fileSize ?? 0;

  useEffect(() => {
    if (!recording || recording.status !== 'on_device') return;

    updateRecording(recordingId, {status: 'syncing', syncProgress: 0, bytesTransferred: 0});

    PlaudFileSync.downloadFile(
      recordingId,
      recording.fileIndex,
      recording.fileType,
      (prog, transferred) => {
        updateRecording(recordingId, {
          syncProgress: prog * 100,
          bytesTransferred: transferred,
        });
      },
    )
      .then(localPath => {
        updateRecording(recordingId, {
          status: 'synced',
          localPath,
          syncProgress: 100,
          bytesTransferred: fileSize,
          downloadedAt: Date.now(),
        });
        navigation.replace('Processing', {recordingId});
      })
      .catch(err => {
        updateRecording(recordingId, {status: 'on_device', syncProgress: 0});
        Alert.alert('Sync Failed', err.message || 'File transfer failed');
        navigation.goBack();
      });
  }, []);

  const handleCancel = useCallback(() => {
    PlaudFileSync.cancelSync();
    updateRecording(recordingId, {status: 'on_device', syncProgress: 0});
    navigation.goBack();
  }, [recordingId, updateRecording, navigation]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.title}>SYNCING...</Text>

        <Text style={styles.fileName}>
          Recording {recording?.fileIndex != null ? recording.fileIndex + 1 : ''}
        </Text>
        <Text style={styles.fileSize}>{formatFileSize(fileSize)}</Text>

        <View style={styles.progressContainer}>
          <CircularProgress progress={progress} />
        </View>

        <Text style={styles.progressText}>
          {Math.round(progress)}% | {formatFileSize(bytesTransferred)} /{' '}
          {formatFileSize(fileSize)}
        </Text>

        <Text style={styles.statusText}>
          Transferring file from{' '}
          {connectedDevice?.name || 'device'}...
        </Text>

        <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
          <Text style={styles.cancelText}>Cancel Sync</Text>
        </TouchableOpacity>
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: theme.spacing.lg,
  },
  fileName: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
  },
  fileSize: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing.xl,
  },
  progressContainer: {
    marginBottom: theme.spacing.lg,
  },
  progressText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing.sm,
  },
  statusText: {
    color: theme.colors.textTertiary,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing.xl,
  },
  cancelButton: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.danger,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
  },
  cancelText: {
    color: theme.colors.danger,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
});
