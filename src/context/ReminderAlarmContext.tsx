import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState, DeviceEventEmitter, Platform, Vibration } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { AlarmTakeoverModal } from '@/components/todo/AlarmTakeoverModal';
import { ExtendReminderSheet } from '@/components/todo/ExtendReminderSheet';
import { InAppReminderBanner } from '@/components/todo/InAppReminderBanner';
import { useAuth } from '@/context/AuthContext';
import { getReminderPreferences } from '@/db/settingsRepo';
import {
  acknowledgeTodoReminder,
  extendTodoReminderDb,
  getPendingReminderTodos,
  getTodoById,
  markTodoAlarming,
  markTodoReminding,
  setTodoNotificationIds,
} from '@/db/todosRepo';
import type { Todo } from '@/types/todo';
import {
  clearNativeAlarmWindowFlags,
  startNativeAlarmSound,
  stopNativeAlarmSound,
} from '@/utils/alarmLauncher';
import {
  cancelTodoNotifications,
  configureNotificationHandler,
  initializeNotificationsAsync,
  NOTIFICATION_ACTION_ACK,
  NOTIFICATION_ACTION_DONE,
  NOTIFICATION_ACTION_EXTEND_10M,
  scheduleTodoNotifications,
} from '@/utils/notifications';

const ALARM_SOUND = require('../../assets/sounds/alarm.wav');
const REMINDER_SOUND = require('../../assets/sounds/reminder.wav');

interface ReminderAlarmContextValue {
  activeRemindingTodo: Todo | null;
  activeAlarmTodo: Todo | null;
  remindingRemainingSec: number;
  todosVersion: number;
  refreshReminders: () => Promise<void>;
  syncTodoNotifications: (todo: Todo) => Promise<void>;
  acknowledgeTodo: (todoId: number, markDone?: boolean) => Promise<void>;
  extendTodoReminder: (todoId: number, nextReminderAt: number) => Promise<void>;
  triggerTestReminder: (todoTitle?: string) => Promise<void>;
}

const ReminderAlarmContext = createContext<ReminderAlarmContextValue | null>(
  null
);

export function useReminderAlarm(): ReminderAlarmContextValue {
  const ctx = use(ReminderAlarmContext);
  if (!ctx) {
    throw new Error(
      'useReminderAlarm must be used within a ReminderAlarmProvider'
    );
  }
  return ctx;
}

