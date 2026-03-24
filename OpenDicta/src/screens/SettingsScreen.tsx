import React from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useSettingsStore} from '../store/useSettingsStore';
import {useDeviceStore} from '../store/useDeviceStore';
import {ConnectionManager} from '../ble/ConnectionManager';
import {PlaudBleManager} from '../ble/PlaudBleManager';
import {PlaudAPI} from '../plaud-sdk/PlaudAPI';
import {PromptEditor} from '../components/PromptEditor';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

export function SettingsScreen({navigation}: Props) {
  const settings = useSettingsStore();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.backButton}>{'<'} Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Settings</Text>
          <View style={{width: 60}} />
        </View>

        <ScrollView
          style={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>AI CONFIGURATION</Text>

          <Text style={styles.fieldLabel}>Endpoint URL</Text>
          <TextInput
            style={styles.textInput}
            value={settings.aiEndpointUrl}
            onChangeText={v => settings.updateSettings({aiEndpointUrl: v})}
            placeholder="https://api.openai.com/v1"
            placeholderTextColor={theme.colors.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>API Key</Text>
          <TextInput
            style={styles.textInput}
            value={settings.aiApiKey}
            onChangeText={v => settings.updateSettings({aiApiKey: v})}
            placeholder="sk-..."
            placeholderTextColor={theme.colors.textTertiary}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>Model</Text>
          <TextInput
            style={styles.textInput}
            value={settings.aiModel}
            onChangeText={v => settings.updateSettings({aiModel: v})}
            placeholder="gpt-4o"
            placeholderTextColor={theme.colors.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.sectionTitle, {marginTop: theme.spacing.xl}]}>
            PROMPTS
          </Text>

          <PromptEditor
            label="Transcription Prompt"
            value={settings.transcriptionPrompt}
            onChangeText={v =>
              settings.updateSettings({transcriptionPrompt: v})
            }
            placeholder="System prompt for audio transcription..."
          />

          <PromptEditor
            label="Summary / Notes Prompt"
            value={settings.summaryPrompt}
            onChangeText={v => settings.updateSettings({summaryPrompt: v})}
            placeholder="System prompt for generating summaries..."
          />

          <Text style={[styles.sectionTitle, {marginTop: theme.spacing.xl}]}>
            DEVICE
          </Text>

          <TouchableOpacity
            style={styles.dangerButton}
            onPress={() => {
              Alert.alert(
                'Clear BLE Cache',
                'This clears cached RSA keys, SN signature, and forces a full re-pair on next connect.',
                [
                  {text: 'Cancel', style: 'cancel'},
                  {
                    text: 'Clear',
                    style: 'destructive',
                    onPress: async () => {
                      ConnectionManager.clearCache();
                      await PlaudBleManager.disconnect();
                      useDeviceStore.getState().setConnectionState('disconnected');
                      Alert.alert('Cleared', 'BLE cache cleared. Reconnect will do a full handshake.');
                    },
                  },
                ],
              );
            }}>
            <Text style={styles.dangerText}>Clear BLE Cache</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dangerButton}
            onPress={() => {
              Alert.alert(
                'Forget Device',
                'This removes the paired device and all cached credentials. You will need to scan and pair again.',
                [
                  {text: 'Cancel', style: 'cancel'},
                  {
                    text: 'Forget',
                    style: 'destructive',
                    onPress: async () => {
                      ConnectionManager.clearCache();
                      await PlaudBleManager.disconnect();
                      const store = useDeviceStore.getState();
                      if (store.connectedDevice) {
                        store.removePairedDevice(store.connectedDevice.id);
                      }
                      store.setConnectedDevice(null);
                      store.setConnectionState('disconnected');
                      Alert.alert('Done', 'Device forgotten. Also forget it in iOS Bluetooth settings for a clean re-pair.');
                    },
                  },
                ],
              );
            }}>
            <Text style={styles.dangerText}>Forget Device</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dangerButton}
            onPress={() => {
              Alert.alert(
                'Logout PLAUD',
                'Clears your PLAUD API token. You will need to re-enter it.',
                [
                  {text: 'Cancel', style: 'cancel'},
                  {
                    text: 'Logout',
                    style: 'destructive',
                    onPress: async () => {
                      await PlaudAPI.logout();
                      ConnectionManager.clearCache();
                      Alert.alert('Logged out', 'PLAUD token cleared.');
                    },
                  },
                ],
              );
            }}>
            <Text style={styles.dangerText}>Logout PLAUD Account</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.resetButton}
            onPress={settings.resetSettings}>
            <Text style={styles.resetText}>Reset AI Settings to Defaults</Text>
          </TouchableOpacity>
        </ScrollView>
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
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
  },
  backButton: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
  },
  content: {
    flex: 1,
    paddingHorizontal: theme.spacing.md,
  },
  sectionTitle: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  fieldLabel: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
    marginBottom: theme.spacing.xs,
  },
  textInput: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  dangerButton: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.danger,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  dangerText: {
    color: theme.colors.danger,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  resetButton: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.textTertiary,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginVertical: theme.spacing.xl,
  },
  resetText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
});
