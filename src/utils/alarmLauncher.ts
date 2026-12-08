import { NativeModules, Platform } from 'react-native';

export type NativeAlarmKind = 'alarm' | 'todo';

export interface NativeAlarmScheduleOptions {
  id: number;
  triggerAtMs: number;
  kind: NativeAlarmKind;
  title: string;
  body: string;
  soundFile: string | null;
  customUri?: string | null;
  gradualVolume?: boolean;
  vibrate?: boolean;
}

export interface NativeAlarmSoundOptions {
  id: number;
  kind: NativeAlarmKind;
  soundFile: string | null;
  customUri?: string | null;
  gradualVolume?: boolean;
  vibrate?: boolean;
}

interface AlarmLauncherNativeModule {
  scheduleAlarmLaunch: (
    alarmId: number,
    triggerAtMs: number,
    alarmKind: string,
    title: string,
    body: string,
    soundFile: string | null,
    customUri: string | null,
    gradualVolume: boolean,
    vibrate: boolean
  ) => void;
  cancelAlarmLaunch: (alarmId: number, alarmKind: string) => void;
  startAlarmSound: (
    alarmId: number,
    alarmKind: string,
    soundFile: string | null,
    customUri: string | null,
    gradualVolume: boolean,
    vibrate: boolean
  ) => void;
  stopAlarmSound: () => void;
  clearAlarmWindowFlags: () => void;
}

function getNativeModule(): AlarmLauncherNativeModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules.AlarmLauncher as AlarmLauncherNativeModule | undefined;
  if (!mod || typeof mod.scheduleAlarmLaunch !== 'function') {
    return null;
  }
  return mod;
}

export function isNativeAlarmLauncherAvailable(): boolean {
  return getNativeModule() !== null;
}

export function scheduleNativeAlarmLaunch(options: NativeAlarmScheduleOptions): boolean {
  const {
    id,
    triggerAtMs,
    kind,
    title,
    body,
    soundFile,
    customUri = null,
    gradualVolume = false,
    vibrate = true,
  } = options;
  if (!Number.isFinite(id) || !Number.isFinite(triggerAtMs)) return false;
  if (triggerAtMs <= Date.now()) return false;
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    mod.scheduleAlarmLaunch(
      id,
      triggerAtMs,
      kind,
      title,
      body,
      soundFile,
      customUri,
      gradualVolume,
      vibrate
    );
    return true;
  } catch {
    return false;
  }
}

export function cancelNativeAlarmLaunch(
  id: number,
  kind: NativeAlarmKind = 'alarm'
): void {
  if (!Number.isFinite(id)) return;
  try {
    getNativeModule()?.cancelAlarmLaunch(id, kind);
  } catch {
    // Ignore if native module is unavailable
  }
}

export function startNativeAlarmSound(options: NativeAlarmSoundOptions): boolean {
  const {
    id,
    kind,
    soundFile,
    customUri = null,
    gradualVolume = false,
    vibrate = true,
  } = options;
  const mod = getNativeModule();
  if (!mod || typeof mod.startAlarmSound !== 'function') return false;
  try {
    mod.startAlarmSound(
      id,
      kind,
      soundFile,
      customUri,
      gradualVolume,
      vibrate
    );
    return true;
  } catch {
    return false;
  }
}

export function stopNativeAlarmSound(): void {
  try {
    getNativeModule()?.stopAlarmSound?.();
  } catch {
    // Ignore if native module is unavailable
  }
}

export function clearNativeAlarmWindowFlags(): void {
  try {
    getNativeModule()?.clearAlarmWindowFlags?.();
  } catch {
    // Ignore if native module is unavailable
  }
}
