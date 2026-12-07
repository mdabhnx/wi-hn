import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import type { Todo } from '@/types/todo';

interface InAppReminderBannerProps {
  todo: Todo | null;
  remainingSeconds: number;
  onAcknowledge: () => void;
  onMarkDone: () => void;
  onExtend: () => void;
}

function formatCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.ceil(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function InAppReminderBanner({
  todo,
  remainingSeconds,
  onAcknowledge,
  onMarkDone,
  onExtend,
}: InAppReminderBannerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(-180);
  const isVisible = todo !== null;

  useEffect(() => {
    translateY.value = withSpring(isVisible ? 0 : -180, {
      damping: 16,
      stiffness: 180,
    });
  }, [isVisible, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!todo) return null;

  const totalSec = Math.max(1, todo.escalationDelaySec);
  const progress = Math.max(0, Math.min(1, remainingSeconds / totalSec));
  const isUrgent = remainingSeconds <= 15;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: Math.max(insets.top, 12) + 6 },
        animatedStyle,
      ]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: isUrgent ? colors.danger : colors.accent,
            shadowColor: colors.shadowColor,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View
            style={[
              styles.iconBadge,
              {
                backgroundColor: isUrgent
                  ? colors.dangerSoft
                  : colors.accentSoft,
              },
            ]}
          >
            <Ionicons
              name={isUrgent ? 'alarm' : 'notifications'}
              size={18}
              color={isUrgent ? colors.danger : colors.accent}
            />
          </View>

          <View style={styles.textCol}>
            <View style={styles.topLabelRow}>
              <Text
                style={[
                  styles.kicker,
                  { color: isUrgent ? colors.danger : colors.accent },
                ]}
              >
                TODO REMINDER
              </Text>
              <Text
                style={[
                  styles.countdownText,
                  { color: isUrgent ? colors.danger : colors.textSecondary },
                ]}
              >
                Alarm in {formatCountdown(remainingSeconds)}
              </Text>
            </View>
            <Text
              numberOfLines={2}
              style={[styles.title, { color: colors.text }]}
            >
              {todo.title}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.progressTrack,
            { backgroundColor: colors.surfaceSecondary },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.round(progress * 100)}%`,
                backgroundColor: isUrgent ? colors.danger : colors.accent,
              },
            ]}
          />
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            onPress={onAcknowledge}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.surfaceSecondary,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Ionicons name="checkmark" size={15} color={colors.text} />
            <Text style={[styles.actionText, { color: colors.text }]}>
              Acknowledge
            </Text>
          </Pressable>

          <Pressable
            onPress={onExtend}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.accentSoft,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Ionicons name="time-outline" size={15} color={colors.accent} />
            <Text style={[styles.actionText, { color: colors.accent }]}>
              Extend
            </Text>
          </Pressable>

          <Pressable
            onPress={onMarkDone}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons
              name="checkmark-done"
              size={15}
              color={colors.accentText}
            />
            <Text style={[styles.actionText, { color: colors.accentText }]}>
              Done
            </Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 900,
    elevation: 20,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: Platform.OS === 'ios' ? 0.22 : 0.3,
    shadowRadius: 18,
    elevation: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  topLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  countdownText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  progressTrack: {
    height: 4,
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  actionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
