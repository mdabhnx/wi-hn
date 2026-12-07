import type { SQLiteDatabase } from 'expo-sqlite';
import { normalizeFontFamily } from '@/theme/fonts';
import type { FontFamilyId, ThemeMode } from '@/types/note';
import { emitLocalDataChanged } from '@/utils/syncEvents';
import { DEFAULT_ESCALATION_DELAY_SEC } from './database';

export interface SyncableSettings {
  themeMode: ThemeMode;
  defaultFontFamily: FontFamilyId;
  defaultFontSize: number;
  defaultEscalationDelaySec: number;
  alarmSoundEnabled: boolean;
  updatedAt: number;
}

export async function getSetting(
  db: SQLiteDatabase,
  key: string
): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

export async function setSetting(
  db: SQLiteDatabase,
  key: string,
  value: string
): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
    key,
    value
  );
}

export async function getPasscodeState(db: SQLiteDatabase): Promise<{
  hasPasscode: boolean;
  isEnabled: boolean;
  wasPrompted: boolean;
}> {
  const [passcode, enabledRaw, promptedRaw] = await Promise.all([
    getSetting(db, 'passcode'),
    getSetting(db, 'passcode_enabled'),
    getSetting(db, 'passcode_prompted'),
  ]);
  const hasPasscode = Boolean(passcode && /^\d{6}$/.test(passcode));
  return {
    hasPasscode,
    isEnabled: hasPasscode && enabledRaw === '1',
    wasPrompted: promptedRaw === '1',
  };
}

export async function verifyPasscode(
  db: SQLiteDatabase,
  candidate: string
): Promise<boolean> {
  const stored = await getSetting(db, 'passcode');
  if (!stored || !/^\d{6}$/.test(stored)) {
    return false;
  }
  return candidate === stored;
}

export async function saveInitialPasscode(
  db: SQLiteDatabase,
  newPin: string
): Promise<void> {
  await setSetting(db, 'passcode', newPin);
  await setSetting(db, 'passcode_enabled', '1');
  await setSetting(db, 'passcode_prompted', '1');
}

export async function updatePasscode(
  db: SQLiteDatabase,
  newPin: string
): Promise<void> {
  await setSetting(db, 'passcode', newPin);
  await setSetting(db, 'passcode_enabled', '1');
  await setSetting(db, 'passcode_prompted', '1');
}

export async function setPasscodeEnabled(
  db: SQLiteDatabase,
  enabled: boolean
): Promise<void> {
  await setSetting(db, 'passcode_enabled', enabled ? '1' : '0');
  await setSetting(db, 'passcode_prompted', '1');
}

export async function markPasscodePrompted(db: SQLiteDatabase): Promise<void> {
  await setSetting(db, 'passcode_prompted', '1');
}

export async function getThemeMode(db: SQLiteDatabase): Promise<ThemeMode> {
  const value = await getSetting(db, 'theme_mode');
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'light';
}

export async function saveThemeMode(
  db: SQLiteDatabase,
  mode: ThemeMode
): Promise<void> {
  await setSetting(db, 'theme_mode', mode);
  await setSetting(db, 'settings_updated_at', String(Date.now()));
  emitLocalDataChanged();
}

export async function getEditorDefaults(db: SQLiteDatabase): Promise<{
  fontFamily: FontFamilyId;
  fontSize: number;
}> {
  const fontRaw = await getSetting(db, 'default_font_family');
  const sizeRaw = await getSetting(db, 'default_font_size');

  const fontFamily = normalizeFontFamily(fontRaw);

  const parsedSize = Number(sizeRaw);
  const fontSize =
    Number.isFinite(parsedSize) && parsedSize >= 12 && parsedSize <= 32
      ? parsedSize
      : 17;

  return { fontFamily, fontSize };
}

export async function saveEditorDefaults(
  db: SQLiteDatabase,
  fontFamily: FontFamilyId,
  fontSize: number
): Promise<void> {
  await setSetting(db, 'default_font_family', fontFamily);
  await setSetting(db, 'default_font_size', String(fontSize));
  await setSetting(db, 'settings_updated_at', String(Date.now()));
  emitLocalDataChanged();
}

