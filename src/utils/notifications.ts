import { Platform } from 'react-native';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationVisibility,
  SchedulableTriggerInputTypes,
  cancelScheduledNotificationAsync,
  dismissNotificationAsync,
  getExactAlarmPermissionsAsync,
  getPermissionsAsync,
  getPresentedNotificationsAsync,
  requestExactAlarmPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationCategoryAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import type { Alarm } from '@/types/alarm';
import type { Todo } from '@/types/todo';
import {
  cancelNativeAlarmLaunch,
  isNativeAlarmLauncherAvailable,
  scheduleNativeAlarmLaunch,
} from '@/utils/alarmLauncher';
import { computeNextAlarmTimestamp, formatAlarmTimeParts } from '@/utils/alarmSchedule';
import {
  BUNDLED_ALARM_SOUNDS,
  getAlarmNotificationChannelConfig,
} from '@/utils/alarmSounds';

export const REMINDER_CHANNEL_ID = 'todo-reminders';
export const ALARM_CHANNEL_ID = 'todo-alarms-v2';
export const TODO_NOTIFICATION_CATEGORY = 'todo_reminder_actions';
export const ALARM_NORMAL_CATEGORY = 'alarm_clock_normal';
export const ALARM_CRITICAL_CATEGORY = 'alarm_clock_critical';

export const NOTIFICATION_ACTION_ACK = 'acknowledge';
export const NOTIFICATION_ACTION_DONE = 'mark_done';
export const NOTIFICATION_ACTION_EXTEND_10M = 'extend_10m';
export const ALARM_ACTION_SNOOZE = 'alarm_snooze';
export const ALARM_ACTION_DISMISS = 'alarm_dismiss';
export const ALARM_ACTION_OPEN_PUZZLE = 'alarm_open_puzzle';

let handlerConfigured = false;

export function configureNotificationHandler(): void {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;

  setNotificationHandler({
    handleNotification: async () => ({
      // In-app reminder banner & full-screen alarm takeover handle foreground alerts directly.
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    }),
  });
}

export async function initializeNotificationsAsync(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  configureNotificationHandler();

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: 'Todo Reminders',
      importance: AndroidImportance.HIGH,
      sound: 'reminder.wav',
      vibrationPattern: [0, 220, 120, 220],
      lightColor: '#0D9488',
      enableVibrate: true,
    });

    await setNotificationChannelAsync(ALARM_CHANNEL_ID, {
      name: 'Todo Alarms (Unacknowledged)',
      importance: AndroidImportance.MAX,
      sound: 'alarm.wav',
      audioAttributes: {
        usage: AndroidAudioUsage.ALARM,
        contentType: AndroidAudioContentType.SONIFICATION,
      },
      vibrationPattern: [0, 450, 200, 450, 200, 450],
      lightColor: '#DC2626',
      enableVibrate: true,
      bypassDnd: true,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    });

    for (const soundMeta of BUNDLED_ALARM_SOUNDS) {
      await setNotificationChannelAsync(soundMeta.androidChannelId, {
        name: soundMeta.androidChannelName,
        importance: AndroidImportance.MAX,
        sound: soundMeta.notificationSoundFile,
        audioAttributes: {
          usage: AndroidAudioUsage.ALARM,
          contentType: AndroidAudioContentType.SONIFICATION,
        },
        vibrationPattern: [0, 500, 250, 500, 250, 500],
        lightColor: '#0D9488',
        enableVibrate: true,
        bypassDnd: true,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      });
    }
  }

  await setNotificationCategoryAsync(TODO_NOTIFICATION_CATEGORY, [
    {
      identifier: NOTIFICATION_ACTION_ACK,
      buttonTitle: 'Acknowledge',
      options: { opensAppToForeground: false },
    },
    {
      identifier: NOTIFICATION_ACTION_EXTEND_10M,
      buttonTitle: 'Extend +10m',
      options: { opensAppToForeground: false },
    },
    {
      identifier: NOTIFICATION_ACTION_DONE,
      buttonTitle: 'Mark Done',
      options: { opensAppToForeground: false },
    },
  ]).catch(() => {});

  await setNotificationCategoryAsync(ALARM_NORMAL_CATEGORY, [
    {
      identifier: ALARM_ACTION_SNOOZE,
      buttonTitle: 'Snooze',
      options: { opensAppToForeground: false },
    },
    {
      identifier: ALARM_ACTION_DISMISS,
      buttonTitle: 'Dismiss',
      options: { opensAppToForeground: false },
    },
  ]).catch(() => {});

  await setNotificationCategoryAsync(ALARM_CRITICAL_CATEGORY, [
    {
      identifier: ALARM_ACTION_OPEN_PUZZLE,
      buttonTitle: 'Solve Puzzle to Stop',
      options: { opensAppToForeground: true },
    },
  ]).catch(() => {});

  const current = await getPermissionsAsync();
  if (current.status === 'granted') {
    return true;
  }

  const requested = await requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });
  return requested.status === 'granted';
}

