import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DateTimePicker,
  type DateTimePickerChangeEvent,
} from '@expo/ui/community/datetime-picker';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SoundPickerSheet } from '@/components/alarm/SoundPickerSheet';
import { useTheme } from '@/context/ThemeContext';
import type { SaveAlarmInput } from '@/db/alarmsRepo';
import type {
  Alarm,
  AlarmCriticalSnooze,
  AlarmPuzzleDifficulty,
  AlarmPuzzleType,
  AlarmSoundId,
} from '@/types/alarm';
import {
  WEEKDAY_CHIPS,
  computeNextAlarmTimestamp,
  formatAlarmTimeParts,
  formatCountdownToAlarm,
  formatRepeatDaysSummary,
  normalizeRepeatDays,
} from '@/utils/alarmSchedule';
import { getAlarmSoundDisplayName } from '@/utils/alarmSounds';

interface AlarmEditorSheetProps {
  visible: boolean;
  alarm: Alarm | null;
  onClose: () => void;
  onSave: (values: SaveAlarmInput) => Promise<void>;
  onDelete?: (alarm: Alarm) => void;
}

const PUZZLE_OPTIONS: {
  id: AlarmPuzzleType;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: 'math', label: 'Math', icon: 'calculator-outline' },
  { id: 'memory', label: 'Pattern', icon: 'grid-outline' },
  { id: 'sequence', label: '1→9 Tap', icon: 'keypad-outline' },
  { id: 'random', label: 'Random', icon: 'shuffle-outline' },
];

const DIFFICULTY_OPTIONS: { id: AlarmPuzzleDifficulty; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

const CRITICAL_SNOOZE_OPTIONS: { id: AlarmCriticalSnooze; label: string }[] = [
  { id: 'none', label: 'No Snooze' },
  { id: 'once', label: 'Snooze 1×' },
  { id: 'always', label: 'Allow' },
];

const SNOOZE_MINUTE_OPTIONS = [5, 10, 15];

function makeTimeDate(hour: number, minute: number): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
}

function makeDefaultNewAlarmDate(): Date {
  const d = new Date(Date.now() + 5 * 60 * 1000);
  d.setSeconds(0, 0);
  return d;
}

