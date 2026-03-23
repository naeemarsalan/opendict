import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import {theme} from '../theme/theme';
import type {Recording} from '../models/Recording';
import {formatDate, formatTime, formatFileSize, formatDuration} from '../utils/formatters';

interface RecordingListItemProps {
  recording: Recording;
  onPress: (recording: Recording) => void;
}

function statusIcon(status: Recording['status']): string {
  switch (status) {
    case 'on_device':
      return '[ ]';
    case 'syncing':
      return '[~]';
    case 'synced':
      return '[v]';
    case 'processing':
      return '[*]';
    case 'completed':
      return '[+]';
  }
}

export function RecordingListItem({recording, onPress}: RecordingListItemProps) {
  return (
    <TouchableOpacity
      style={styles.container}
      onPress={() => onPress(recording)}
      activeOpacity={0.7}>
      <View style={styles.leftSection}>
        <Text style={styles.icon}>{statusIcon(recording.status)}</Text>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            Recording {recording.fileIndex + 1}
          </Text>
          <Text style={styles.meta}>
            {formatDate(recording.createdAt)}
            {recording.duration
              ? ` · ${formatDuration(recording.duration)}`
              : ` · ${formatFileSize(recording.fileSize)}`}
          </Text>
        </View>
      </View>
      <Text style={styles.time}>{formatTime(recording.createdAt)}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  icon: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    fontFamily: 'Courier',
    marginRight: theme.spacing.md,
  },
  info: {
    flex: 1,
  },
  name: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '500',
  },
  meta: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginTop: 2,
  },
  time: {
    color: theme.colors.textTertiary,
    fontSize: theme.fontSize.sm,
  },
});