export async function cancelTodoNotifications(
  reminderNotificationId?: string | null,
  alarmNotificationId?: string | null,
  todoId?: number
): Promise<void> {
  if (todoId !== undefined) {
    cancelNativeAlarmLaunch(todoId, 'todo');
  }
  if (Platform.OS === 'web') return;

  const ids = [reminderNotificationId, alarmNotificationId].filter(
    (id): id is string => Boolean(id)
  );
  await Promise.all(
    ids.flatMap((id) => [
      cancelScheduledNotificationAsync(id).catch(() => {}),
      dismissNotificationAsync(id).catch(() => {}),
    ])
  );
}

export async function scheduleTodoNotifications(todo: Todo): Promise<{
  reminderNotificationId: string | null;
  alarmNotificationId: string | null;
}> {
  await cancelTodoNotifications(
    todo.reminderNotificationId,
    todo.alarmNotificationId,
    todo.id
  );

  if (
    Platform.OS === 'web' ||
    todo.isCompleted ||
    todo.reminderAt === null ||
    todo.reminderState === 'acknowledged' ||
    todo.reminderState === 'none'
  ) {
    return { reminderNotificationId: null, alarmNotificationId: null };
  }

  const { status } = await getPermissionsAsync();
  if (status !== 'granted') {
    return { reminderNotificationId: null, alarmNotificationId: null };
  }

  const now = Date.now();
  const escalationAt =
    (todo.remindingStartedAt ?? todo.reminderAt) +
    todo.escalationDelaySec * 1000;

  let reminderNotificationId: string | null = null;
  let alarmNotificationId: string | null = null;

  if (todo.reminderState === 'scheduled' && todo.reminderAt > now) {
    reminderNotificationId = await scheduleNotificationAsync({
      content: {
        title: `Reminder: ${todo.title}`,
        body: `Tap to acknowledge or extend. Escalates to alarm in ${formatDelayLabel(todo.escalationDelaySec)}.`,
        sound: 'reminder.wav',
        categoryIdentifier: TODO_NOTIFICATION_CATEGORY,
        data: { todoId: todo.id, stage: 'reminder' },
        ...(Platform.OS === 'ios' ? { interruptionLevel: 'timeSensitive' } : {}),
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: new Date(todo.reminderAt),
        ...(Platform.OS === 'android' ? { channelId: REMINDER_CHANNEL_ID } : {}),
      },
    }).catch(() => null);
  }

  if (
    (todo.reminderState === 'scheduled' || todo.reminderState === 'reminding') &&
    escalationAt > now
  ) {
    const scheduledNative = scheduleNativeAlarmLaunch({
      id: todo.id,
      triggerAtMs: escalationAt,
      kind: 'todo',
      title: `ALARM: ${todo.title}`,
      body: 'Unacknowledged todo reminder! Open WI@HN to acknowledge or extend.',
      soundFile: 'alarm.wav',
      vibrate: true,
    });

    if (!scheduledNative) {
      alarmNotificationId = await scheduleNotificationAsync({
        content: {
          title: `ALARM: ${todo.title}`,
          body: 'Unacknowledged todo reminder! Open WI@HN to acknowledge or extend.',
          sound: 'alarm.wav',
          categoryIdentifier: TODO_NOTIFICATION_CATEGORY,
          sticky: true,
          autoDismiss: false,
          data: { todoId: todo.id, stage: 'alarm' },
          ...(Platform.OS === 'ios' ? { interruptionLevel: 'timeSensitive' } : {}),
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: new Date(escalationAt),
          delivery: 'alarmClock',
          ...(Platform.OS === 'android' ? { channelId: ALARM_CHANNEL_ID } : {}),
        },
      }).catch(() => null);
    }
  }

  return { reminderNotificationId, alarmNotificationId };
}

export function formatDelayLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.round(seconds / 60);
  return `${mins}m`;
}

export async function canScheduleExactAlarmsAsync(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const res = await getExactAlarmPermissionsAsync();
    return res.granted;
  } catch {
    return true;
  }
}

export async function requestExactAlarmsAsync(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const res = await requestExactAlarmPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

export async function cancelAlarmNotifications(
  notificationIds: string[],
  alarmId?: number
): Promise<void> {
  if (alarmId !== undefined) {
    cancelNativeAlarmLaunch(alarmId, 'alarm');
  }
  if (Platform.OS === 'web') return;

  if (notificationIds.length > 0) {
    await Promise.all(
      notificationIds.flatMap((id) => [
        cancelScheduledNotificationAsync(id).catch(() => {}),
        dismissNotificationAsync(id).catch(() => {}),
      ])
    );
  }

  if (alarmId !== undefined) {
    try {
      const presented = await getPresentedNotificationsAsync();
      const matching = presented.filter((notif) => {
        const data = notif.request.content.data as
          | Record<string, unknown>
          | undefined;
        return (
          data?.kind === 'alarm' && Number(data.alarmId) === alarmId
        );
      });
      await Promise.all(
        matching.map((notif) =>
          dismissNotificationAsync(notif.request.identifier).catch(() => {})
        )
      );
    } catch {
      // Ignore if getPresentedNotificationsAsync is unavailable
    }
  }
}

export async function cleanupStalePresentedAlarmNotifications(
  enabledAlarms: Alarm[]
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const ringingIds = new Set(
      enabledAlarms
        .filter((a) => a.isEnabled && a.alarmState === 'ringing')
        .map((a) => a.id)
    );
    const presented = await getPresentedNotificationsAsync();
    const stale = presented.filter((notif) => {
      const data = notif.request.content.data as
        | Record<string, unknown>
        | undefined;
      if (data?.kind !== 'alarm') return false;
      const alarmId = Number(data.alarmId);
      return !Number.isFinite(alarmId) || !ringingIds.has(alarmId);
    });
    if (stale.length > 0) {
      await Promise.all(
        stale.map((notif) =>
          dismissNotificationAsync(notif.request.identifier).catch(() => {})
        )
      );
    }
  } catch {
    // Ignore
  }
}

