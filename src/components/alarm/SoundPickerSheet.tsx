import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import type { AlarmSoundId } from '@/types/alarm';
import {
  BUNDLED_ALARM_SOUNDS,
  getAlarmAudioSource,
  persistCustomAlarmSoundAsync,
} from '@/utils/alarmSounds';

interface SoundPickerSheetProps {
  visible: boolean;
  selectedSoundId: AlarmSoundId;
  customSoundUri: string | null;
  customSoundName: string | null;
  onSelect: (selection: {
    soundId: AlarmSoundId;
    customSoundUri: string | null;
    customSoundName: string | null;
  }) => void;
  onClose: () => void;
}

function SoundPickerBody({
  selectedSoundId,
  customSoundUri,
  customSoundName,
  onSelect,
  onClose,
}: Omit<SoundPickerSheetProps, 'visible'>) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [pickingCustom, setPickingCustom] = useState(false);
  const playerRef = useRef<AudioPlayer | null>(null);
  const stopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const releasePlayerResources = useCallback(() => {
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    if (playerRef.current) {
      try {
        playerRef.current.pause();
        playerRef.current.release();
      } catch {
        // Ignore release errors
      }
      playerRef.current = null;
    }
  }, []);

  const stopPreview = useCallback(() => {
    releasePlayerResources();
    setPreviewingId(null);
  }, [releasePlayerResources]);

  useEffect(() => {
    return () => {
      releasePlayerResources();
    };
  }, [releasePlayerResources]);

  const handleTogglePreview = async (
    key: string,
    soundId: AlarmSoundId,
    uriOverride?: string | null
  ) => {
    if (previewingId === key) {
      stopPreview();
      return;
    }

    stopPreview();
    const source = getAlarmAudioSource(soundId, uriOverride ?? customSoundUri);
    if (!source) return;

    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'duckOthers',
      });
      const player = createAudioPlayer(source);
      player.loop = true;
      player.volume = 0.9;
      player.play();
      playerRef.current = player;
      setPreviewingId(key);

      // Auto-stop preview after 6 seconds so user doesn't leave it looping accidentally
      stopTimeoutRef.current = setTimeout(() => {
        stopPreview();
      }, 6000);
    } catch {
      stopPreview();
      Alert.alert('Playback Error', 'Could not preview this audio file.');
    }
  };

  const handlePickCustomAudio = async () => {
    if (pickingCustom) return;
    stopPreview();
    setPickingCustom(true);

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const persisted = await persistCustomAlarmSoundAsync(
        asset.uri,
        asset.name
      );

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      }

      onSelect({
        soundId: 'custom',
        customSoundUri: persisted.uri,
        customSoundName: persisted.name,
      });

      await handleTogglePreview('custom', 'custom', persisted.uri);
    } catch {
      Alert.alert(
        'Audio Import Failed',
        'Could not import the selected audio file. Please try another audio track.'
      );
    } finally {
      setPickingCustom(false);
    }
  };

  const handleChooseBundled = (soundId: Exclude<AlarmSoundId, 'custom'>) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    onSelect({
      soundId,
      customSoundUri,
      customSoundName,
    });
  };

  return (
      <View style={styles.backdrop}>
        <Pressable
          style={styles.dismissArea}
          onPress={() => {
            stopPreview();
            onClose();
          }}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              Alarm Sound
            </Text>
            <Pressable
              onPress={() => {
                stopPreview();
                onClose();
              }}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceSecondary },
              ]}
              accessibilityLabel="Close sound picker"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              BUILT-IN TONES
            </Text>

            {BUNDLED_ALARM_SOUNDS.map((item) => {
              const selected = selectedSoundId === item.id;
              const isPlaying = previewingId === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => handleChooseBundled(item.id)}
                  style={({ pressed }) => [
                    styles.soundRow,
                    {
                      backgroundColor: selected
                        ? colors.accentSoft
                        : colors.surfaceSecondary,
                      borderColor: selected ? colors.accent : colors.border,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? colors.accent : colors.textMuted}
                  />

                  <View style={styles.soundInfo}>
                    <Text style={[styles.soundName, { color: colors.text }]}>
                      {item.name}
                    </Text>
                    <Text
                      style={[
                        styles.soundDesc,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {item.description}
                    </Text>
                  </View>

                  {item.asset !== null ? (
                    <Pressable
                      onPress={() => handleTogglePreview(item.id, item.id)}
                      hitSlop={8}
                      style={[
                        styles.previewBtn,
                        {
                          backgroundColor: isPlaying
                            ? colors.accent
                            : colors.surface,
                          borderColor: isPlaying
                            ? colors.accent
                            : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={isPlaying ? 'stop' : 'play'}
                        size={14}
                        color={isPlaying ? colors.accentText : colors.text}
                      />
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}

            <Text
              style={[
                styles.sectionLabel,
                { color: colors.textSecondary, marginTop: 8 },
              ]}
            >
              CUSTOM AUDIO FROM DEVICE
            </Text>

            {customSoundUri ? (
              <Pressable
                onPress={() =>
                  onSelect({
                    soundId: 'custom',
                    customSoundUri,
                    customSoundName,
                  })
                }
                style={[
                  styles.soundRow,
                  {
                    backgroundColor:
                      selectedSoundId === 'custom'
                        ? colors.accentSoft
                        : colors.surfaceSecondary,
                    borderColor:
                      selectedSoundId === 'custom'
                        ? colors.accent
                        : colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={
                    selectedSoundId === 'custom'
                      ? 'radio-button-on'
                      : 'radio-button-off'
                  }
                  size={20}
                  color={
                    selectedSoundId === 'custom'
                      ? colors.accent
                      : colors.textMuted
                  }
                />

                <View style={styles.soundInfo}>
                  <Text
                    numberOfLines={1}
                    style={[styles.soundName, { color: colors.text }]}
                  >
                    {customSoundName || 'Custom Audio'}
                  </Text>
                  <Text
                    style={[styles.soundDesc, { color: colors.textSecondary }]}
                  >
                    Saved in app storage for ringing
                  </Text>
                </View>

                <Pressable
                  onPress={() => handleTogglePreview('custom', 'custom')}
                  hitSlop={8}
                  style={[
                    styles.previewBtn,
                    {
                      backgroundColor:
                        previewingId === 'custom'
                          ? colors.accent
                          : colors.surface,
                      borderColor:
                        previewingId === 'custom'
                          ? colors.accent
                          : colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={previewingId === 'custom' ? 'stop' : 'play'}
                    size={14}
                    color={
                      previewingId === 'custom'
                        ? colors.accentText
                        : colors.text
                    }
                  />
                </Pressable>
              </Pressable>
            ) : null}

            <Pressable
              onPress={handlePickCustomAudio}
              disabled={pickingCustom}
              style={({ pressed }) => [
                styles.pickBtn,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.accent,
                  opacity: pressed || pickingCustom ? 0.75 : 1,
                },
              ]}
            >
              {pickingCustom ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Ionicons
                  name="folder-open-outline"
                  size={18}
                  color={colors.accent}
                />
              )}
              <Text style={[styles.pickBtnText, { color: colors.accent }]}>
                {customSoundUri
                  ? 'Choose Different Audio File'
                  : 'Pick Audio File from Device'}
              </Text>
            </Pressable>

            <Text style={[styles.footnote, { color: colors.textMuted }]}>
              Custom audio files play when the alarm rings inside WI@HN.
              Background OS notifications fall back to Classic Pulse.
            </Text>
          </ScrollView>
        </View>
      </View>
  );
}

export function SoundPickerSheet(props: SoundPickerSheetProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="slide"
      onRequestClose={props.onClose}
    >
      {props.visible ? (
        <SoundPickerBody
          selectedSoundId={props.selectedSoundId}
          customSoundUri={props.customSoundUri}
          customSoundName={props.customSoundName}
          onSelect={props.onSelect}
          onClose={props.onClose}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: 9,
    paddingBottom: 12,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 2,
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  soundInfo: {
    flex: 1,
    gap: 2,
  },
  soundName: {
    fontSize: 15,
    fontWeight: '700',
  },
  soundDesc: {
    fontSize: 12.5,
  },
  previewBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    marginTop: 4,
  },
  pickBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  footnote: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 4,
  },
});
