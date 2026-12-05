import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type TextStyle,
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

const DEFAULT_WAVEFORM = [
  0.28, 0.45, 0.72, 0.54, 0.88, 0.62, 0.4, 0.76, 0.92, 0.58, 0.44, 0.82, 0.66,
  0.38, 0.7, 0.86, 0.52, 0.42, 0.74, 0.6, 0.34, 0.68, 0.8, 0.48, 0.36, 0.64,
  0.5, 0.32,
];

function normalizeMetering(db?: number): number {
  if (db === undefined || Number.isNaN(db)) return 0.35;
  const clamped = Math.max(-55, Math.min(-5, db));
  return Number((0.18 + ((clamped + 55) / 50) * 0.82).toFixed(2));
}

function downsampleBars(samples: number[], targetCount = 28): number[] {
  if (samples.length === 0) return DEFAULT_WAVEFORM;
  if (samples.length <= targetCount) {
    const padded = [...samples];
    while (padded.length < targetCount) {
      padded.push(samples[padded.length % samples.length] ?? 0.35);
    }
    return padded;
  }
  const bucketSize = samples.length / targetCount;
  const result: number[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    const start = Math.floor(i * bucketSize);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucketSize));
    let sum = 0;
    for (let j = start; j < end; j += 1) {
      sum += samples[j] ?? 0.35;
    }
    result.push(Number((sum / (end - start)).toFixed(2)));
  }
  return result;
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
  onUpdateLabel,
  onDelete,
}: VoiceNoteBlockProps) {
  if (block.audioUri) {
    return (
      <VoiceNotePlayer
        block={block}
        audioUri={block.audioUri}
        colors={colors}
        onFocus={onFocus}
        onUpdateLabel={onUpdateLabel}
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveBars, setLiveBars] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 0.22)
  );
  const [isSaving, setIsSaving] = useState(false);

  const samplesRef = useRef<number[]>([]);
  const startedOnceRef = useRef(false);
  const isRecordingRef = useRef(false);

  useEffect(() => {
    isRecordingRef.current = recorderState.isRecording;
    if (!recorderState.isRecording) return;

    const timer = setInterval(() => {
      const current = audioRecorder.getStatus();
      const level = normalizeMetering(current.metering);
      samplesRef.current.push(level);
      setLiveBars((prev) => [...prev.slice(1), level]);
    }, 120);

    return () => clearInterval(timer);
  }, [audioRecorder, recorderState.isRecording]);

  const startRecording = useCallback(async () => {
    setErrorMsg(null);
    setPermissionDenied(false);
    try {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        setPermissionDenied(true);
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
          downsampleBars(samplesRef.current, 28)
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
        styles.card,
        {
          backgroundColor: colors.quoteBg,
          borderColor: recorderState.isRecording
            ? colors.accent
            : colors.border,
        },
      ]}
    >
      <View style={styles.recTopRow}>
        <View style={styles.recStatusLeft}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: recorderState.isRecording
                  ? colors.danger
                  : colors.accent,
              },
            ]}
          />
          <Text style={[styles.recLabel, { color: colors.text }]}>
            {recorderState.isRecording
              ? 'Recording voice note'
              : permissionDenied
                ? 'Microphone permission needed'
                : 'Voice note'}
          </Text>
        </View>

        <Text style={[styles.timerText, { color: colors.accent }]}>
          {formatDurationMs(recorderState.durationMillis)}
        </Text>
      </View>

      {errorMsg ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>
          {errorMsg}
        </Text>
      ) : null}

      <View style={styles.liveWaveRow}>
        {liveBars.map((bar, idx) => (
          <View
            key={idx}
            style={[
              styles.waveBar,
              {
                height: Math.max(6, Math.round(bar * 30)),
                backgroundColor: recorderState.isRecording
                  ? colors.quoteBar
                  : colors.border,
              },
            ]}
          />
        ))}
      </View>

      <View style={styles.recActions}>
        <Pressable
          onPress={handleCancel}
          style={[
            styles.recBtnSecondary,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons name="trash-outline" size={16} color={colors.danger} />
          <Text style={[styles.recBtnText, { color: colors.danger }]}>
            Discard
          </Text>
        </Pressable>

        {recorderState.isRecording ? (
          <Pressable
            onPress={handleStopAndSave}
            disabled={isSaving}
            style={[
              styles.recBtnPrimary,
              { backgroundColor: colors.accent },
            ]}
          >
            <Ionicons name="stop" size={16} color={colors.accentText} />
            <Text style={[styles.recBtnText, { color: colors.accentText }]}>
              {isSaving ? 'Saving...' : 'Stop & Save'}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={startRecording}
            style={[
              styles.recBtnPrimary,
              { backgroundColor: colors.accent },
            ]}
          >
            <Ionicons name="mic" size={16} color={colors.accentText} />
            <Text style={[styles.recBtnText, { color: colors.accentText }]}>
              {permissionDenied ? 'Grant & Record' : 'Start Recording'}
            </Text>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const PLAYBACK_RATES = [1, 1.5, 2] as const;

function VoiceNotePlayer({
  block,
  audioUri,
  colors,
  onFocus,
  onUpdateLabel,
  onDelete,
}: {
  block: NoteBlock;
  audioUri: string;
  colors: ThemeColors;
  onFocus: (id: string) => void;
  onUpdateLabel: (id: string, label: string) => void;
  onDelete: (id: string) => void;
}) {
  const player = useAudioPlayer(audioUri, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [rateIndex, setRateIndex] = useState(0);
  const [waveWidth, setWaveWidth] = useState(0);

  const totalSeconds =
    status.duration > 0
      ? status.duration
      : (block.audioDurationMs ?? 0) / 1000;
  const currentSeconds = Math.min(status.currentTime, totalSeconds || status.currentTime);
  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, currentSeconds / totalSeconds)) : 0;

  const bars = block.waveform?.length ? block.waveform : DEFAULT_WAVEFORM;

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

  const handleCycleSpeed = () => {
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIdx);
    player.setPlaybackRate(PLAYBACK_RATES[nextIdx]);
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

  return (
    <Pressable
      onPress={() => onFocus(block.id)}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: status.playing ? colors.accent : colors.border,
          shadowColor: colors.shadowColor,
        },
      ]}
    >
      <View style={styles.playerMainRow}>
        <Pressable
          onPress={handleTogglePlay}
          accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'}
          style={({ pressed }) => [
            styles.playBtn,
            {
              backgroundColor: colors.accent,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons
            name={status.playing ? 'pause' : 'play'}
            size={20}
            color={colors.accentText}
            style={status.playing ? undefined : { marginLeft: 2 }}
          />
        </Pressable>

        <View style={styles.playerCenter}>
          <View style={styles.playerHeaderRow}>
            <View style={styles.labelWrap}>
              <Ionicons name="mic-outline" size={14} color={colors.accent} />
              <TextInput
                value={block.text}
                onFocus={() => onFocus(block.id)}
                onChangeText={(txt) => onUpdateLabel(block.id, txt)}
                placeholder="Voice Note"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.labelInput,
                  { color: colors.text },
                  Platform.OS === 'web' && ({ outlineWidth: 0 } as unknown as TextStyle),
                ]}
              />
            </View>

            <Text style={[styles.durationText, { color: colors.textSecondary }]}>
              {formatDurationMs(currentSeconds * 1000)} /{' '}
              {formatDurationMs(totalSeconds * 1000)}
            </Text>
          </View>

          <Pressable
            onPress={handleWaveformPress}
            onLayout={onWaveLayout}
            style={styles.wavePressable}
          >
            {bars.map((bar, idx) => {
              const barProgress = (idx + 0.5) / bars.length;
              const isPlayed = barProgress <= progress;
              return (
                <View
                  key={idx}
                  style={[
                    styles.waveBar,
                    {
                      height: Math.max(6, Math.round(bar * 26)),
                      backgroundColor: isPlayed
                        ? colors.quoteBar
                        : colors.border,
                    },
                  ]}
                />
              );
            })}
          </Pressable>
        </View>

        <View style={styles.playerRightActions}>
          <Pressable
            onPress={handleCycleSpeed}
            style={[
              styles.speedBadge,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
            accessibilityLabel="Change playback speed"
          >
            <Text style={[styles.speedText, { color: colors.text }]}>
              {PLAYBACK_RATES[rateIndex]}x
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onDelete(block.id)}
            hitSlop={8}
            accessibilityLabel="Delete voice note"
          >
            <Ionicons name="trash-outline" size={17} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginVertical: 6,
    gap: 10,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  recTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recStatusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  recLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  timerText: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  liveWaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 34,
    gap: 3,
  },
  waveBar: {
    flex: 1,
    borderRadius: 2,
    minWidth: 2,
  },
  recActions: {
    flexDirection: 'row',
    gap: 10,
  },
  recBtnSecondary: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  recBtnPrimary: {
    flex: 1.4,
    height: 38,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  recBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  playerMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerCenter: {
    flex: 1,
    gap: 6,
  },
  playerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  labelWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  labelInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 0,
  },
  durationText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  wavePressable: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 28,
    gap: 2.5,
  },
  playerRightActions: {
    alignItems: 'center',
    gap: 8,
  },
  speedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  speedText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
