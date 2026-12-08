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
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { AlarmRingingModal } from '@/components/alarm/AlarmRingingModal';
import { useAuth } from '@/context/AuthContext';
import {
  dismissAlarmDb,
  getAlarmById,
  getEnabledAlarms,
  markAlarmRinging,
  rescheduleStaleAlarmDb,
  setAlarmNotificationIds,
  snoozeAlarmDb,
} from '@/db/alarmsRepo';
import type { Alarm } from '@/types/alarm';
import {
  clearNativeAlarmWindowFlags,
  startNativeAlarmSound,
  stopNativeAlarmSound,
} from '@/utils/alarmLauncher';
import {
  getAlarmAudioSource,
  getAlarmNotificationChannelConfig,
} from '@/utils/alarmSounds';
import {
  ALARM_ACTION_DISMISS,
  ALARM_ACTION_SNOOZE,
  cancelAlarmNotifications,
  cleanupStalePresentedAlarmNotifications,
  scheduleAlarmNotifications,
} from '@/utils/notifications';

const STALE_ALARM_WINDOW_MS = 6 * 60 * 60 * 1000;

interface AlarmContextValue {
  activeRingingAlarm: Alarm | null;
  enabledAlarms: Alarm[];
  alarmsVersion: number;
  refreshAlarms: () => Promise<void>;
  syncAlarmNotifications: (alarm: Alarm) => Promise<void>;
  dismissAlarm: (alarmId: number) => Promise<void>;
  snoozeAlarm: (alarmId: number) => Promise<void>;
  triggerAlarmNow: (alarmId: number) => Promise<void>;
}

const AlarmContext = createContext<AlarmContextValue | null>(null);

export function useAlarms(): AlarmContextValue {
  const ctx = use(AlarmContext);
  if (!ctx) {
    throw new Error('useAlarms must be used within an AlarmProvider');
  }
  return ctx;
}

