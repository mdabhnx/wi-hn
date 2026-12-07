import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ThemeColors } from '@/theme/colors';
import type { NoteBlock } from '@/types/note';
import { formatDurationMs } from '@/utils/blocks';

const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  directory: 'document',
  isMeteringEnabled: true,
};

const BAR_COUNT = 26;

const DEFAULT_WAVEFORM = [
  0.28, 0.42, 0.62, 0.48, 0.78, 0.9, 0.68, 0.44, 0.56, 0.82, 0.94, 0.72, 0.5,
  0.38, 0.66, 0.86, 0.96, 0.76, 0.54, 0.4, 0.68, 0.84, 0.6, 0.44, 0.52, 0.34,
];

function normalizeMetering(db?: number): number {
  if (db === undefined || Number.isNaN(db)) return 0.28;
  const clamped = Math.max(-52, Math.min(-8, db));
  return Number((0.24 + ((clamped + 52) / 44) * 0.76).toFixed(2));
}

function smoothAndDownsample(samples: number[], targetCount = BAR_COUNT): number[] {
  if (samples.length === 0) return DEFAULT_WAVEFORM;

  const bucketed: number[] = [];
  if (samples.length <= targetCount) {
    for (let i = 0; i < targetCount; i += 1) {
      const idx = Math.floor((i / targetCount) * samples.length);
      bucketed.push(samples[idx] ?? 0.3);
    }
  } else {
    const bucketSize = samples.length / targetCount;
    for (let i = 0; i < targetCount; i += 1) {
      const start = Math.floor(i * bucketSize);
      const end = Math.max(start + 1, Math.floor((i + 1) * bucketSize));
      let sum = 0;
      for (let j = start; j < end; j += 1) {
        sum += samples[j] ?? 0.3;
      }
      bucketed.push(sum / (end - start));
    }
  }

  // Gentle 3-tap smoothing so bars look organic rather than spiky
  return bucketed.map((val, idx, arr) => {
    const prev = arr[idx - 1] ?? val;
    const next = arr[idx + 1] ?? val;
    const smoothed = prev * 0.22 + val * 0.56 + next * 0.22;
    return Number(Math.max(0.24, Math.min(1, smoothed)).toFixed(2));
  });
}

interface VoiceNoteBlockProps {
  block: NoteBlock;
  colors: ThemeColors;
  onFocus: (id: string) => void;
  onSaveAudio: (
    id: string,
    uri: string,
    durationMs: number,
    waveform: number[]
  ) => void;
  onUpdateLabel: (id: string, label: string) => void;
  onDelete: (id: string) => void;
}

export function VoiceNoteBlock({
  block,
  colors,
  onFocus,
  onSaveAudio,
  onDelete,
}: VoiceNoteBlockProps) {
  if (block.audioUri) {
    return (
      <VoiceNotePlayer
        block={block}
        audioUri={block.audioUri}
        colors={colors}
        onFocus={onFocus}
        onDelete={onDelete}
      />
    );
  }

  return (
    <VoiceNoteRecorder
      block={block}
      colors={colors}
      onFocus={onFocus}
      onSaveAudio={onSaveAudio}
      onDelete={onDelete}
    />
  );
}

