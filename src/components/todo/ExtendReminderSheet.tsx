import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DateTimePicker,
  type DateTimePickerChangeEvent,
} from '@expo/ui/community/datetime-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import type { Todo } from '@/types/todo';

const EXTEND_PRESETS: { label: string; minutes: number }[] = [
  { label: '+2 min', minutes: 2 },
  { label: '+5 min', minutes: 5 },
  { label: '+10 min', minutes: 10 },
  { label: '+30 min', minutes: 30 },
  { label: '+1 hour', minutes: 60 },
  { label: 'Tomorrow', minutes: 24 * 60 },
];

interface ExtendReminderSheetProps {
  visible: boolean;
  todo: Todo | null;
  onClose: () => void;
  onSelectTime: (nextReminderAt: number) => void;
}

function ExtendReminderSheetBody({
  todo,
  onClose,
  onSelectTime,
}: Omit<ExtendReminderSheetProps, 'visible'>) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [minDate] = useState<Date>(() => new Date());
  const [customDate, setCustomDate] = useState<Date>(
    () => new Date(Date.now() + 15 * 60 * 1000)
  );
  const [androidPickerMode, setAndroidPickerMode] = useState<
    'date' | 'time' | null
  >(null);
  const [showIosPicker, setShowIosPicker] = useState(false);

  const handleDateChange = (
    _event: DateTimePickerChangeEvent,
    selectedDate: Date
  ) => {
    if (Platform.OS === 'android') {
      const currentMode = androidPickerMode;
      setAndroidPickerMode(null);
      if (currentMode === 'date') {
        const merged = new Date(customDate);
        merged.setFullYear(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate()
        );
        setCustomDate(merged);
        setAndroidPickerMode('time');
        return;
      }
      if (currentMode === 'time') {
        const merged = new Date(customDate);
        merged.setHours(selectedDate.getHours(), selectedDate.getMinutes(), 0, 0);
        setCustomDate(merged);
        return;
      }
    }
    setCustomDate(selectedDate);
  };

  const formattedCustom = customDate.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <View style={styles.backdrop}>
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
          <View style={styles.headerTextCol}>
            <Text style={[styles.title, { color: colors.text }]}>
              Extend Reminder
            </Text>
            {todo ? (
              <Text
                numberOfLines={1}
                style={[styles.subtitle, { color: colors.textSecondary }]}
              >
                {todo.title}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={[
              styles.closeBtn,
              { backgroundColor: colors.surfaceSecondary },
            ]}
          >
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          QUICK EXTEND
        </Text>
        <View style={styles.presetGrid}>
          {EXTEND_PRESETS.map((preset) => (
            <Pressable
              key={preset.label}
              onPress={() =>
                onSelectTime(Date.now() + preset.minutes * 60 * 1000)
              }
              style={({ pressed }) => [
                styles.presetChip,
                {
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons name="time-outline" size={15} color={colors.accent} />
              <Text style={[styles.presetText, { color: colors.accent }]}>
                {preset.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          CUSTOM DATE & TIME
        </Text>
        <View
          style={[
            styles.customRow,
            {
              backgroundColor: colors.surfaceSecondary,
              borderColor: colors.border,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              if (Platform.OS === 'android') {
                setAndroidPickerMode('date');
              } else {
                setShowIosPicker((prev) => !prev);
              }
            }}
            style={styles.customDateBtn}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.accent} />
            <Text style={[styles.customDateText, { color: colors.text }]}>
              {formattedCustom}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const target = Math.max(
                Date.now() + 15 * 1000,
                customDate.getTime()
              );
              onSelectTime(target);
            }}
            style={({ pressed }) => [
              styles.applyBtn,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={[styles.applyBtnText, { color: colors.accentText }]}>
              Set Time
            </Text>
          </Pressable>
        </View>

        {Platform.OS === 'ios' && showIosPicker ? (
          <View style={styles.iosPickerWrap}>
            <DateTimePicker
              value={customDate}
              mode="datetime"
              display="compact"
              minimumDate={minDate}
              themeVariant={isDark ? 'dark' : 'light'}
              accentColor={colors.accent}
              onValueChange={handleDateChange}
            />
          </View>
        ) : null}

        {Platform.OS === 'web' && showIosPicker ? (
          <View style={styles.iosPickerWrap}>
            <DateTimePicker
              value={customDate}
              mode="datetime"
              onValueChange={handleDateChange}
            />
          </View>
        ) : null}

        {Platform.OS === 'android' && androidPickerMode ? (
          <DateTimePicker
            value={customDate}
            mode={androidPickerMode}
            minimumDate={androidPickerMode === 'date' ? minDate : undefined}
            themeVariant={isDark ? 'dark' : 'light'}
            accentColor={colors.accent}
            onValueChange={handleDateChange}
            onDismiss={() => setAndroidPickerMode(null)}
          />
        ) : null}
      </View>
    </View>
  );
}

export function ExtendReminderSheet({
  visible,
  todo,
  onClose,
  onSelectTime,
}: ExtendReminderSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      {visible ? (
        <ExtendReminderSheetBody
          key={todo?.id ?? 'extend'}
          todo={todo}
          onClose={onClose}
          onSelectTime={onSelectTime}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13.5,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: 2,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    padding: 8,
    paddingLeft: 12,
    gap: 10,
  },
  customDateBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  customDateText: {
    fontSize: 14,
    fontWeight: '600',
  },
  applyBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  applyBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  iosPickerWrap: {
    alignItems: 'flex-start',
    paddingTop: 4,
  },
});