export function AlarmProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const { isUnlocked } = useAuth();

  const [enabledAlarms, setEnabledAlarms] = useState<Alarm[]>([]);
  const [alarmsVersion, setAlarmsVersion] = useState(0);

  const playerRef = useRef<AudioPlayer | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playingAlarmIdRef = useRef<number | null>(null);
  const processingRef = useRef(false);

  const bumpAlarmsVersion = useCallback(() => {
    setAlarmsVersion((v) => v + 1);
  }, []);

  const stopAlarmMedia = useCallback(() => {
    playingAlarmIdRef.current = null;
    stopNativeAlarmSound();
    if (fadeTimerRef.current) {
      clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (Platform.OS !== 'web') {
      Vibration.cancel();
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

  const startAlarmMedia = useCallback(
    async (alarm: Alarm) => {
      if (playingAlarmIdRef.current === alarm.id) return;
      stopAlarmMedia();
      playingAlarmIdRef.current = alarm.id;

      const { soundFile } = getAlarmNotificationChannelConfig(alarm.soundId);
      const handledNatively = startNativeAlarmSound({
        id: alarm.id,
        kind: 'alarm',
        soundFile: alarm.soundId === 'vibrate_only' ? 'vibrate_only' : soundFile,
        customUri: alarm.soundId === 'custom' ? alarm.customSoundUri : null,
        gradualVolume: alarm.gradualVolume,
        vibrate: alarm.vibrate,
      });
      if (handledNatively) {
        return;
      }

      if (alarm.vibrate && Platform.OS !== 'web') {
        Vibration.vibrate([0, 550, 300, 550], true);
      }

      const source = getAlarmAudioSource(alarm.soundId, alarm.customSoundUri);
      if (!source) return;

      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: 'doNotMix',
          shouldPlayInBackground: true,
        });
        const player = createAudioPlayer(source);
        player.loop = true;

        if (alarm.gradualVolume) {
          player.volume = 0.15;
          let step = 0;
          fadeTimerRef.current = setInterval(() => {
            step += 1;
            const nextVol = Math.min(1, 0.15 + step * 0.12);
            try {
              player.volume = nextVol;
            } catch {
              // Ignore
            }
            if (nextVol >= 1 && fadeTimerRef.current) {
              clearInterval(fadeTimerRef.current);
              fadeTimerRef.current = null;
            }
          }, 900);
        } else {
          player.volume = 1;
        }

        player.play();

        if (playingAlarmIdRef.current !== alarm.id) {
          player.pause();
          player.release();
          return;
        }
        playerRef.current = player;
      } catch {
        // Fallback to vibration only
      }
    },
    [stopAlarmMedia]
  );

  const syncAlarmNotifications = useCallback(
    async (alarm: Alarm) => {
      const ids = await scheduleAlarmNotifications(alarm);
      await setAlarmNotificationIds(db, alarm.id, ids);
    },
    [db]
  );

  const evaluateAlarms = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      const list = await getEnabledAlarms(db);
      const now = Date.now();
      let mutated = false;

      for (const alarm of list) {
        if (alarm.alarmState === 'ringing') continue;

        const targetAt =
          alarm.alarmState === 'snoozed' ? alarm.snoozeUntil : alarm.nextTriggerAt;
        if (targetAt === null) continue;

        if (now >= targetAt) {
          if (now - targetAt <= STALE_ALARM_WINDOW_MS) {
            await markAlarmRinging(db, alarm.id);
            mutated = true;
          } else {
            const rescheduled = await rescheduleStaleAlarmDb(db, alarm.id);
            if (rescheduled) {
              await syncAlarmNotifications(rescheduled);
            }
            mutated = true;
          }
        }
      }

      const fresh = mutated ? await getEnabledAlarms(db) : list;
      setEnabledAlarms(fresh);
      if (mutated) {
        bumpAlarmsVersion();
      }
      await cleanupStalePresentedAlarmNotifications(fresh);
    } finally {
      processingRef.current = false;
    }
  }, [bumpAlarmsVersion, db, syncAlarmNotifications]);

  const refreshAlarms = useCallback(async () => {
    await evaluateAlarms();
    bumpAlarmsVersion();
  }, [bumpAlarmsVersion, evaluateAlarms]);

  const dismissAlarm = useCallback(
    async (alarmId: number) => {
      const existing = await getAlarmById(db, alarmId);
      if (existing) {
        await cancelAlarmNotifications(existing.notificationIds, alarmId);
      }
      if (playingAlarmIdRef.current === alarmId) {
        stopAlarmMedia();
      }
      clearNativeAlarmWindowFlags();
      const updated = await dismissAlarmDb(db, alarmId);
      if (updated) {
        if (updated.isEnabled) {
          await syncAlarmNotifications(updated);
        } else {
          await setAlarmNotificationIds(db, updated.id, []);
        }
      }
      await evaluateAlarms();
      bumpAlarmsVersion();
    },
    [
      bumpAlarmsVersion,
      db,
      evaluateAlarms,
      stopAlarmMedia,
      syncAlarmNotifications,
    ]
  );

  const snoozeAlarm = useCallback(
    async (alarmId: number) => {
      const existing = await getAlarmById(db, alarmId);
      if (!existing) return;

      await cancelAlarmNotifications(existing.notificationIds, alarmId);
      if (playingAlarmIdRef.current === alarmId) {
        stopAlarmMedia();
      }
      clearNativeAlarmWindowFlags();

      const nextSnoozeUntil = Date.now() + existing.snoozeMinutes * 60 * 1000;
      const updated = await snoozeAlarmDb(db, alarmId, nextSnoozeUntil);
      if (updated) {
        await syncAlarmNotifications(updated);
      }
      await evaluateAlarms();
      bumpAlarmsVersion();
    },
    [
      bumpAlarmsVersion,
      db,
      evaluateAlarms,
      stopAlarmMedia,
      syncAlarmNotifications,
    ]
  );

  const triggerAlarmNow = useCallback(
    async (alarmId: number) => {
      const existing = await getAlarmById(db, alarmId);
      if (!existing) return;
      if (!existing.isEnabled) {
        await db.runAsync(
          'UPDATE alarms SET is_enabled = 1 WHERE id = ?',
          alarmId
        );
      }
      await markAlarmRinging(db, alarmId);
      await evaluateAlarms();
      bumpAlarmsVersion();
    },
    [bumpAlarmsVersion, db, evaluateAlarms]
  );

  useEffect(() => {
    const handleNotificationData = async (
      data: Record<string, unknown> | undefined,
      actionId?: string
    ) => {
      if (data?.kind !== 'alarm') return;
      const alarmId = Number(data.alarmId);
      if (!Number.isFinite(alarmId)) return;

      const alarm = await getAlarmById(db, alarmId);
      if (!alarm || !alarm.isEnabled) return;

      if (actionId === ALARM_ACTION_DISMISS && !alarm.isCritical) {
        await dismissAlarm(alarmId);
      } else if (
        actionId === ALARM_ACTION_SNOOZE &&
        (!alarm.isCritical ||
          alarm.criticalSnooze === 'always' ||
          (alarm.criticalSnooze === 'once' && alarm.snoozeCount === 0))
      ) {
        await snoozeAlarm(alarmId);
      } else {
        await markAlarmRinging(db, alarmId);
        await evaluateAlarms();
        bumpAlarmsVersion();
      }
    };

    const receivedSub = Notifications.addNotificationReceivedListener(
      (notification) => {
        const data = notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        handleNotificationData(data);
      }
    );

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        handleNotificationData(data, response.actionIdentifier);
      }
    );

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        evaluateAlarms();
      }
    });

    const nativeAlarmSub = DeviceEventEmitter.addListener(
      'wihnAlarmTriggered',
      async (event: { alarmId?: number; kind?: string } | undefined) => {
        if (event?.kind !== 'alarm') return;
        const alarmId = Number(event.alarmId);
        if (!Number.isFinite(alarmId)) return;
        const alarm = await getAlarmById(db, alarmId);
        if (!alarm || !alarm.isEnabled) return;
        await markAlarmRinging(db, alarmId);
        await evaluateAlarms();
        bumpAlarmsVersion();
      }
    );

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      const data = lastResponse.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      handleNotificationData(data, lastResponse.actionIdentifier);
      Notifications.clearLastNotificationResponse();
    }

    evaluateAlarms();

    return () => {
      receivedSub.remove();
      responseSub.remove();
      appStateSub.remove();
      nativeAlarmSub.remove();
      stopAlarmMedia();
    };
  }, [
    bumpAlarmsVersion,
    db,
    dismissAlarm,
    evaluateAlarms,
    snoozeAlarm,
    stopAlarmMedia,
  ]);

  const activeRingingAlarm = useMemo(
    () => enabledAlarms.find((a) => a.alarmState === 'ringing') ?? null,
    [enabledAlarms]
  );

  useEffect(() => {
    if (activeRingingAlarm) {
      startAlarmMedia(activeRingingAlarm);
    } else if (playingAlarmIdRef.current !== null) {
      stopAlarmMedia();
    }
  }, [activeRingingAlarm, startAlarmMedia, stopAlarmMedia]);

  // 1-second ticker to fire alarms right on time while app is foregrounded
  useEffect(() => {
    const hasScheduledOrSnoozed = enabledAlarms.some(
      (a) => a.alarmState === 'scheduled' || a.alarmState === 'snoozed'
    );
    if (!hasScheduledOrSnoozed) return;

    const interval = setInterval(() => {
      const now = Date.now();
      for (const alarm of enabledAlarms) {
        const targetAt =
          alarm.alarmState === 'snoozed' ? alarm.snoozeUntil : alarm.nextTriggerAt;
        if (targetAt !== null && now >= targetAt) {
          evaluateAlarms();
          break;
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [enabledAlarms, evaluateAlarms]);

  const value = useMemo<AlarmContextValue>(
    () => ({
      activeRingingAlarm,
      enabledAlarms,
      alarmsVersion,
      refreshAlarms,
      syncAlarmNotifications,
      dismissAlarm,
      snoozeAlarm,
      triggerAlarmNow,
    }),
    [
      activeRingingAlarm,
      enabledAlarms,
      alarmsVersion,
      refreshAlarms,
      syncAlarmNotifications,
      dismissAlarm,
      snoozeAlarm,
      triggerAlarmNow,
    ]
  );

  return (
    <AlarmContext.Provider value={value}>
      {children}

      <AlarmRingingModal
        alarm={activeRingingAlarm}
        isLocked={!isUnlocked}
        onDismiss={() => {
          if (activeRingingAlarm) dismissAlarm(activeRingingAlarm.id);
        }}
        onSnooze={() => {
          if (activeRingingAlarm) snoozeAlarm(activeRingingAlarm.id);
        }}
      />
    </AlarmContext.Provider>
  );
}
