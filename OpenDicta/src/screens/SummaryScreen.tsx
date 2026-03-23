import React, {useState, useMemo} from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {theme} from '../theme/theme';
import {useRecordingsStore} from '../store/useRecordingsStore';
import {TranscriptView} from '../components/TranscriptView';
import {SummaryView} from '../components/SummaryView';
import {formatDateTime} from '../utils/formatters';
import type {TranscriptSegment} from '../models/Transcript';

type Props = NativeStackScreenProps<RootStackParamList, 'Summary'>;

export function SummaryScreen({navigation, route}: Props) {
  const {recordingId, transcript: transcriptJson, summary: summaryJson} = route.params;
  const recording = useRecordingsStore(s =>
    s.recordings.find(r => r.id === recordingId),
  );
  const removeRecording = useRecordingsStore(s => s.removeRecording);

  const transcriptData = useMemo(() => {
    try {
      return JSON.parse(transcriptJson || '{}');
    } catch {
      return {};
    }
  }, [transcriptJson]);

  const summaryData = useMemo(() => {
    try {
      return JSON.parse(summaryJson || '{}');
    } catch {
      return {};
    }
  }, [summaryJson]);

  const [isEditing, setIsEditing] = useState(false);
  const [editedSummary, setEditedSummary] = useState(summaryData.summary || '');

  const segments: TranscriptSegment[] = transcriptData.segments || [];
  const title = summaryData.title || `Recording ${(recording?.fileIndex ?? 0) + 1}`;
  const summary = isEditing ? editedSummary : (summaryData.summary || '');

  const handleExportPdf = async () => {
    try {
      const RNHTMLtoPDF = require('react-native-html-to-pdf').default;
      const html = buildExportHtml(title, summary, segments, recording?.createdAt);
      const result = await RNHTMLtoPDF.convert({
        html,
        fileName: title.replace(/\s+/g, '_'),
        directory: 'Documents',
      });
      Alert.alert('PDF Exported', `Saved to: ${result.filePath}`);
    } catch (err: any) {
      Alert.alert('Export Failed', err.message || 'Could not generate PDF');
    }
  };

  const handleDelete = () => {
    Alert.alert('Delete Recording', 'This will permanently delete this recording and its transcript.', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removeRecording(recordingId);
          navigation.popToTop();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.backButton}>{'<'} Back</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>{title.toUpperCase()}</Text>
          <Text style={styles.dateTime}>
            {recording ? formatDateTime(recording.createdAt) : ''}
          </Text>

          {isEditing ? (
            <View style={styles.editContainer}>
              <Text style={styles.editLabel}>EDIT SUMMARY</Text>
              <TextInput
                style={styles.editInput}
                value={editedSummary}
                onChangeText={setEditedSummary}
                multiline
                textAlignVertical="top"
              />
              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => setIsEditing(false)}>
                <Text style={styles.saveButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          ) : (
            summary && <SummaryView summary={summary} />
          )}

          {segments.length > 0 && <TranscriptView segments={segments} />}
        </ScrollView>

        <View style={styles.actionBar}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => setIsEditing(!isEditing)}>
            <Text style={styles.actionText}>
              {isEditing ? 'Cancel Edit' : 'Edit Notes'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={handleExportPdf}>
            <Text style={styles.actionText}>Export PDF</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={handleDelete}>
            <Text style={[styles.actionText, {color: theme.colors.danger}]}>
              Delete
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

function buildExportHtml(
  title: string,
  summary: string,
  segments: TranscriptSegment[],
  createdAt?: number,
): string {
  const date = createdAt ? new Date(createdAt).toLocaleString() : '';
  const summaryHtml = summary
    .split('\n')
    .filter(l => l.trim())
    .map(l => `<p>${l}</p>`)
    .join('');
  const segmentsHtml = segments
    .map(
      s =>
        `<div style="margin-bottom:12px;"><strong style="color:#4A9EFF;">${s.speaker}</strong><br/>${s.text}</div>`,
    )
    .join('');

  return `
    <html>
    <head><style>
      body { font-family: -apple-system, sans-serif; padding: 24px; color: #333; }
      h1 { font-size: 24px; margin-bottom: 4px; }
      .date { color: #888; font-size: 14px; margin-bottom: 24px; }
      h2 { font-size: 18px; color: #666; margin-top: 24px; }
      p { font-size: 14px; line-height: 1.6; }
    </style></head>
    <body>
      <h1>${title}</h1>
      <div class="date">${date}</div>
      <h2>Summary</h2>
      ${summaryHtml}
      <h2>Full Transcript</h2>
      ${segmentsHtml}
    </body>
    </html>
  `;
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
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  backButton: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
  },
  content: {
    flex: 1,
    paddingHorizontal: theme.spacing.md,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: theme.spacing.md,
  },
  dateTime: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing.lg,
  },
  editContainer: {
    marginBottom: theme.spacing.lg,
  },
  editLabel: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: theme.spacing.sm,
  },
  editInput: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    padding: theme.spacing.md,
    minHeight: 160,
    lineHeight: 20,
  },
  saveButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  saveButtonText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  actionBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
  },
  actionButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  actionText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
  },
});
