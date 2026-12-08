import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { AlarmEditorSheet } from '@/components/alarm/AlarmEditorSheet';
import { useAlarms } from '@/context/AlarmContext';
import { useTheme } from '@/context/ThemeContext';
import {
  createAlarm,
  deleteAlarm,
  getAlarms,
  toggleAlarmEnabled,
  updateAlarm,
  type SaveAlarmInput,
} from '@/db/alarmsRepo';
import type { Alarm } from '@/types/alarm';
import {
  formatAlarmTimeParts,
  formatCountdownToAlarm,
  formatRepeatDaysSummary,
} from '@/utils/alarmSchedule';
import { getAlarmSoundDisplayName } from '@/utils/alarmSounds';
import { subscribeOpenNewAlarm } from '@/utils/dockActions';
import {
  canScheduleExactAlarmsAsync,
  cancelAlarmNotifications,
  requestExactAlarmsAsync,
} from '@/utils/notifications';

const PUZZLE_LABELS: Record<Alarm['puzzleType'], string> = {
  math: 'Math',
  memory: 'Pattern',
  sequence: '1→9 Tap',
  random: 'Random',
};

export default function AlarmsScreen() {
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const {
    alarmsVersion,
    refreshAlarms,
    syncAlarmNotifications,
    triggerAlarmNow,
  } = useAlarms();

  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [exactAlarmAllowed, setExactAlarmAllowed] = useState(true);

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingAlarm, setEditingAlarm] = useState<Alarm | null>(null);
  const [alarmToDelete, setAlarmToDelete] = useState<Alarm | null>(null);

  const loadAlarms = useCallback(async () => {
    try {
      const items = await getAlarms(db);
      setAlarms(items);
    } finally {
      setIsLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadAlarms();
      canScheduleExactAlarmsAsync()
        .then(setExactAlarmAllowed)
        .catch(() => {});
    }, [loadAlarms])
  );

  useEffect(() => {
    loadAlarms();
  }, [alarmsVersion, loadAlarms]);

  useEffect(() => {
    return subscribeOpenNewAlarm(() => {
      setEditingAlarm(null);
      setEditorVisible(true);
    });
  }, []);

  // Update countdown labels every 20 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 20000);
    return () => clearInterval(timer);
  }, []);

  const nextAlarm = useMemo(() => {
    const candidates = alarms
      .filter((a) => a.isEnabled)
      .map((a) => ({
        alarm: a,
        targetAt:
          a.alarmState === 'snoozed' && a.snoozeUntil !== null
            ? a.snoozeUntil
            : a.nextTriggerAt,
      }))
      .filter(
        (x): x is { alarm: Alarm; targetAt: number } =>
          x.targetAt !== null && x.targetAt > nowMs
      )
      .sort((a, b) => a.targetAt - b.targetAt);

    return candidates[0] ?? null;
  }, [alarms, nowMs]);

  const handleOpenNew = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setEditingAlarm(null);
    setEditorVisible(true);
  };

  const handleSaveAlarm = async (values: SaveAlarmInput) => {
    if (editingAlarm) {
      await cancelAlarmNotifications(editingAlarm.notificationIds, editingAlarm.id);
      const updated = await updateAlarm(db, editingAlarm.id, values);
      if (updated) {
        await syncAlarmNotifications(updated);
      }
    } else {
      const created = await createAlarm(db, values);
      await syncAlarmNotifications(created);
    }
    await refreshAlarms();
    await loadAlarms();
  };

  const handleToggleAlarm = async (alarm: Alarm, enabled: boolean) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    await cancelAlarmNotifications(alarm.notificationIds, alarm.id);
    const updated = await toggleAlarmEnabled(db, alarm.id, enabled);
    if (updated && updated.isEnabled) {
      await syncAlarmNotifications(updated);
    }
    await refreshAlarms();
    await loadAlarms();
  };

  const handleConfirmDelete = async () => {
    if (!alarmToDelete) return;
    const target = alarmToDelete;
    setAlarmToDelete(null);
    setEditorVisible(false);
    await cancelAlarmNotifications(target.notificationIds, target.id);
    await deleteAlarm(db, target.id);
    await refreshAlarms();
    await loadAlarms();
  };

  const handleEnableExactAlarms = async () => {
    const granted = await requestExactAlarmsAsync();
    setExactAlarmAllowed(granted);
  };

  const renderAlarmCard = ({ item }: { item: Alarm }) => {
    const parts = formatAlarmTimeParts(item.hour, item.minute);
    const targetAt =
      item.alarmState === 'snoozed' && item.snoozeUntil !== null
        ? item.snoozeUntil
        : item.nextTriggerAt;
    const countdown = item.isEnabled
      ? formatCountdownToAlarm(targetAt, nowMs)
      : 'Off';
    const repeatSummary = formatRepeatDaysSummary(item.repeatDays);
    const soundName = getAlarmSoundDisplayName(item.soundId, item.customSoundName);

    return (
      <Pressable
        onPress={() => {
          setEditingAlarm(item);
          setEditorVisible(true);
        }}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: item.isCritical && item.isEnabled
              ? colors.danger
              : item.isEnabled
                ? colors.accent
                : colors.border,
            shadowColor: colors.shadowColor,
            opacity: pressed ? 0.92 : item.isEnabled ? 1 : 0.72,
          },
        ]}
      >
        <View style={styles.cardTop}>
          <View style={styles.timeCol}>
            <View style={styles.timeRow}>
              <Text
                style={[
                  styles.timeText,
                  { color: item.isEnabled ? colors.text : colors.textMuted },
                ]}
              >
                {parts.time}
              </Text>
              <Text
                style={[
                  styles.periodText,
                  { color: item.isEnabled ? colors.accent : colors.textMuted },
                ]}
              >
                {parts.period}
              </Text>
              {item.alarmState === 'snoozed' && item.isEnabled ? (
                <View
                  style={[
                    styles.snoozedPill,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Text style={[styles.snoozedText, { color: colors.accent }]}>
                    SNOOZED
                  </Text>
                </View>
              ) : null}
            </View>

            {item.label.trim().length > 0 ? (
              <Text
                numberOfLines={1}
                style={[styles.alarmLabel, { color: colors.text }]}
              >
                {item.label}
              </Text>
            ) : null}
          </View>

          <Switch
            value={item.isEnabled}
            onValueChange={(val) => handleToggleAlarm(item, val)}
            trackColor={{
              false: colors.border,
              true: item.isCritical ? colors.danger : colors.accent,
            }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={styles.metaRow}>
          <View
            style={[
              styles.metaChip,
              { backgroundColor: colors.surfaceSecondary },
            ]}
          >
            <Ionicons
              name="repeat-outline"
              size={12}
              color={colors.textSecondary}
            />
            <Text style={[styles.metaText, { color: colors.textSecondary }]}>
              {repeatSummary}
            </Text>
          </View>

          <View
            style={[
              styles.metaChip,
              { backgroundColor: colors.surfaceSecondary },
            ]}
          >
            <Ionicons
              name={
                item.soundId === 'vibrate_only'
                  ? 'phone-portrait-outline'
                  : 'musical-notes-outline'
              }
              size={12}
              color={colors.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.metaText,
                { color: colors.textSecondary, maxWidth: 110 },
              ]}
            >
              {soundName}
            </Text>
          </View>

          {item.isCritical ? (
            <View
              style={[
                styles.metaChip,
                { backgroundColor: colors.dangerSoft },
              ]}
            >
              <Ionicons
                name="shield-checkmark"
                size={12}
                color={colors.danger}
              />
              <Text style={[styles.metaText, { color: colors.danger }]}>
                Critical · {PUZZLE_LABELS[item.puzzleType]}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.cardFooter,
            { borderTopColor: colors.borderSubtle },
          ]}
        >
          <Text
            style={[
              styles.countdownText,
              { color: item.isEnabled ? colors.accent : colors.textMuted },
            ]}
          >
            {item.isEnabled ? `Rings ${countdown}` : 'Disabled'}
          </Text>

          <View style={styles.cardActions}>
            <Pressable
              onPress={() => triggerAlarmNow(item.id)}
              hitSlop={6}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name="play-outline"
                size={13}
                color={colors.textSecondary}
              />
              <Text
                style={[styles.actionBtnText, { color: colors.textSecondary }]}
              >
                Test Ring
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setAlarmToDelete(item)}
              hitSlop={8}
              accessibilityLabel="Delete alarm"
              style={styles.deleteIconBtn}
            >
              <Ionicons
                name="trash-outline"
                size={16}
                color={colors.textMuted}
              />
            </Pressable>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top']}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTextCol}>
          <Text style={[styles.title, { color: colors.text }]}>Alarms</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {nextAlarm
              ? `Next alarm ${formatAlarmTimeParts(
                  nextAlarm.alarm.hour,
                  nextAlarm.alarm.minute
                ).full} (${formatCountdownToAlarm(nextAlarm.targetAt, nowMs)})`
              : 'No active alarms scheduled'}
          </Text>
        </View>

        <Pressable
          onPress={handleOpenNew}
          style={({ pressed }) => [
            styles.addBtn,
            {
              backgroundColor: colors.accent,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="add" size={18} color={colors.accentText} />
          <Text style={[styles.addBtnText, { color: colors.accentText }]}>
            New
          </Text>
        </Pressable>
      </View>

      {/* Android Exact Alarm Permission Banner */}
      {Platform.OS === 'android' && !exactAlarmAllowed ? (
        <View
          style={[
            styles.permissionBanner,
            {
              backgroundColor: colors.dangerSoft,
              borderColor: colors.danger,
            },
          ]}
        >
          <Ionicons name="warning-outline" size={18} color={colors.danger} />
          <View style={styles.permissionTextCol}>
            <Text style={[styles.permissionTitle, { color: colors.text }]}>
              Exact Alarm Permission Needed
            </Text>
            <Text
              style={[styles.permissionSub, { color: colors.textSecondary }]}
            >
              Allow exact alarms so alarms fire on time in battery saver.
            </Text>
          </View>
          <Pressable
            onPress={handleEnableExactAlarms}
            style={[styles.permissionBtn, { backgroundColor: colors.danger }]}
          >
            <Text style={styles.permissionBtnText}>Allow</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Alarm List */}
      <FlatList
        data={alarms}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderAlarmCard}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          isLoading ? undefined : (
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons name="alarm-outline" size={30} color={colors.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No alarms yet
              </Text>
              <Text
                style={[styles.emptyDesc, { color: colors.textSecondary }]}
              >
                Create recurring or one-time alarms with custom sounds and
                critical puzzle challenges that ensure you wake up.
              </Text>
              <Pressable
                onPress={handleOpenNew}
                style={[styles.emptyCta, { backgroundColor: colors.accent }]}
              >
                <Ionicons name="add" size={18} color={colors.accentText} />
                <Text
                  style={[styles.emptyCtaText, { color: colors.accentText }]}
                >
                  Add First Alarm
                </Text>
              </Pressable>
            </View>
          )
        }
      />

      <AlarmEditorSheet
        visible={editorVisible}
        alarm={editingAlarm}
        onClose={() => {
          setEditorVisible(false);
          setEditingAlarm(null);
        }}
        onSave={handleSaveAlarm}
        onDelete={(target) => setAlarmToDelete(target)}
      />

      <ConfirmDeleteModal
        visible={Boolean(alarmToDelete)}
        noteTitle={
          alarmToDelete
            ? `${formatAlarmTimeParts(alarmToDelete.hour, alarmToDelete.minute).full}${
                alarmToDelete.label ? ` · ${alarmToDelete.label}` : ''
              }`
            : ''
        }
        itemType="Alarm"
        colors={colors}
        onCancel={() => setAlarmToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    gap: 12,
  },
  headerTextCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  permissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  permissionTextCol: {
    flex: 1,
    gap: 2,
  },
  permissionTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  permissionSub: {
    fontSize: 11.5,
  },
  permissionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  permissionBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 124,
    gap: 12,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1.2,
    padding: 16,
    gap: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  timeCol: {
    flex: 1,
    gap: 3,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  timeText: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -1,
  },
  periodText: {
    fontSize: 15,
    fontWeight: '800',
  },
  snoozedPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    marginLeft: 4,
  },
  snoozedText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  alarmLabel: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  countdownText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  deleteIconBtn: {
    padding: 4,
  },
  emptyCard: {
    marginTop: 28,
    borderRadius: 24,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
    gap: 10,
  },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  emptyDesc: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  emptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 6,
  },
  emptyCtaText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
});
