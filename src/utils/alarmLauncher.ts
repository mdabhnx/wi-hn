import { NativeModules, Platform } from 'react-native';

interface AlarmLauncherNativeModule {
  scheduleAlarmLaunch: (alarmId: number, triggerAtMs: number) => void;
  cancelAlarmLaunch: (alarmId: number) => void;
}

function getNativeModule(): AlarmLauncherNativeModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules.AlarmLauncher as AlarmLauncherNativeModule | undefined;
  if (!mod || typeof mod.scheduleAlarmLaunch !== 'function') {
    return null;
  }
  return mod;
}

export function scheduleNativeAlarmLaunch(alarmId: number, triggerAtMs: number): void {
  if (!Number.isFinite(alarmId) || !Number.isFinite(triggerAtMs)) return;
  if (triggerAtMs <= Date.now()) return;
  try {
    getNativeModule()?.scheduleAlarmLaunch(alarmId, triggerAtMs);
  } catch {
    // Ignore if native module is unavailable (e.g. Expo Go)
  }
}

export function cancelNativeAlarmLaunch(alarmId: number): void {
  if (!Number.isFinite(alarmId)) return;
  try {
    getNativeModule()?.cancelAlarmLaunch(alarmId);
  } catch {
    // Ignore if native module is unavailable
  }
}
