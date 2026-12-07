import { Platform } from 'react-native';
import {
  AndroidImportance,
  AndroidNotificationVisibility,
  SchedulableTriggerInputTypes,
  cancelScheduledNotificationAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationCategoryAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import type { Todo } from '@/types/todo';

export const REMINDER_CHANNEL_ID = 'todo-reminders';
export const ALARM_CHANNEL_ID = 'todo-alarms';
export const TODO_NOTIFICATION_CATEGORY = 'todo_reminder_actions';

export const NOTIFICATION_ACTION_ACK = 'acknowledge';
export const NOTIFICATION_ACTION_DONE = 'mark_done';
export const NOTIFICATION_ACTION_EXTEND_10M = 'extend_10m';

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
      vibrationPattern: [0, 450, 200, 450, 200, 450],
      lightColor: '#DC2626',
      enableVibrate: true,
      bypassDnd: true,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    });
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
  alarmNotificationId?: string | null
): Promise<void> {
  if (Platform.OS === 'web') return;

  const ids = [reminderNotificationId, alarmNotificationId].filter(
    (id): id is string => Boolean(id)
  );
  await Promise.all(
    ids.map((id) =>
      cancelScheduledNotificationAsync(id).catch(() => {})
    )
  );
}

export async function scheduleTodoNotifications(todo: Todo): Promise<{
  reminderNotificationId: string | null;
  alarmNotificationId: string | null;
}> {
  await cancelTodoNotifications(
    todo.reminderNotificationId,
    todo.alarmNotificationId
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
        ...(Platform.OS === 'android' ? { channelId: ALARM_CHANNEL_ID } : {}),
      },
    }).catch(() => null);
  }

  return { reminderNotificationId, alarmNotificationId };
}

export function formatDelayLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.round(seconds / 60);
  return `${mins}m`;
}
