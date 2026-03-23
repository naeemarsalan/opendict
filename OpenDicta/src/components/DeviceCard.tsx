import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {theme} from '../theme/theme';
import type {ConnectionState} from '../models/Device';

interface DeviceCardProps {
  name: string;
  connectionState: ConnectionState;
  batteryLevel: number | null;
}

function connectionLabel(state: ConnectionState): string {
  switch (state) {
    case 'connected':
      return 'Connected';
    case 'disconnected':
      return 'Disconnected';
    case 'connecting':
      return 'Connecting...';
    case 'enabling_notifications':
      return 'Setting up...';
    case 'pre_handshake':
    case 'handshake':
    case 'two_handshake':
      return 'Authenticating...';
    case 'sync_time':
      return 'Syncing time...';
  }
}

function connectionColor(state: ConnectionState): string {
  if (state === 'connected') return theme.colors.accent;
  if (state === 'disconnected') return theme.colors.textTertiary;
  return theme.colors.warning;
}

export function DeviceCard({name, connectionState, batteryLevel}: DeviceCardProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>DEVICES</Text>
      <View style={styles.deviceRow}>
        <View style={styles.deviceInfo}>
          <View style={styles.nameRow}>
            <View
              style={[
                styles.statusDot,
                {backgroundColor: connectionColor(connectionState)},
              ]}
            />
            <Text style={styles.deviceName}>{name}</Text>
          </View>
          <Text style={styles.connectionLabel}>
            {connectionLabel(connectionState)}
          </Text>
        </View>
        {batteryLevel !== null && connectionState === 'connected' && (
          <View style={styles.battery}>
            <Text style={styles.batteryText}>{batteryLevel}%</Text>
            <View style={styles.batteryIcon}>
              <View
                style={[
                  styles.batteryFill,
                  {width: `${Math.min(batteryLevel, 100)}%`},
                ]}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  label: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: theme.spacing.sm,
  },
  deviceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deviceInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: theme.spacing.sm,
  },
  deviceName: {
    color: theme.colors.text,
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
  },
  connectionLabel: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginTop: 2,
    marginLeft: 16,
  },
  battery: {
    alignItems: 'flex-end',
  },
  batteryText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginBottom: 4,
  },
  batteryIcon: {
    width: 30,
    height: 14,
    borderWidth: 1,
    borderColor: theme.colors.textSecondary,
    borderRadius: 3,
    padding: 1,
  },
  batteryFill: {
    height: '100%',
    backgroundColor: theme.colors.accent,
    borderRadius: 1,
  },
});
