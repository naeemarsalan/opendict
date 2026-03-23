import React, {useCallback} from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useDeviceStore} from '../store/useDeviceStore';
import {useRecordingsStore} from '../store/useRecordingsStore';
import {DeviceCard} from '../components/DeviceCard';
import {RecordingListItem} from '../components/RecordingListItem';
import type {Recording} from '../models/Recording';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export function HomeScreen({navigation}: Props) {
  const {connectedDevice, connectionState, batteryLevel} = useDeviceStore();
  const {recordings} = useRecordingsStore();

  const sortedRecordings = [...recordings].sort(
    (a, b) => b.createdAt - a.createdAt,
  );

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
          <DeviceCard
            name={connectedDevice.name}
            connectionState={connectionState}
            batteryLevel={batteryLevel}
          />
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
});