function AlarmEditorBody({
  alarm,
  onClose,
  onSave,
  onDelete,
}: Omit<AlarmEditorSheetProps, 'visible'>) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const [timeDate, setTimeDate] = useState<Date>(() =>
    alarm ? makeTimeDate(alarm.hour, alarm.minute) : makeDefaultNewAlarmDate()
  );
  const [androidPickerOpen, setAndroidPickerOpen] = useState(false);
  const [label, setLabel] = useState(alarm?.label ?? '');
  const [repeatDays, setRepeatDays] = useState<number[]>(
    alarm?.repeatDays ?? []
  );
  const [isCritical, setIsCritical] = useState(alarm?.isCritical ?? false);
  const [puzzleType, setPuzzleType] = useState<AlarmPuzzleType>(
    alarm?.puzzleType ?? 'math'
  );
  const [puzzleDifficulty, setPuzzleDifficulty] =
    useState<AlarmPuzzleDifficulty>(alarm?.puzzleDifficulty ?? 'medium');
  const [criticalSnooze, setCriticalSnooze] = useState<AlarmCriticalSnooze>(
    alarm?.criticalSnooze ?? 'none'
  );
  const [soundId, setSoundId] = useState<AlarmSoundId>(
    alarm?.soundId ?? 'classic'
  );
  const [customSoundUri, setCustomSoundUri] = useState<string | null>(
    alarm?.customSoundUri ?? null
  );
  const [customSoundName, setCustomSoundName] = useState<string | null>(
    alarm?.customSoundName ?? null
  );
  const [vibrate, setVibrate] = useState(alarm?.vibrate ?? true);
  const [gradualVolume, setGradualVolume] = useState(
    alarm?.gradualVolume ?? true
  );
  const [snoozeMinutes, setSnoozeMinutes] = useState(alarm?.snoozeMinutes ?? 5);
  const [soundSheetOpen, setSoundSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const hour = timeDate.getHours();
  const minute = timeDate.getMinutes();
  const timeParts = formatAlarmTimeParts(hour, minute);
  const previewTriggerAt = computeNextAlarmTimestamp(hour, minute, repeatDays);
  const previewCountdown = formatCountdownToAlarm(previewTriggerAt);

  const hapticTap = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const handleTimeChange = (
    _event: DateTimePickerChangeEvent,
    selected: Date
  ) => {
    if (Platform.OS === 'android') {
      setAndroidPickerOpen(false);
    }
    setTimeDate(selected);
  };

  const toggleDay = (day: number) => {
    hapticTap();
    setRepeatDays((prev) => {
      if (prev.includes(day)) {
        return prev.filter((d) => d !== day);
      }
      return normalizeRepeatDays([...prev, day]);
    });
  };

  const applyRepeatPreset = (days: number[]) => {
    hapticTap();
    setRepeatDays(days);
  };

  const adjustTimeMinutes = (deltaMins: number) => {
    hapticTap();
    setTimeDate((prev) => new Date(prev.getTime() + deltaMins * 60 * 1000));
  };

  const handleSubmit = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        label,
        hour,
        minute,
        repeatDays,
        isEnabled: true,
        isCritical,
        puzzleType,
        puzzleDifficulty,
        criticalSnooze: isCritical ? criticalSnooze : 'always',
        soundId,
        customSoundUri,
        customSoundName,
        vibrate,
        gradualVolume,
        snoozeMinutes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const soundDisplay = getAlarmSoundDisplayName(soundId, customSoundName);
  const isOnce = repeatDays.length === 0;
  const isDaily = repeatDays.length === 7;
  const isWeekdays =
    repeatDays.length === 5 &&
    repeatDays.join(',') === '1,2,3,4,5';
  const isWeekends =
    repeatDays.length === 2 &&
    repeatDays.join(',') === '0,6';

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.backdrop}
    >
      <Pressable style={styles.dismissArea} onPress={onClose} />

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
          <View>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              {alarm ? 'Edit Alarm' : 'New Alarm'}
            </Text>
            <Text style={[styles.headerSub, { color: colors.accent }]}>
              Rings {previewCountdown} · {formatRepeatDaysSummary(repeatDays)}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {alarm && onDelete ? (
              <Pressable
                onPress={() => onDelete(alarm)}
                hitSlop={8}
                style={[
                  styles.iconCircle,
                  { backgroundColor: colors.dangerSoft },
                ]}
                accessibilityLabel="Delete alarm"
              >
                <Ionicons
                  name="trash-outline"
                  size={18}
                  color={colors.danger}
                />
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={[
                styles.iconCircle,
                { backgroundColor: colors.surfaceSecondary },
              ]}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {/* Time Picker Card */}
          <View
            style={[
              styles.timeCard,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          >
            {Platform.OS === 'ios' ? (
              <DateTimePicker
                value={timeDate}
                mode="time"
                display="spinner"
                themeVariant={isDark ? 'dark' : 'light'}
                accentColor={colors.accent}
                onValueChange={handleTimeChange}
                style={styles.iosTimePicker}
              />
            ) : (
              <View style={styles.androidTimeWrap}>
                <Pressable
                  onPress={() => setAndroidPickerOpen(true)}
                  style={styles.androidTimeBtn}
                >
                  <Text style={[styles.androidTimeText, { color: colors.text }]}>
                    {timeParts.time}
                  </Text>
                  <Text
                    style={[
                      styles.androidPeriodText,
                      { color: colors.accent },
                    ]}
                  >
                    {timeParts.period}
                  </Text>
                </Pressable>
                <View style={styles.quickAdjustRow}>
                  {[-30, -5, +5, +30].map((delta) => (
                    <Pressable
                      key={delta}
                      onPress={() => adjustTimeMinutes(delta)}
                      style={[
                        styles.adjustChip,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.adjustChipText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {delta > 0 ? `+${delta}m` : `${delta}m`}
                      </Text>
                    </Pressable>
                  ))}
                  {Platform.OS === 'android' ? (
                    <Pressable
                      onPress={() => setAndroidPickerOpen(true)}
                      style={[
                        styles.adjustChip,
                        {
                          backgroundColor: colors.accentSoft,
                          borderColor: colors.accent,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.adjustChipText,
                          { color: colors.accent },
                        ]}
                      >
                        Set Clock
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            )}
          </View>

          {Platform.OS === 'android' && androidPickerOpen ? (
            <DateTimePicker
              value={timeDate}
              mode="time"
              display="default"
              themeVariant={isDark ? 'dark' : 'light'}
              accentColor={colors.accent}
              onValueChange={handleTimeChange}
              onDismiss={() => setAndroidPickerOpen(false)}
            />
          ) : null}

          {/* Label */}
          <TextInput
            value={label}
            onChangeText={setLabel}
            placeholder="Alarm label (e.g. Morning workout)"
            placeholderTextColor={colors.textMuted}
            maxLength={60}
            style={[
              styles.labelInput,
              {
                color: colors.text,
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          />

          {/* Repeat Schedule */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
              REPEAT
            </Text>
            <View style={styles.presetsRow}>
              {[
                { label: 'Once', active: isOnce, days: [] },
                {
                  label: 'Every day',
                  active: isDaily,
                  days: [0, 1, 2, 3, 4, 5, 6],
                },
                {
                  label: 'Weekdays',
                  active: isWeekdays,
                  days: [1, 2, 3, 4, 5],
                },
                { label: 'Weekends', active: isWeekends, days: [0, 6] },
              ].map((preset) => (
                <Pressable
                  key={preset.label}
                  onPress={() => applyRepeatPreset(preset.days)}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: preset.active
                        ? colors.accentSoft
                        : colors.surfaceSecondary,
                      borderColor: preset.active
                        ? colors.accent
                        : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      {
                        color: preset.active
                          ? colors.accent
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.daysRow}>
              {WEEKDAY_CHIPS.map((d) => {
                const active = repeatDays.includes(d.day);
                return (
                  <Pressable
                    key={d.day}
                    onPress={() => toggleDay(d.day)}
                    accessibilityLabel={d.short}
                    style={[
                      styles.dayCircle,
                      {
                        backgroundColor: active
                          ? colors.accent
                          : colors.surfaceSecondary,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayLetter,
                        {
                          color: active
                            ? colors.accentText
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {d.letter}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Critical Alarm + Puzzle Lock */}
          <View
            style={[
              styles.cardBlock,
              {
                backgroundColor: isCritical
                  ? colors.dangerSoft
                  : colors.surfaceSecondary,
                borderColor: isCritical ? colors.danger : colors.border,
              },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={styles.switchInfo}>
                <View style={styles.criticalHeaderRow}>
                  <Ionicons
                    name="shield-checkmark"
                    size={17}
                    color={isCritical ? colors.danger : colors.textSecondary}
                  />
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    Critical Alarm
                  </Text>
                </View>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  Require solving a puzzle before the alarm can stop
                </Text>
              </View>
              <Switch
                value={isCritical}
                onValueChange={(val) => {
                  hapticTap();
                  setIsCritical(val);
                }}
                trackColor={{
                  false: colors.border,
                  true: colors.danger,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            {isCritical ? (
              <View style={styles.criticalConfig}>
                <Text
                  style={[styles.subLabel, { color: colors.textSecondary }]}
                >
                  PUZZLE CHALLENGE
                </Text>
                <View style={styles.optionsGrid}>
                  {PUZZLE_OPTIONS.map((opt) => {
                    const active = puzzleType === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => {
                          hapticTap();
                          setPuzzleType(opt.id);
                        }}
                        style={[
                          styles.optionPill,
                          {
                            backgroundColor: active
                              ? colors.surface
                              : 'transparent',
                            borderColor: active ? colors.danger : colors.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name={opt.icon}
                          size={14}
                          color={active ? colors.danger : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.optionPillText,
                            {
                              color: active
                                ? colors.danger
                                : colors.textSecondary,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.subLabel, { color: colors.textSecondary }]}
                >
                  DIFFICULTY
                </Text>
                <View style={styles.segmentedRow}>
                  {DIFFICULTY_OPTIONS.map((opt) => {
                    const active = puzzleDifficulty === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => {
                          hapticTap();
                          setPuzzleDifficulty(opt.id);
                        }}
                        style={[
                          styles.segmentBtn,
                          {
                            backgroundColor: active
                              ? colors.surface
                              : 'transparent',
                            borderColor: active ? colors.danger : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            {
                              color: active
                                ? colors.danger
                                : colors.textSecondary,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.subLabel, { color: colors.textSecondary }]}
                >
                  SNOOZE POLICY
                </Text>
                <View style={styles.segmentedRow}>
                  {CRITICAL_SNOOZE_OPTIONS.map((opt) => {
                    const active = criticalSnooze === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => {
                          hapticTap();
                          setCriticalSnooze(opt.id);
                        }}
                        style={[
                          styles.segmentBtn,
                          {
                            backgroundColor: active
                              ? colors.surface
                              : 'transparent',
                            borderColor: active ? colors.danger : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            {
                              color: active
                                ? colors.danger
                                : colors.textSecondary,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>

          {/* Sound & Alert Settings */}
          <View
            style={[
              styles.cardBlock,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          >
            <Pressable
              onPress={() => setSoundSheetOpen(true)}
              style={styles.soundSelectRow}
            >
              <View style={styles.soundSelectLeft}>
                <Ionicons
                  name="musical-notes-outline"
                  size={18}
                  color={colors.accent}
                />
                <View>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    Alarm Sound
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowSub, { color: colors.accent }]}
                  >
                    {soundDisplay}
                  </Text>
                </View>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>

            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />

            <View style={styles.switchRow}>
              <View style={styles.switchInfo}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  Vibration
                </Text>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  Pulse haptic vibration while ringing
                </Text>
              </View>
              <Switch
                value={vibrate}
                onValueChange={(val) => {
                  hapticTap();
                  setVibrate(val);
                }}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />

            <View style={styles.switchRow}>
              <View style={styles.switchInfo}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  Gradual Volume
                </Text>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  Fade in gently over 7 seconds
                </Text>
              </View>
              <Switch
                value={gradualVolume}
                onValueChange={(val) => {
                  hapticTap();
                  setGradualVolume(val);
                }}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor="#FFFFFF"
              />
            </View>

            {!isCritical || criticalSnooze !== 'none' ? (
              <>
                <View
                  style={[styles.divider, { backgroundColor: colors.border }]}
                />
                <View style={styles.snoozeRow}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    Snooze Duration
                  </Text>
                  <View style={styles.snoozePills}>
                    {SNOOZE_MINUTE_OPTIONS.map((mins) => {
                      const active = snoozeMinutes === mins;
                      return (
                        <Pressable
                          key={mins}
                          onPress={() => {
                            hapticTap();
                            setSnoozeMinutes(mins);
                          }}
                          style={[
                            styles.snoozeChip,
                            {
                              backgroundColor: active
                                ? colors.accent
                                : colors.surface,
                              borderColor: active
                                ? colors.accent
                                : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.snoozeChipText,
                              {
                                color: active
                                  ? colors.accentText
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {mins}m
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}
          </View>
        </ScrollView>

        <Pressable
          onPress={handleSubmit}
          disabled={saving}
          style={({ pressed }) => [
            styles.saveBtn,
            {
              backgroundColor: colors.accent,
              opacity: saving ? 0.6 : pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="alarm" size={20} color={colors.accentText} />
          <Text style={[styles.saveBtnText, { color: colors.accentText }]}>
            {saving ? 'Saving...' : alarm ? 'Save Alarm' : 'Create Alarm'}
          </Text>
        </Pressable>
      </View>

      <SoundPickerSheet
        visible={soundSheetOpen}
        selectedSoundId={soundId}
        customSoundUri={customSoundUri}
        customSoundName={customSoundName}
        onSelect={(sel) => {
          setSoundId(sel.soundId);
          setCustomSoundUri(sel.customSoundUri);
          setCustomSoundName(sel.customSoundName);
        }}
        onClose={() => setSoundSheetOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

export function AlarmEditorSheet(props: AlarmEditorSheetProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="slide"
      onRequestClose={props.onClose}
    >
      {props.visible ? (
        <AlarmEditorBody
          key={props.alarm ? `edit-${props.alarm.id}` : 'new-alarm'}
          alarm={props.alarm}
          onClose={props.onClose}
          onSave={props.onSave}
          onDelete={props.onDelete}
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
    maxHeight: '90%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 8,
  },
  timeCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  iosTimePicker: {
    width: '100%',
    height: 150,
  },
  androidTimeWrap: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  androidTimeBtn: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  androidTimeText: {
    fontSize: 44,
    fontWeight: '800',
    letterSpacing: -1,
  },
  androidPeriodText: {
    fontSize: 18,
    fontWeight: '800',
  },
  quickAdjustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 7,
  },
  adjustChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  adjustChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  labelInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
  },
  sectionBlock: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dayCircle: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayLetter: {
    fontSize: 14,
    fontWeight: '800',
  },
  cardBlock: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  criticalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  criticalConfig: {
    gap: 8,
    paddingTop: 4,
  },
  subLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 4,
  },
  optionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  optionPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  soundSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  soundSelectLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  divider: {
    height: 1,
    opacity: 0.7,
  },
  snoozeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  snoozePills: {
    flexDirection: 'row',
    gap: 6,
  },
  snoozeChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  snoozeChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
  },
  saveBtnText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
