import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DateTimePicker,
  type DateTimePickerChangeEvent,
} from '@expo/ui/community/datetime-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import type { Todo } from '@/types/todo';

const QUICK_EXTEND_OPTIONS: { label: string; minutes: number }[] = [
  { label: '+2m', minutes: 2 },
  { label: '+5m', minutes: 5 },
  { label: '+10m', minutes: 10 },
  { label: '+30m', minutes: 30 },
  { label: '+1h', minutes: 60 },
];

interface AlarmTakeoverModalProps {
  todo: Todo | null;
  isLocked: boolean;
  onAcknowledge: () => void;
  onMarkDone: () => void;
  onExtend: (nextReminderAt: number) => void;
}

function formatCurrentClock(): string {
  return new Date().toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function AlarmTakeoverBody({
  todo,
  isLocked,
  onAcknowledge,
  onMarkDone,
  onExtend,
}: {
  todo: Todo;
  isLocked: boolean;
  onAcknowledge: () => void;
  onMarkDone: () => void;
  onExtend: (nextReminderAt: number) => void;
}) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const pulseScale = useSharedValue(1);
  const ringDeg = useSharedValue(0);

  const [nowText, setNowText] = useState(formatCurrentClock);
  const [minDate] = useState<Date>(() => new Date());
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [customDate, setCustomDate] = useState<Date>(
    () => new Date(Date.now() + 15 * 60 * 1000)
  );
  const [androidMode, setAndroidMode] = useState<'date' | 'time' | null>(null);

  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowText(formatCurrentClock());
    }, 5000);

    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.14, {
          duration: 650,
          easing: Easing.inOut(Easing.ease),
        }),
        withTiming(1, {
          duration: 650,
          easing: Easing.inOut(Easing.ease),
        })
      ),
      -1,
      false
    );

    ringDeg.value = withRepeat(
      withSequence(
        withTiming(14, { duration: 90 }),
        withTiming(-14, { duration: 90 }),
        withTiming(14, { duration: 90 }),
        withTiming(0, { duration: 90 }),
        withDelay(520, withTiming(0, { duration: 10 }))
      ),
      -1,
      false
    );

    return () => {
      clearInterval(clockTimer);
    };
  }, [pulseScale, ringDeg]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${ringDeg.value}deg` }],
  }));

  const handleDateChange = (
    _event: DateTimePickerChangeEvent,
    selected: Date
  ) => {
    if (Platform.OS === 'android') {
      const current = androidMode;
      setAndroidMode(null);
      if (current === 'date') {
        const merged = new Date(customDate);
        merged.setFullYear(
          selected.getFullYear(),
          selected.getMonth(),
          selected.getDate()
        );
        setCustomDate(merged);
        setAndroidMode('time');
        return;
      }
      if (current === 'time') {
        const merged = new Date(customDate);
        merged.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
        setCustomDate(merged);
        onExtend(Math.max(Date.now() + 15000, merged.getTime()));
        return;
      }
    }
    setCustomDate(selected);
  };

  const priorityColor =
    todo.priority === 'high'
      ? colors.danger
      : todo.priority === 'medium'
        ? colors.accent
        : colors.textSecondary;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#0B0F0E' : '#121E1C',
          paddingTop: Math.max(insets.top, 24) + 12,
          paddingBottom: Math.max(insets.bottom, 24) + 8,
        },
      ]}
    >
      {/* Top Meta Bar */}
      <View style={styles.topRow}>
        <View style={styles.alarmPill}>
          <View style={styles.liveDot} />
          <Text style={styles.alarmPillText}>TODO ALARM</Text>
        </View>
        {isLocked ? (
          <View style={styles.lockPill}>
            <Ionicons name="lock-closed" size={12} color="#CBE5DF" />
            <Text style={styles.lockPillText}>Vault Locked</Text>
          </View>
        ) : null}
      </View>

      {/* Center Pulsing Alarm Hero */}
      <View style={styles.centerHero}>
        <Text style={styles.clockText}>{nowText}</Text>

        <Animated.View style={[styles.outerRing, pulseStyle]}>
          <View style={styles.innerRing}>
            <Animated.View style={shakeStyle}>
              <Ionicons name="alarm" size={54} color="#FFFFFF" />
            </Animated.View>
          </View>
        </Animated.View>

        <View style={styles.todoCard}>
          <View style={styles.badgesRow}>
            <View
              style={[
                styles.badge,
                { backgroundColor: 'rgba(255,255,255,0.12)' },
              ]}
            >
              <Text style={[styles.badgeText, { color: priorityColor }]}>
                {todo.priority.toUpperCase()} PRIORITY
              </Text>
            </View>
            {todo.snoozeCount > 0 ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: 'rgba(248, 113, 113, 0.22)' },
                ]}
              >
                <Text style={[styles.badgeText, { color: '#FCA5A5' }]}>
                  EXTENDED ×{todo.snoozeCount}
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.todoTitle}>{todo.title}</Text>

          {!isLocked && todo.description.trim().length > 0 ? (
            <Text numberOfLines={3} style={styles.todoDesc}>
              {todo.description}
            </Text>
          ) : null}

          <Text style={styles.escalationNote}>
            Unacknowledged reminder escalated to alarm
          </Text>
        </View>
      </View>

      {/* Bottom Action Controls */}
      <View style={styles.controlsWrap}>
        <Text style={styles.extendLabel}>EXTEND TIME</Text>
        <View style={styles.extendRow}>
          {QUICK_EXTEND_OPTIONS.map((opt) => (
            <Pressable
              key={opt.label}
              onPress={() => onExtend(Date.now() + opt.minutes * 60 * 1000)}
              style={({ pressed }) => [
                styles.extendChip,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text style={styles.extendChipText}>{opt.label}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => {
              if (Platform.OS === 'android') {
                setAndroidMode('date');
              } else {
                setShowCustomPicker((prev) => !prev);
              }
            }}
            style={({ pressed }) => [
              styles.extendChip,
              styles.customChip,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <Ionicons name="calendar-outline" size={14} color="#5EEAD4" />
            <Text style={[styles.extendChipText, { color: '#5EEAD4' }]}>
              Custom
            </Text>
          </Pressable>
        </View>

        {showCustomPicker && Platform.OS !== 'android' ? (
          <View style={styles.customPickerPanel}>
            <DateTimePicker
              value={customDate}
              mode="datetime"
              display="compact"
              minimumDate={minDate}
              themeVariant="dark"
              accentColor="#14B8A6"
              onValueChange={handleDateChange}
            />
            <Pressable
              onPress={() =>
                onExtend(Math.max(Date.now() + 15000, customDate.getTime()))
              }
              style={styles.customApplyBtn}
            >
              <Text style={styles.customApplyText}>Extend to Selected</Text>
            </Pressable>
          </View>
        ) : null}

        {Platform.OS === 'android' && androidMode ? (
          <DateTimePicker
            value={customDate}
            mode={androidMode}
            minimumDate={androidMode === 'date' ? minDate : undefined}
            themeVariant="dark"
            accentColor="#14B8A6"
            onValueChange={handleDateChange}
            onDismiss={() => setAndroidMode(null)}
          />
        ) : null}

        <View style={styles.primaryButtons}>
          <Pressable
            onPress={onAcknowledge}
            style={({ pressed }) => [
              styles.ackButton,
              { opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={22}
              color="#FFFFFF"
            />
            <Text style={styles.ackButtonText}>Acknowledge</Text>
          </Pressable>

          <Pressable
            onPress={onMarkDone}
            style={({ pressed }) => [
              styles.doneButton,
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="checkmark-done" size={22} color="#042622" />
            <Text style={styles.doneButtonText}>Acknowledge & Done</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function AlarmTakeoverModal({
  todo,
  isLocked,
  onAcknowledge,
  onMarkDone,
  onExtend,
}: AlarmTakeoverModalProps) {
  return (
    <Modal
      visible={Boolean(todo)}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => {
        // Intentionally blocked: user must explicitly Acknowledge, Mark Done, or Extend.
      }}
    >
      {todo ? (
        <AlarmTakeoverBody
          key={todo.id}
          todo={todo}
          isLocked={isLocked}
          onAcknowledge={onAcknowledge}
          onMarkDone={onMarkDone}
          onExtend={onExtend}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 22,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  alarmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(220, 38, 38, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  alarmPillText: {
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
  },
  lockPillText: {
    color: '#CBE5DF',
    fontSize: 11.5,
    fontWeight: '600',
  },
  centerHero: {
    alignItems: 'center',
    gap: 22,
  },
  clockText: {
    color: '#94B8AE',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  outerRing: {
    width: 142,
    height: 142,
    borderRadius: 71,
    backgroundColor: 'rgba(220, 38, 38, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  innerRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 12,
  },
  todoCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  todoTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 30,
  },
  todoDesc: {
    color: '#B9D3CC',
    fontSize: 14.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  escalationNote: {
    color: '#7E9992',
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 2,
  },
  controlsWrap: {
    gap: 12,
  },
  extendLabel: {
    color: '#94B8AE',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
  },
  extendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  extendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  customChip: {
    borderColor: 'rgba(94, 234, 212, 0.45)',
    backgroundColor: 'rgba(20, 184, 166, 0.15)',
  },
  extendChipText: {
    color: '#ECF7F4',
    fontSize: 13.5,
    fontWeight: '700',
  },
  customPickerPanel: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  customApplyBtn: {
    backgroundColor: '#14B8A6',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  customApplyText: {
    color: '#042622',
    fontSize: 13,
    fontWeight: '800',
  },
  primaryButtons: {
    gap: 10,
    marginTop: 4,
  },
  ackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingVertical: 16,
    borderRadius: 18,
  },
  ackButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  doneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#14B8A6',
    paddingVertical: 17,
    borderRadius: 18,
  },
  doneButtonText: {
    color: '#042622',
    fontSize: 16.5,
    fontWeight: '800',
  },
});
