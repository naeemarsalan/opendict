import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {theme} from '../theme/theme';

interface SummaryViewProps {
  summary: string;
}

export function SummaryView({summary}: SummaryViewProps) {
  const lines = summary.split('\n').filter(l => l.trim());

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>SUMMARY</Text>
      {lines.map((line, index) => {
        const trimmed = line.trim();
        const isBullet =
          trimmed.startsWith('-') ||
          trimmed.startsWith('*') ||
          /^\d+[\.\)]/.test(trimmed);
        const text = isBullet ? trimmed.replace(/^[-*]\s*|^\d+[\.\)]\s*/, '') : trimmed;

        return (
          <View key={index} style={styles.bulletRow}>
            {isBullet && <Text style={styles.bullet}>-</Text>}
            <Text
              style={[
                styles.text,
                isBullet && styles.bulletText,
                !isBullet && styles.plainText,
              ]}>
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: theme.spacing.lg,
  },
  sectionTitle: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: theme.spacing.md,
  },
  bulletRow: {
    flexDirection: 'row',
    marginBottom: theme.spacing.sm,
  },
  bullet: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
    fontWeight: '700',
    marginRight: theme.spacing.sm,
    lineHeight: 20,
  },
  text: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    lineHeight: 20,
  },
  bulletText: {
    flex: 1,
  },
  plainText: {
    fontWeight: '600',
  },
});
