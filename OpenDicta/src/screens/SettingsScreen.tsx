import React from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useSettingsStore} from '../store/useSettingsStore';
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

          <TouchableOpacity
            style={styles.resetButton}
            onPress={settings.resetSettings}>
            <Text style={styles.resetText}>Reset to Defaults</Text>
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
  resetButton: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.danger,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginVertical: theme.spacing.xl,
  },
  resetText: {
    color: theme.colors.danger,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
});
