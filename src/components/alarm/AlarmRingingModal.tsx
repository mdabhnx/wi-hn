import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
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
import { Ionicons } from '@expo/vector-icons';
import { AlarmPuzzleChallenge } from '@/components/alarm/AlarmPuzzleChallenge';
import { useTheme } from '@/context/ThemeContext';
import type { Alarm } from '@/types/alarm';
import { formatRepeatDaysSummary } from '@/utils/alarmSchedule';
import { getAlarmSoundDisplayName } from '@/utils/alarmSounds';

interface AlarmRingingModalProps {
  alarm: Alarm | null;
  isLocked: boolean;
  onDismiss: () => void;
  onSnooze: () => void;
}

function formatLiveClock(): string {
  return new Date().toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function AlarmRingingBody({
  alarm,
  isLocked,
  onDismiss,
  onSnooze,
}: {
  alarm: Alarm;
  isLocked: boolean;
  onDismiss: () => void;
  onSnooze: () => void;
}) {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const pulseScale = useSharedValue(1);
  const ringDeg = useSharedValue(0);
  const [clockText, setClockText] = useState(formatLiveClock);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatLiveClock());
    }, 4000);

    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.12, {
          duration: 620,
          easing: Easing.inOut(Easing.ease),
        }),
        withTiming(1, {
          duration: 620,
          easing: Easing.inOut(Easing.ease),
        })
      ),
      -1,
      false
    );

    ringDeg.value = withRepeat(
      withSequence(
        withTiming(15, { duration: 85 }),
        withTiming(-15, { duration: 85 }),
        withTiming(15, { duration: 85 }),
        withTiming(0, { duration: 85 }),
        withDelay(500, withTiming(0, { duration: 10 }))
      ),
      -1,
      false
    );

    return () => clearInterval(timer);
  }, [pulseScale, ringDeg]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${ringDeg.value}deg` }],
  }));

  const canSnooze =
    !alarm.isCritical ||
    alarm.criticalSnooze === 'always' ||
    (alarm.criticalSnooze === 'once' && alarm.snoozeCount === 0);

  const repeatLabel = formatRepeatDaysSummary(alarm.repeatDays);
  const soundName = getAlarmSoundDisplayName(alarm.soundId, alarm.customSoundName);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#090E0D' : '#0E1917',
          paddingTop: Math.max(insets.top, 20) + 10,
          paddingBottom: Math.max(insets.bottom, 20) + 8,
        },
      ]}
    >
      {/* Top Status Bar */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.statusPill,
            alarm.isCritical ? styles.criticalPill : styles.normalPill,
          ]}
        >
          <View
            style={[
              styles.liveDot,
              { backgroundColor: alarm.isCritical ? '#EF4444' : '#14B8A6' },
            ]}
          />
          <Text
            style={[
              styles.statusPillText,
              { color: alarm.isCritical ? '#FECACA' : '#99F6E4' },
            ]}
          >
            {alarm.isCritical ? 'CRITICAL ALARM' : 'ALARM'}
          </Text>
        </View>

        <View style={styles.topRightPills}>
          {isLocked ? (
            <View style={styles.metaPill}>
              <Ionicons name="lock-closed" size={12} color="#CBE5DF" />
              <Text style={styles.metaPillText}>Vault Locked</Text>
            </View>
          ) : null}
          <View style={styles.metaPill}>
            <Ionicons name="musical-notes" size={12} color="#CBE5DF" />
            <Text numberOfLines={1} style={styles.metaPillText}>
              {soundName}
            </Text>
          </View>
        </View>
      </View>

      {alarm.isCritical ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.criticalScroll}
          bounces={false}
        >
          <View style={styles.criticalHero}>
            <View style={styles.criticalClockRow}>
              <Animated.View style={[styles.smallRing, shakeStyle]}>
                <Ionicons name="shield-checkmark" size={26} color="#FFFFFF" />
              </Animated.View>
              <Text style={styles.criticalClockText}>{clockText}</Text>
            </View>

            <Text style={styles.alarmTitle}>
              {alarm.label.trim() || 'Critical Alarm'}
            </Text>
            <Text style={styles.alarmSub}>
              {repeatLabel} · Solve the puzzle to silence this alarm
            </Text>
          </View>

          <AlarmPuzzleChallenge
            puzzleType={alarm.puzzleType}
            difficulty={alarm.puzzleDifficulty}
            onSolved={onDismiss}
          />
        </ScrollView>
      ) : (
        <View style={styles.normalHero}>
          <Text style={styles.clockText}>{clockText}</Text>

          <Animated.View style={[styles.outerRing, pulseStyle]}>
            <View style={styles.innerRing}>
              <Animated.View style={shakeStyle}>
                <Ionicons name="alarm" size={56} color="#FFFFFF" />
              </Animated.View>
            </View>
          </Animated.View>

          <View style={styles.infoCard}>
            <View style={styles.badgesRow}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{repeatLabel.toUpperCase()}</Text>
              </View>
              {alarm.snoozeCount > 0 ? (
                <View style={[styles.badge, styles.snoozedBadge]}>
                  <Text style={[styles.badgeText, { color: '#FDE68A' }]}>
                    SNOOZED ×{alarm.snoozeCount}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.alarmTitle}>
              {alarm.label.trim() || 'Alarm'}
            </Text>
          </View>
        </View>
      )}

      {/* Bottom Action Controls */}
      <View style={styles.controlsWrap}>
        {canSnooze ? (
          <Pressable
            onPress={onSnooze}
            style={({ pressed }) => [
              styles.snoozeButton,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <Ionicons name="time-outline" size={20} color="#FFFFFF" />
            <Text style={styles.snoozeButtonText}>
              Snooze {alarm.snoozeMinutes}m
            </Text>
          </Pressable>
        ) : (
          <View style={styles.noSnoozeNote}>
            <Ionicons name="lock-closed-outline" size={14} color="#FCA5A5" />
            <Text style={styles.noSnoozeText}>
              Snooze disabled — complete the puzzle to stop
            </Text>
          </View>
        )}

        {!alarm.isCritical ? (
          <Pressable
            onPress={onDismiss}
            style={({ pressed }) => [
              styles.dismissButton,
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="stop-circle" size={22} color="#042622" />
            <Text style={styles.dismissButtonText}>Stop Alarm</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function AlarmRingingModal({
  alarm,
  isLocked,
  onDismiss,
  onSnooze,
}: AlarmRingingModalProps) {
  return (
    <Modal
      visible={Boolean(alarm)}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => {
        // Intentionally blocked: user must explicitly dismiss or solve the puzzle.
      }}
    >
      {alarm ? (
        <AlarmRingingBody
          key={`${alarm.id}-${alarm.snoozeCount}`}
          alarm={alarm}
          isLocked={isLocked}
          onDismiss={onDismiss}
          onSnooze={onSnooze}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topRightPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  criticalPill: {
    backgroundColor: 'rgba(220, 38, 38, 0.24)',
    borderColor: 'rgba(248, 113, 113, 0.5)',
  },
  normalPill: {
    backgroundColor: 'rgba(20, 184, 166, 0.22)',
    borderColor: 'rgba(94, 234, 212, 0.45)',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    maxWidth: 140,
  },
  metaPillText: {
    color: '#CBE5DF',
    fontSize: 11,
    fontWeight: '600',
  },
  criticalScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 6,
  },
  criticalHero: {
    alignItems: 'center',
    gap: 6,
  },
  criticalClockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  smallRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  criticalClockText: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  normalHero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  clockText: {
    color: '#FFFFFF',
    fontSize: 52,
    fontWeight: '800',
    letterSpacing: -1,
  },
  outerRing: {
    width: 144,
    height: 144,
    borderRadius: 72,
    backgroundColor: 'rgba(20, 184, 166, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.4)',
  },
  innerRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCard: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 22,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  snoozedBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
  },
  badgeText: {
    color: '#99F6E4',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  alarmTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  alarmSub: {
    color: '#B9D3CC',
    fontSize: 13,
    textAlign: 'center',
  },
  controlsWrap: {
    gap: 10,
  },
  snoozeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingVertical: 15,
    borderRadius: 18,
  },
  snoozeButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  dismissButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#14B8A6',
    paddingVertical: 17,
    borderRadius: 18,
  },
  dismissButtonText: {
    color: '#042622',
    fontSize: 16.5,
    fontWeight: '800',
  },
  noSnoozeNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  noSnoozeText: {
    color: '#FCA5A5',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