function VoiceNoteRecorder({
  block,
  colors,
  onFocus,
  onSaveAudio,
  onDelete,
}: {
  block: NoteBlock;
  colors: ThemeColors;
  onFocus: (id: string) => void;
  onSaveAudio: (
    id: string,
    uri: string,
    durationMs: number,
    waveform: number[]
  ) => void;
  onDelete: (id: string) => void;
}) {
  const audioRecorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(audioRecorder, 120);

  const [permissionDenied, setPermissionDenied] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveBars, setLiveBars] = useState<number[]>(() =>
    Array.from({ length: BAR_COUNT }, () => 0.26)
  );
  const [isSaving, setIsSaving] = useState(false);

  const samplesRef = useRef<number[]>([]);
  const smoothedLevelRef = useRef(0.28);
  const startedOnceRef = useRef(false);
  const isRecordingRef = useRef(false);

  useEffect(() => {
    isRecordingRef.current = recorderState.isRecording;
    if (!recorderState.isRecording) return;

    const timer = setInterval(() => {
      const current = audioRecorder.getStatus();
      const raw = normalizeMetering(current.metering);
      const smoothed = smoothedLevelRef.current * 0.45 + raw * 0.55;
      smoothedLevelRef.current = smoothed;
      samplesRef.current.push(smoothed);
      setLiveBars((prev) => [...prev.slice(1), smoothed]);
    }, 110);

    return () => clearInterval(timer);
  }, [audioRecorder, recorderState.isRecording]);

  const startRecording = useCallback(async () => {
    setErrorMsg(null);
    setPermissionDenied(false);
    setPermissionBlocked(false);
    try {
      const existing = await AudioModule.getRecordingPermissionsAsync();
      const status = existing.granted
        ? existing
        : existing.canAskAgain
          ? await AudioModule.requestRecordingPermissionsAsync()
          : existing;
      if (!status.granted) {
        setPermissionDenied(true);
        setPermissionBlocked(!status.canAskAgain);
        return;
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });

      await audioRecorder.prepareToRecordAsync(RECORDING_OPTIONS);
      audioRecorder.record();

      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start recording.'
      );
    }
  }, [audioRecorder]);

  useEffect(() => {
    if (block.autoRecord && !startedOnceRef.current) {
      startedOnceRef.current = true;
      startRecording();
    }
  }, [block.autoRecord, startRecording]);

  useEffect(() => {
    return () => {
      if (isRecordingRef.current) {
        audioRecorder.stop().catch(() => {});
        setAudioModeAsync({
          playsInSilentMode: true,
          allowsRecording: false,
        }).catch(() => {});
      }
    };
  }, [audioRecorder]);

  const handleStopAndSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const durationMs = recorderState.durationMillis;
      await audioRecorder.stop();
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      });

      const uri = audioRecorder.uri;
      if (uri) {
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        onSaveAudio(
          block.id,
          uri,
          durationMs,
          smoothAndDownsample(samplesRef.current, BAR_COUNT)
        );
      } else {
        setErrorMsg('No audio file was captured.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save recording.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = async () => {
    if (recorderState.isRecording) {
      await audioRecorder.stop().catch(() => {});
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      }).catch(() => {});
    }
    onDelete(block.id);
  };

  return (
    <Pressable
      onPress={() => onFocus(block.id)}
      style={[
        styles.capsule,
        { backgroundColor: colors.quoteBg },
      ]}
    >
      <View style={styles.mainRow}>
        <Pressable
          onPress={recorderState.isRecording ? handleStopAndSave : startRecording}
          disabled={isSaving}
          accessibilityLabel={
            recorderState.isRecording ? 'Stop and save voice note' : 'Start recording'
          }
          style={({ pressed }) => [
            styles.circleBtn,
            {
              backgroundColor: recorderState.isRecording
                ? colors.danger
                : colors.accent,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons
            name={recorderState.isRecording ? 'stop' : 'mic'}
            size={18}
            color="#FFFFFF"
          />
        </Pressable>

        <View style={styles.waveContainer}>
          {liveBars.map((bar, idx) => (
            <View
              key={idx}
              style={[
                styles.waveBar,
                {
                  height: Math.max(6, Math.round(bar * 28)),
                  backgroundColor: recorderState.isRecording
                    ? colors.quoteBar
                    : colors.textMuted,
                  opacity: recorderState.isRecording ? 1 : 0.4,
                },
              ]}
            />
          ))}
        </View>

        <Text style={[styles.timeText, { color: colors.accent }]}>
          {formatDurationMs(recorderState.durationMillis)}
        </Text>

        {recorderState.isRecording ? (
          <Pressable
            onPress={handleStopAndSave}
            disabled={isSaving}
            style={[styles.savePill, { backgroundColor: colors.accent }]}
            accessibilityLabel="Save recording"
          >
            <Text style={[styles.savePillText, { color: colors.accentText }]}>
              Save
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={handleCancel}
          hitSlop={8}
          accessibilityLabel="Discard voice note"
          style={styles.deleteBtn}
        >
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      {permissionDenied || errorMsg ? (
        <View style={styles.hintRow}>
          <Text style={[styles.subHint, { color: colors.danger }]}>
            {permissionDenied
              ? permissionBlocked
                ? 'Microphone access is disabled in system settings.'
                : 'Microphone permission denied. Tap the mic to retry.'
              : errorMsg}
          </Text>
          {permissionDenied && permissionBlocked && Platform.OS !== 'web' ? (
            <Pressable
              onPress={() => {
                Linking.openSettings().catch(() => {});
              }}
              hitSlop={8}
            >
              <Text style={[styles.settingsLink, { color: colors.accent }]}>
                Open Settings
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

function VoiceNotePlayer({
  block,
  audioUri,
  colors,
  onFocus,
  onDelete,
}: {
  block: NoteBlock;
  audioUri: string;
  colors: ThemeColors;
  onFocus: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const player = useAudioPlayer(audioUri, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [waveWidth, setWaveWidth] = useState(0);

  const totalSeconds =
    status.duration > 0
      ? status.duration
      : (block.audioDurationMs ?? 0) / 1000;
  const currentSeconds = Math.min(
    status.currentTime,
    totalSeconds || status.currentTime
  );
  const progress =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, currentSeconds / totalSeconds))
      : 0;

  const rawBars = block.waveform?.length ? block.waveform : DEFAULT_WAVEFORM;
  const bars = smoothAndDownsample(rawBars, BAR_COUNT);

  const handleTogglePlay = async () => {
    onFocus(block.id);
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }

    if (status.playing) {
      player.pause();
      return;
    }

    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
    }).catch(() => {});

    if (
      status.didJustFinish ||
      (totalSeconds > 0 && status.currentTime >= totalSeconds - 0.15)
    ) {
      await player.seekTo(0);
    }
    player.play();
  };

  const handleWaveformPress = async (e: GestureResponderEvent) => {
    if (waveWidth <= 0 || totalSeconds <= 0) return;
    const x = Math.max(0, Math.min(waveWidth, e.nativeEvent.locationX));
    const targetSec = (x / waveWidth) * totalSeconds;
    await player.seekTo(targetSec);
  };

  const onWaveLayout = (e: LayoutChangeEvent) => {
    setWaveWidth(e.nativeEvent.layout.width);
  };

  const activeTimeDisplay = status.playing
    ? formatDurationMs(currentSeconds * 1000)
    : formatDurationMs(totalSeconds * 1000);

  return (
    <Pressable
      onPress={() => onFocus(block.id)}
      style={[
        styles.capsule,
        { backgroundColor: colors.surfaceSecondary },
      ]}
    >
      <View style={styles.mainRow}>
        <Pressable
          onPress={handleTogglePlay}
          accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'}
          style={({ pressed }) => [
            styles.circleBtn,
            {
              backgroundColor: colors.accent,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons
            name={status.playing ? 'pause' : 'play'}
            size={19}
            color={colors.accentText}
            style={status.playing ? undefined : { marginLeft: 2 }}
          />
        </Pressable>

        <Pressable
          onPress={handleWaveformPress}
          onLayout={onWaveLayout}
          style={styles.waveContainer}
        >
          {bars.map((bar, idx) => {
            const barProgress = (idx + 0.5) / bars.length;
            const isPlayed =
              status.playing || currentSeconds > 0
                ? barProgress <= progress
                : false;
            return (
              <View
                key={idx}
                style={[
                  styles.waveBar,
                  {
                    height: Math.max(6, Math.round(bar * 28)),
                    backgroundColor: isPlayed
                      ? colors.accent
                      : colors.textMuted,
                    opacity: isPlayed ? 1 : 0.45,
                  },
                ]}
              />
            );
          })}
        </Pressable>

        <Text style={[styles.timeText, { color: colors.textSecondary }]}>
          {activeTimeDisplay}
        </Text>

        <Pressable
          onPress={() => onDelete(block.id)}
          hitSlop={8}
          accessibilityLabel="Delete voice note"
          style={styles.deleteBtn}
        >
          <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  capsule: {
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginVertical: 6,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 30,
  },
  waveBar: {
    width: 3,
    borderRadius: 999,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 34,
    textAlign: 'right',
  },
  savePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  savePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deleteBtn: {
    padding: 2,
  },
  hintRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    marginLeft: 4,
  },
  subHint: {
    fontSize: 12,
    fontWeight: '500',
  },
  settingsLink: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