export function ReminderAlarmProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const { isUnlocked } = useAuth();

  const [pendingTodos, setPendingTodos] = useState<Todo[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [extendTargetTodo, setExtendTargetTodo] = useState<Todo | null>(null);
  const [todosVersion, setTodosVersion] = useState(0);

  const alarmPlayerRef = useRef<AudioPlayer | null>(null);
  const isPlayingAlarmForIdRef = useRef<number | null>(null);
  const chimePlayedForIdRef = useRef<Set<number>>(new Set());
  const processingRef = useRef(false);

  const bumpTodosVersion = useCallback(() => {
    setTodosVersion((v) => v + 1);
  }, []);

  const stopAlarmMedia = useCallback(() => {
    isPlayingAlarmForIdRef.current = null;
    stopNativeAlarmSound();
    if (Platform.OS !== 'web') {
      Vibration.cancel();
    }
    if (alarmPlayerRef.current) {
      try {
        alarmPlayerRef.current.pause();
        alarmPlayerRef.current.release();
      } catch {
        // Ignore release errors
      }
      alarmPlayerRef.current = null;
    }
  }, []);

  const playReminderChime = useCallback(async () => {
    try {
      const prefs = await getReminderPreferences(db);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
          () => {}
        );
      }
      if (!prefs.alarmSoundEnabled) return;

      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'duckOthers',
      });
      const player = createAudioPlayer(REMINDER_SOUND);
      player.play();
      setTimeout(() => {
        try {
          player.release();
        } catch {
          // Ignore
        }
      }, 2200);
    } catch {
      // Ignore playback issues
    }
  }, [db]);

  const startAlarmMedia = useCallback(
    async (todoId: number) => {
      if (isPlayingAlarmForIdRef.current === todoId) return;
      stopAlarmMedia();
      isPlayingAlarmForIdRef.current = todoId;

      try {
        const prefs = await getReminderPreferences(db);
        const handledNatively = startNativeAlarmSound({
          id: todoId,
          kind: 'todo',
          soundFile: prefs.alarmSoundEnabled ? 'alarm.wav' : 'vibrate_only',
          vibrate: true,
        });
        if (handledNatively) {
          return;
        }

        if (Platform.OS !== 'web') {
          Vibration.vibrate([0, 500, 350, 500], true);
        }
        if (!prefs.alarmSoundEnabled) return;

        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: 'doNotMix',
        });
        const player = createAudioPlayer(ALARM_SOUND);
        player.loop = true;
        player.play();
        if (isPlayingAlarmForIdRef.current !== todoId) {
          player.pause();
          player.release();
          return;
        }
        alarmPlayerRef.current = player;
      } catch {
        // Fallback to vibration only
      }
    },
    [db, stopAlarmMedia]
  );

  const syncTodoNotifications = useCallback(
    async (todo: Todo) => {
      const ids = await scheduleTodoNotifications(todo);
      await setTodoNotificationIds(
        db,
        todo.id,
        ids.reminderNotificationId,
        ids.alarmNotificationId
      );
    },
    [db]
  );

  const evaluatePendingReminders = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      const list = await getPendingReminderTodos(db);
      const now = Date.now();
      let mutated = false;

      for (const todo of list) {
        if (todo.reminderAt === null) continue;
        const startAt = todo.remindingStartedAt ?? todo.reminderAt;
        const escalationAt = startAt + todo.escalationDelaySec * 1000;

        if (now >= escalationAt) {
          if (todo.reminderState !== 'alarming') {
            await markTodoAlarming(db, todo.id);
            mutated = true;
          }
        } else if (now >= todo.reminderAt && todo.reminderState === 'scheduled') {
          await markTodoReminding(db, todo.id, now);
          if (!chimePlayedForIdRef.current.has(todo.id)) {
            chimePlayedForIdRef.current.add(todo.id);
            playReminderChime();
          }
          mutated = true;
        }
      }

      const freshList = mutated ? await getPendingReminderTodos(db) : list;
      setPendingTodos(freshList);
      if (mutated) {
        bumpTodosVersion();
      }
    } finally {
      processingRef.current = false;
    }
  }, [bumpTodosVersion, db, playReminderChime]);

  const refreshReminders = useCallback(async () => {
    await evaluatePendingReminders();
  }, [evaluatePendingReminders]);

  const acknowledgeTodo = useCallback(
    async (todoId: number, markDone = false) => {
      const existing = await getTodoById(db, todoId);
      if (existing) {
        await cancelTodoNotifications(
          existing.reminderNotificationId,
          existing.alarmNotificationId,
          existing.id
        );
      }
      chimePlayedForIdRef.current.delete(todoId);
      if (isPlayingAlarmForIdRef.current === todoId) {
        stopAlarmMedia();
      }
      clearNativeAlarmWindowFlags();
      const updated = await acknowledgeTodoReminder(db, todoId, markDone);
      if (updated && updated.reminderState === 'scheduled') {
        await syncTodoNotifications(updated);
      }
      if (extendTargetTodo?.id === todoId) {
        setExtendTargetTodo(null);
      }
      await evaluatePendingReminders();
      bumpTodosVersion();
    },
    [
      bumpTodosVersion,
      db,
      evaluatePendingReminders,
      extendTargetTodo?.id,
      stopAlarmMedia,
      syncTodoNotifications,
    ]
  );

  const extendTodoReminder = useCallback(
    async (todoId: number, nextReminderAt: number) => {
      const existing = await getTodoById(db, todoId);
      if (existing) {
        await cancelTodoNotifications(
          existing.reminderNotificationId,
          existing.alarmNotificationId,
          existing.id
        );
      }
      chimePlayedForIdRef.current.delete(todoId);
      if (isPlayingAlarmForIdRef.current === todoId) {
        stopAlarmMedia();
      }
      clearNativeAlarmWindowFlags();
      const updated = await extendTodoReminderDb(db, todoId, nextReminderAt);
      if (updated) {
        await syncTodoNotifications(updated);
      }
      setExtendTargetTodo(null);
      await evaluatePendingReminders();
      bumpTodosVersion();
    },
    [
      bumpTodosVersion,
      db,
      evaluatePendingReminders,
      stopAlarmMedia,
      syncTodoNotifications,
    ]
  );

  // Trigger a quick 2-second test reminder (useful from Settings)
  const triggerTestReminder = useCallback(
    async (todoTitle = 'Test Reminder → Alarm') => {
      const now = Date.now();
      const result = await db.runAsync(
        `INSERT INTO todos (
           title, description, is_completed, priority, color_tag,
           reminder_at, escalation_delay_sec, repeat_rule, reminder_state,
           reminding_started_at, snooze_count, created_at, updated_at
         ) VALUES (?, ?, 0, 'high', 'teal', ?, 15, 'none', 'scheduled', NULL, 0, ?, ?)`,
        todoTitle,
        'Created from Settings to test in-app reminder & 15s alarm escalation.',
        now + 1500,
        now,
        now
      );
      const created = await getTodoById(db, result.lastInsertRowId);
      if (created) {
        await syncTodoNotifications(created);
      }
      await evaluatePendingReminders();
      bumpTodosVersion();
    },
    [bumpTodosVersion, db, evaluatePendingReminders, syncTodoNotifications]
  );

  // Initialize notifications & listeners once
  useEffect(() => {
    configureNotificationHandler();
    initializeNotificationsAsync().catch(() => {});

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as
          | { todoId?: number }
          | undefined;
        const todoId = Number(data?.todoId);
        if (!Number.isFinite(todoId)) return;

        const actionId = response.actionIdentifier;
        if (actionId === NOTIFICATION_ACTION_ACK) {
          acknowledgeTodo(todoId, false);
        } else if (actionId === NOTIFICATION_ACTION_DONE) {
          acknowledgeTodo(todoId, true);
        } else if (actionId === NOTIFICATION_ACTION_EXTEND_10M) {
          extendTodoReminder(todoId, Date.now() + 10 * 60 * 1000);
        } else {
          evaluatePendingReminders();
        }
      }
    );

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        evaluatePendingReminders();
      }
    });

    const nativeTodoAlarmSub = DeviceEventEmitter.addListener(
      'wihnAlarmTriggered',
      async (event: { alarmId?: number; kind?: string } | undefined) => {
        if (event?.kind !== 'todo') return;
        const todoId = Number(event.alarmId);
        if (!Number.isFinite(todoId)) return;
        const todo = await getTodoById(db, todoId);
        if (!todo || todo.isCompleted) return;
        await markTodoAlarming(db, todoId);
        await evaluatePendingReminders();
        bumpTodosVersion();
      }
    );

    evaluatePendingReminders();

    return () => {
      responseSub.remove();
      appStateSub.remove();
      nativeTodoAlarmSub.remove();
      stopAlarmMedia();
    };
  }, [
    acknowledgeTodo,
    bumpTodosVersion,
    db,
    evaluatePendingReminders,
    extendTodoReminder,
    stopAlarmMedia,
  ]);

  const activeAlarmTodo = useMemo(
    () => pendingTodos.find((t) => t.reminderState === 'alarming') ?? null,
    [pendingTodos]
  );

  const activeRemindingTodo = useMemo(() => {
    if (activeAlarmTodo) return null;
    return pendingTodos.find((t) => t.reminderState === 'reminding') ?? null;
  }, [activeAlarmTodo, pendingTodos]);

  // Manage looping alarm audio/vibration whenever activeAlarmTodo changes
  useEffect(() => {
    if (activeAlarmTodo) {
      startAlarmMedia(activeAlarmTodo.id);
    } else if (isPlayingAlarmForIdRef.current !== null) {
      stopAlarmMedia();
    }
  }, [activeAlarmTodo, startAlarmMedia, stopAlarmMedia]);

  const remindingRemainingSec = useMemo(() => {
    if (!activeRemindingTodo || activeRemindingTodo.reminderAt === null) {
      return 0;
    }
    const startAt =
      activeRemindingTodo.remindingStartedAt ?? activeRemindingTodo.reminderAt;
    const escalationAt =
      startAt + activeRemindingTodo.escalationDelaySec * 1000;
    return Math.max(0, Math.ceil((escalationAt - nowMs) / 1000));
  }, [activeRemindingTodo, nowMs]);

  // 1-second ticker for countdown bar & exact escalation timing
  useEffect(() => {
    const hasScheduledOrReminding = pendingTodos.some(
      (t) => t.reminderState === 'scheduled' || t.reminderState === 'reminding'
    );
    if (!hasScheduledOrReminding) {
      return;
    }

    const interval = setInterval(() => {
      const now = Date.now();
      setNowMs(now);

      for (const todo of pendingTodos) {
        if (todo.reminderAt === null) continue;
        const startAt = todo.remindingStartedAt ?? todo.reminderAt;
        const escalationAt = startAt + todo.escalationDelaySec * 1000;
        if (
          (todo.reminderState === 'scheduled' && now >= todo.reminderAt) ||
          (todo.reminderState === 'reminding' && now >= escalationAt)
        ) {
          evaluatePendingReminders();
          break;
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [evaluatePendingReminders, pendingTodos]);

  const value = useMemo<ReminderAlarmContextValue>(
    () => ({
      activeRemindingTodo,
      activeAlarmTodo,
      remindingRemainingSec,
      todosVersion,
      refreshReminders,
      syncTodoNotifications,
      acknowledgeTodo,
      extendTodoReminder,
      triggerTestReminder,
    }),
    [
      activeRemindingTodo,
      activeAlarmTodo,
      remindingRemainingSec,
      todosVersion,
      refreshReminders,
      syncTodoNotifications,
      acknowledgeTodo,
      extendTodoReminder,
      triggerTestReminder,
    ]
  );

  return (
    <ReminderAlarmContext.Provider value={value}>
      {children}

      {/* Top In-App Notification Banner (even over Lock screen without exposing notes) */}
      <InAppReminderBanner
        todo={activeRemindingTodo}
        remainingSeconds={remindingRemainingSec}
        onAcknowledge={() => {
          if (activeRemindingTodo) acknowledgeTodo(activeRemindingTodo.id, false);
        }}
        onMarkDone={() => {
          if (activeRemindingTodo) acknowledgeTodo(activeRemindingTodo.id, true);
        }}
        onExtend={() => {
          if (activeRemindingTodo) setExtendTargetTodo(activeRemindingTodo);
        }}
      />

      {/* Full-Screen Alarm Takeover if unacknowledged */}
      <AlarmTakeoverModal
        todo={activeAlarmTodo}
        isLocked={!isUnlocked}
        onAcknowledge={() => {
          if (activeAlarmTodo) acknowledgeTodo(activeAlarmTodo.id, false);
        }}
        onMarkDone={() => {
          if (activeAlarmTodo) acknowledgeTodo(activeAlarmTodo.id, true);
        }}
        onExtend={(nextAt) => {
          if (activeAlarmTodo) extendTodoReminder(activeAlarmTodo.id, nextAt);
        }}
      />

      {/* Extend Time Bottom Sheet for In-App Banner */}
      <ExtendReminderSheet
        visible={extendTargetTodo !== null}
        todo={extendTargetTodo}
        onClose={() => setExtendTargetTodo(null)}
        onSelectTime={(nextAt) => {
          if (extendTargetTodo) {
            extendTodoReminder(extendTargetTodo.id, nextAt);
          }
        }}
      />
    </ReminderAlarmContext.Provider>
  );
}
