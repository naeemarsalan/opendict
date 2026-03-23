import React from 'react';
import {View, Text, StyleSheet, ScrollView} from 'react-native';
import {theme} from '../theme/theme';
import type {TranscriptSegment} from '../models/Transcript';
import {formatDuration} from '../utils/formatters';

interface TranscriptViewProps {
  segments: TranscriptSegment[];
}

export function TranscriptView({segments}: TranscriptViewProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>FULL TRANSCRIPT</Text>
      {segments.map((segment, index) => (
        <View key={index} style={styles.segment}>
          <View style={styles.segmentHeader}>
            <Text style={styles.speaker}>{segment.speaker.toUpperCase()}</Text>
            <Text style={styles.timestamp}>
              {formatDuration(segment.startTime)}
            </Text>
          </View>
          <Text style={styles.text}>{segment.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: theme.spacing.lg,
  },
  sectionTitle: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: theme.spacing.md,
  },
  segment: {
    marginBottom: theme.spacing.md,
  },
  segmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  speaker: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  timestamp: {
    color: theme.colors.textTertiary,
    fontSize: theme.fontSize.xs,
  },
  text: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    lineHeight: 20,
  },
});
