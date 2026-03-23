import React, {useEffect, useCallback} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useRecordingsStore} from '../store/useRecordingsStore';
import {useProcessingStore} from '../store/useProcessingStore';
import {WaveformView} from '../components/WaveformView';
import {formatDuration} from '../utils/formatters';
import {TranscriptionService} from '../ai/TranscriptionService';
import {SummaryService} from '../ai/SummaryService';

type Props = NativeStackScreenProps<RootStackParamList, 'Processing'>;

export function ProcessingScreen({navigation, route}: Props) {
  const {recordingId} = route.params;
  const recording = useRecordingsStore(s =>
    s.recordings.find(r => r.id === recordingId),
  );
  const updateRecording = useRecordingsStore(s => s.updateRecording);
  const {phase, partialTranscript, startProcessing, setPhase, appendTranscript, setError, reset} =
    useProcessingStore();

  useEffect(() => {
    if (!recording?.localPath) return;

    startProcessing(recordingId);
    updateRecording(recordingId, {status: 'processing'});

    (async () => {
      try {
        // Step 1: Transcribe
        const transcript = await TranscriptionService.transcribe(
          recording.localPath!,
          text => appendTranscript(text),
        );

        // Step 2: Summarize
        setPhase('summarizing');
        const summary = await SummaryService.summarize(transcript.fullText);

        // Step 3: Save and navigate
        updateRecording(recordingId, {status: 'completed'});
        setPhase('complete');
        navigation.replace('Summary', {
          recordingId,
          transcript: JSON.stringify(transcript),
          summary: JSON.stringify(summary),
        });
      } catch (err: any) {
        setError(err.message || 'Processing failed');
        updateRecording(recordingId, {status: 'synced'});
        Alert.alert('Processing Failed', err.message || 'An error occurred');
      }
    })();

    return () => reset();
  }, []);

  const handleCancel = useCallback(() => {
    reset();
    updateRecording(recordingId, {status: 'synced'});
    navigation.goBack();
  }, [recordingId, updateRecording, navigation, reset]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.title}>PROCESSING AUDIO</Text>

        <Text style={styles.fileName}>
          Recording {recording?.fileIndex != null ? recording.fileIndex + 1 : ''}
        </Text>
        {recording?.duration && (
          <Text style={styles.duration}>
            {formatDuration(recording.duration)}
          </Text>
        )}

        <View style={styles.waveformContainer}>
          <WaveformView isAnimating={phase === 'transcribing' || phase === 'summarizing'} />
        </View>

        <ScrollView style={styles.transcriptPreview} nestedScrollEnabled>
          <Text style={styles.transcriptText}>
            {partialTranscript || 'Waiting for transcription...'}
          </Text>
        </ScrollView>

        <View style={styles.statusContainer}>
          <Text style={styles.statusText}>
            {phase === 'transcribing' && 'TRANSCRIBING & CREATING NOTES...'}
            {phase === 'summarizing' && 'GENERATING SUMMARY...'}
            {phase === 'complete' && 'COMPLETE'}
            {phase === 'error' && 'ERROR'}
            {phase === 'idle' && 'PREPARING...'}
          </Text>
        </View>

        <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
          <Text style={styles.cancelText}>X</Text>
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
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  fileName: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
  },
  duration: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing.lg,
  },
  waveformContainer: {
    width: '100%',
    marginBottom: theme.spacing.lg,
  },
  transcriptPreview: {
    flex: 1,
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  transcriptText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    lineHeight: 22,
  },
  statusContainer: {
    paddingVertical: theme.spacing.md,
  },
  statusText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '600',
    letterSpacing: 1,
  },
  cancelButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  cancelText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
  },
});