export async function scheduleAlarmNotifications(
  alarm: Alarm
): Promise<string[]> {
  await cancelAlarmNotifications(alarm.notificationIds, alarm.id);

  if (Platform.OS === 'web' || !alarm.isEnabled) {
    return [];
  }

  const { status } = await getPermissionsAsync();
  if (status !== 'granted') {
    return [];
  }

  const { channelId, soundFile } = getAlarmNotificationChannelConfig(
    alarm.soundId
  );
  const { full } = formatAlarmTimeParts(alarm.hour, alarm.minute);
  const title = alarm.isCritical
    ? `CRITICAL ALARM · ${full}`
    : `Alarm · ${full}`;
  const body = alarm.label.trim()
    ? alarm.isCritical
      ? `${alarm.label.trim()} — Open WI@HN and solve the puzzle to stop.`
      : alarm.label.trim()
    : alarm.isCritical
      ? 'Open WI@HN and solve the puzzle to stop this alarm.'
      : 'Tap to dismiss or snooze your alarm.';

  const content = {
    title,
    body,
    sound: soundFile ?? undefined,
    categoryIdentifier: alarm.isCritical
      ? ALARM_CRITICAL_CATEGORY
      : ALARM_NORMAL_CATEGORY,
    sticky: alarm.isCritical,
    autoDismiss: !alarm.isCritical,
    data: {
      alarmId: alarm.id,
      kind: 'alarm',
      isCritical: alarm.isCritical,
    },
    ...(Platform.OS === 'ios'
      ? { interruptionLevel: 'timeSensitive' as const }
      : {}),
  };

  const createdIds: string[] = [];
  const nextRegularAt =
    alarm.nextTriggerAt ??
    computeNextAlarmTimestamp(alarm.hour, alarm.minute, alarm.repeatDays);
  const nativeLaunchAt =
    alarm.alarmState === 'snoozed' &&
    alarm.snoozeUntil !== null &&
    alarm.snoozeUntil > Date.now()
      ? alarm.snoozeUntil
      : nextRegularAt;
  const scheduledNative = scheduleNativeAlarmLaunch({
    id: alarm.id,
    triggerAtMs: nativeLaunchAt,
    kind: 'alarm',
    title,
    body,
    soundFile: alarm.soundId === 'vibrate_only' ? 'vibrate_only' : soundFile,
    customUri: alarm.soundId === 'custom' ? alarm.customSoundUri : null,
    gradualVolume: alarm.gradualVolume,
    vibrate: alarm.vibrate,
  });

  if (scheduledNative && isNativeAlarmLauncherAvailable()) {
    return createdIds;
  }

  if (
    alarm.alarmState === 'snoozed' &&
    alarm.snoozeUntil !== null &&
    alarm.snoozeUntil > Date.now()
  ) {
    const snoozeNotifId = await scheduleNotificationAsync({
      content,
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: new Date(alarm.snoozeUntil),
        delivery: 'alarmClock',
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
    }).catch(() => null);
    if (snoozeNotifId) createdIds.push(snoozeNotifId);
  }

  if (alarm.repeatDays.length === 0) {
    const targetAt =
      alarm.nextTriggerAt ??
      computeNextAlarmTimestamp(alarm.hour, alarm.minute, []);
    if (targetAt > Date.now()) {
      const id = await scheduleNotificationAsync({
        content,
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: new Date(targetAt),
          delivery: 'alarmClock',
          ...(Platform.OS === 'android' ? { channelId } : {}),
        },
      }).catch(() => null);
      if (id) createdIds.push(id);
    }
    return createdIds;
  }

  if (alarm.repeatDays.length === 7) {
    const id = await scheduleNotificationAsync({
      content,
      trigger: {
        type: SchedulableTriggerInputTypes.DAILY,
        hour: alarm.hour,
        minute: alarm.minute,
        delivery: 'alarmClock',
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
    }).catch(() => null);
    if (id) createdIds.push(id);
    return createdIds;
  }

  for (const day of alarm.repeatDays) {
    // Expo WeeklyTriggerInput expects 1 = Sunday .. 7 = Saturday
    const weekday = day + 1;
    const id = await scheduleNotificationAsync({
      content,
      trigger: {
        type: SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour: alarm.hour,
        minute: alarm.minute,
        delivery: 'alarmClock',
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
    }).catch(() => null);
    if (id) createdIds.push(id);
  }

  return createdIds;
}