export async function getReminderPreferences(db: SQLiteDatabase): Promise<{
  defaultEscalationDelaySec: number;
  alarmSoundEnabled: boolean;
}> {
  const [delayRaw, soundRaw] = await Promise.all([
    getSetting(db, 'default_escalation_delay_sec'),
    getSetting(db, 'alarm_sound_enabled'),
  ]);

  const parsedDelay = Number(delayRaw);
  const defaultEscalationDelaySec =
    Number.isFinite(parsedDelay) && parsedDelay >= 15 && parsedDelay <= 600
      ? parsedDelay
      : DEFAULT_ESCALATION_DELAY_SEC;

  const alarmSoundEnabled = soundRaw !== '0';

  return { defaultEscalationDelaySec, alarmSoundEnabled };
}

export async function saveReminderPreferences(
  db: SQLiteDatabase,
  prefs: {
    defaultEscalationDelaySec?: number;
    alarmSoundEnabled?: boolean;
  }
): Promise<void> {
  if (prefs.defaultEscalationDelaySec !== undefined) {
    await setSetting(
      db,
      'default_escalation_delay_sec',
      String(prefs.defaultEscalationDelaySec)
    );
  }
  if (prefs.alarmSoundEnabled !== undefined) {
    await setSetting(
      db,
      'alarm_sound_enabled',
      prefs.alarmSoundEnabled ? '1' : '0'
    );
  }
  await setSetting(db, 'settings_updated_at', String(Date.now()));
  emitLocalDataChanged();
}

export async function getSyncableSettings(
  db: SQLiteDatabase
): Promise<SyncableSettings> {
  const [themeMode, editorDefaults, reminderPrefs, updatedAtRaw] =
    await Promise.all([
      getThemeMode(db),
      getEditorDefaults(db),
      getReminderPreferences(db),
      getSetting(db, 'settings_updated_at'),
    ]);

  const parsedUpdated = Number(updatedAtRaw);
  return {
    themeMode,
    defaultFontFamily: editorDefaults.fontFamily,
    defaultFontSize: editorDefaults.fontSize,
    defaultEscalationDelaySec: reminderPrefs.defaultEscalationDelaySec,
    alarmSoundEnabled: reminderPrefs.alarmSoundEnabled,
    updatedAt: Number.isFinite(parsedUpdated) && parsedUpdated > 0 ? parsedUpdated : 0,
  };
}

export async function applyRemoteSettings(
  db: SQLiteDatabase,
  remote: SyncableSettings
): Promise<void> {
  await setSetting(db, 'theme_mode', remote.themeMode);
  await setSetting(
    db,
    'default_font_family',
    normalizeFontFamily(remote.defaultFontFamily)
  );
  await setSetting(db, 'default_font_size', String(remote.defaultFontSize));
  await setSetting(
    db,
    'default_escalation_delay_sec',
    String(remote.defaultEscalationDelaySec)
  );
  await setSetting(
    db,
    'alarm_sound_enabled',
    remote.alarmSoundEnabled ? '1' : '0'
  );
  await setSetting(db, 'settings_updated_at', String(remote.updatedAt));
}

export async function getLastSyncAt(db: SQLiteDatabase): Promise<number | null> {
  const raw = await getSetting(db, 'last_sync_at');
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function setLastSyncAt(
  db: SQLiteDatabase,
  timestamp: number
): Promise<void> {
  await setSetting(db, 'last_sync_at', String(timestamp));
}

export async function getPendingSyncCount(db: SQLiteDatabase): Promise<number> {
  const [noteRow, todoRow] = await Promise.all([
    db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM notes WHERE COALESCE(sync_status, 'pending') IN ('pending', 'deleted')"
    ),
    db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM todos WHERE COALESCE(sync_status, 'pending') IN ('pending', 'deleted')"
    ),
  ]);
  return (noteRow?.count ?? 0) + (todoRow?.count ?? 0);
}
