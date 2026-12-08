import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  Alarm,
  AlarmCriticalSnooze,
  AlarmPuzzleDifficulty,
  AlarmPuzzleType,
  AlarmRow,
  AlarmSoundId,
  AlarmState,
} from '@/types/alarm';
import {
  computeNextAlarmTimestamp,
  normalizeRepeatDays,
} from '@/utils/alarmSchedule';
import { deleteCustomAlarmSoundSafely } from '@/utils/alarmSounds';

const VALID_SOUNDS: AlarmSoundId[] = [
  'classic',
  'chime',
  'radar',
  'siren',
  'zen',
  'vibrate_only',
  'custom',
];

const VALID_PUZZLES: AlarmPuzzleType[] = ['math', 'memory', 'sequence', 'random'];
const VALID_DIFFICULTIES: AlarmPuzzleDifficulty[] = ['easy', 'medium', 'hard'];
const VALID_CRITICAL_SNOOZE: AlarmCriticalSnooze[] = ['none', 'once', 'always'];
const VALID_STATES: AlarmState[] = ['idle', 'scheduled', 'ringing', 'snoozed'];

function parseRepeatDays(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return normalizeRepeatDays(parsed.map(Number));
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

function parseNotificationIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string' && x.length > 0);
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

function mapRowToAlarm(row: AlarmRow): Alarm {
  const soundId: AlarmSoundId = VALID_SOUNDS.includes(row.sound_id as AlarmSoundId)
    ? (row.sound_id as AlarmSoundId)
    : 'classic';
  const puzzleType: AlarmPuzzleType = VALID_PUZZLES.includes(row.puzzle_type as AlarmPuzzleType)
    ? (row.puzzle_type as AlarmPuzzleType)
    : 'math';
  const puzzleDifficulty: AlarmPuzzleDifficulty = VALID_DIFFICULTIES.includes(
    row.puzzle_difficulty as AlarmPuzzleDifficulty
  )
    ? (row.puzzle_difficulty as AlarmPuzzleDifficulty)
    : 'medium';
  const criticalSnooze: AlarmCriticalSnooze = VALID_CRITICAL_SNOOZE.includes(
    row.critical_snooze as AlarmCriticalSnooze
  )
    ? (row.critical_snooze as AlarmCriticalSnooze)
    : 'none';
  const alarmState: AlarmState = VALID_STATES.includes(row.alarm_state as AlarmState)
    ? (row.alarm_state as AlarmState)
    : 'idle';

  return {
    id: row.id,
    label: row.label ?? '',
    hour: Math.max(0, Math.min(23, Number(row.hour) || 0)),
    minute: Math.max(0, Math.min(59, Number(row.minute) || 0)),
    repeatDays: parseRepeatDays(row.repeat_days_json),
    isEnabled: row.is_enabled === 1,
    isCritical: row.is_critical === 1,
    puzzleType,
    puzzleDifficulty,
    criticalSnooze,
    soundId,
    customSoundUri: row.custom_sound_uri ?? null,
    customSoundName: row.custom_sound_name ?? null,
    vibrate: row.vibrate !== 0,
    gradualVolume: row.gradual_volume !== 0,
    snoozeMinutes: Math.max(1, Math.min(60, Number(row.snooze_minutes) || 5)),
    nextTriggerAt: row.next_trigger_at ?? null,
    alarmState,
    snoozeUntil: row.snooze_until ?? null,
    snoozeCount: row.snooze_count ?? 0,
    notificationIds: parseNotificationIds(row.notification_ids_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface SaveAlarmInput {
  label?: string;
  hour: number;
  minute: number;
  repeatDays: number[];
  isEnabled?: boolean;
  isCritical: boolean;
  puzzleType: AlarmPuzzleType;
  puzzleDifficulty: AlarmPuzzleDifficulty;
  criticalSnooze: AlarmCriticalSnooze;
  soundId: AlarmSoundId;
  customSoundUri: string | null;
  customSoundName: string | null;
  vibrate: boolean;
  gradualVolume: boolean;
  snoozeMinutes: number;
}

export async function getAlarms(db: SQLiteDatabase): Promise<Alarm[]> {
  const rows = await db.getAllAsync<AlarmRow>(
    `SELECT * FROM alarms
     ORDER BY is_enabled DESC, hour ASC, minute ASC, id DESC`
  );
  return rows.map(mapRowToAlarm);
}

export async function getEnabledAlarms(db: SQLiteDatabase): Promise<Alarm[]> {
  const rows = await db.getAllAsync<AlarmRow>(
    `SELECT * FROM alarms
     WHERE is_enabled = 1
     ORDER BY next_trigger_at ASC, hour ASC, minute ASC`
  );
  return rows.map(mapRowToAlarm);
}

export async function getEnabledAlarmsCount(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM alarms WHERE is_enabled = 1'
  );
  return row?.count ?? 0;
}

export async function getAlarmById(
  db: SQLiteDatabase,
  id: number
): Promise<Alarm | null> {
  const row = await db.getFirstAsync<AlarmRow>(
    'SELECT * FROM alarms WHERE id = ?',
    id
  );
  return row ? mapRowToAlarm(row) : null;
}

async function cleanupOrphanedCustomSound(
  db: SQLiteDatabase,
  uri: string | null,
  excludeAlarmId?: number
): Promise<void> {
  if (!uri) return;
  const row = await db.getFirstAsync<{ count: number }>(
    excludeAlarmId !== undefined
      ? 'SELECT COUNT(*) AS count FROM alarms WHERE custom_sound_uri = ? AND id != ?'
      : 'SELECT COUNT(*) AS count FROM alarms WHERE custom_sound_uri = ?',
    ...(excludeAlarmId !== undefined ? [uri, excludeAlarmId] : [uri])
  );
  if ((row?.count ?? 0) === 0) {
    deleteCustomAlarmSoundSafely(uri);
  }
}

export async function createAlarm(
  db: SQLiteDatabase,
  input: SaveAlarmInput
): Promise<Alarm> {
  const now = Date.now();
  const repeatDays = normalizeRepeatDays(input.repeatDays);
  const isEnabled = input.isEnabled ?? true;
  const nextTriggerAt = isEnabled
    ? computeNextAlarmTimestamp(input.hour, input.minute, repeatDays, now)
    : null;
  const alarmState: AlarmState = isEnabled ? 'scheduled' : 'idle';

  const result = await db.runAsync(
    `INSERT INTO alarms (
       label, hour, minute, repeat_days_json, is_enabled,
       is_critical, puzzle_type, puzzle_difficulty, critical_snooze,
       sound_id, custom_sound_uri, custom_sound_name,
       vibrate, gradual_volume, snooze_minutes,
       next_trigger_at, alarm_state, snooze_until, snooze_count,
       notification_ids_json, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, '[]', ?, ?)`,
    (input.label ?? '').trim(),
    input.hour,
    input.minute,
    JSON.stringify(repeatDays),
    isEnabled ? 1 : 0,
    input.isCritical ? 1 : 0,
    input.puzzleType,
    input.puzzleDifficulty,
    input.criticalSnooze,
    input.soundId,
    input.customSoundUri,
    input.customSoundName,
    input.vibrate ? 1 : 0,
    input.gradualVolume ? 1 : 0,
    input.snoozeMinutes,
    nextTriggerAt,
    alarmState,
    now,
    now
  );

  const created = await getAlarmById(db, result.lastInsertRowId);
  if (!created) {
    throw new Error('Failed to load newly created alarm');
  }
  return created;
}

export async function updateAlarm(
  db: SQLiteDatabase,
  id: number,
  input: SaveAlarmInput
): Promise<Alarm | null> {
  const existing = await getAlarmById(db, id);
  if (!existing) return null;

  const now = Date.now();
  const repeatDays = normalizeRepeatDays(input.repeatDays);
  const isEnabled = input.isEnabled ?? existing.isEnabled;
  const nextTriggerAt = isEnabled
    ? computeNextAlarmTimestamp(input.hour, input.minute, repeatDays, now)
    : null;
  const alarmState: AlarmState = isEnabled ? 'scheduled' : 'idle';

  const oldCustomUri = existing.customSoundUri;

  await db.runAsync(
    `UPDATE alarms
     SET label = ?,
         hour = ?,
         minute = ?,
         repeat_days_json = ?,
         is_enabled = ?,
         is_critical = ?,
         puzzle_type = ?,
         puzzle_difficulty = ?,
         critical_snooze = ?,
         sound_id = ?,
         custom_sound_uri = ?,
         custom_sound_name = ?,
         vibrate = ?,
         gradual_volume = ?,
         snooze_minutes = ?,
         next_trigger_at = ?,
         alarm_state = ?,
         snooze_until = NULL,
         snooze_count = 0,
         updated_at = ?
     WHERE id = ?`,
    (input.label ?? '').trim(),
    input.hour,
    input.minute,
    JSON.stringify(repeatDays),
    isEnabled ? 1 : 0,
    input.isCritical ? 1 : 0,
    input.puzzleType,
    input.puzzleDifficulty,
    input.criticalSnooze,
    input.soundId,
    input.customSoundUri,
    input.customSoundName,
    input.vibrate ? 1 : 0,
    input.gradualVolume ? 1 : 0,
    input.snoozeMinutes,
    nextTriggerAt,
    alarmState,
    now,
    id
  );

  if (oldCustomUri && oldCustomUri !== input.customSoundUri) {
    await cleanupOrphanedCustomSound(db, oldCustomUri);
  }

  return getAlarmById(db, id);
}

export async function toggleAlarmEnabled(
  db: SQLiteDatabase,
  id: number,
  enabled: boolean
): Promise<Alarm | null> {
  const existing = await getAlarmById(db, id);
  if (!existing) return null;

  const now = Date.now();
  const nextTriggerAt = enabled
    ? computeNextAlarmTimestamp(existing.hour, existing.minute, existing.repeatDays, now)
    : null;
  const alarmState: AlarmState = enabled ? 'scheduled' : 'idle';

  await db.runAsync(
    `UPDATE alarms
     SET is_enabled = ?,
         next_trigger_at = ?,
         alarm_state = ?,
         snooze_until = NULL,
         snooze_count = 0,
         updated_at = ?
     WHERE id = ?`,
    enabled ? 1 : 0,
    nextTriggerAt,
    alarmState,
    now,
    id
  );

  return getAlarmById(db, id);
}

export async function setAlarmNotificationIds(
  db: SQLiteDatabase,
  id: number,
  notificationIds: string[]
): Promise<void> {
  await db.runAsync(
    'UPDATE alarms SET notification_ids_json = ? WHERE id = ?',
    JSON.stringify(notificationIds),
    id
  );
}

export async function markAlarmRinging(
  db: SQLiteDatabase,
  id: number
): Promise<Alarm | null> {
  await db.runAsync(
    `UPDATE alarms
     SET alarm_state = 'ringing',
         updated_at = ?
     WHERE id = ? AND is_enabled = 1 AND alarm_state != 'ringing'`,
    Date.now(),
    id
  );
  return getAlarmById(db, id);
}

export async function snoozeAlarmDb(
  db: SQLiteDatabase,
  id: number,
  snoozeUntil: number
): Promise<Alarm | null> {
  await db.runAsync(
    `UPDATE alarms
     SET alarm_state = 'snoozed',
         snooze_until = ?,
         snooze_count = snooze_count + 1,
         updated_at = ?
     WHERE id = ? AND is_enabled = 1`,
    snoozeUntil,
    Date.now(),
    id
  );
  return getAlarmById(db, id);
}

export async function dismissAlarmDb(
  db: SQLiteDatabase,
  id: number
): Promise<Alarm | null> {
  const existing = await getAlarmById(db, id);
  if (!existing) return null;

  const now = Date.now();
  if (existing.repeatDays.length > 0) {
    // Advance past the current minute so it schedules the next recurring day/time.
    const nextTriggerAt = computeNextAlarmTimestamp(
      existing.hour,
      existing.minute,
      existing.repeatDays,
      now + 60 * 1000
    );
    await db.runAsync(
      `UPDATE alarms
       SET is_enabled = 1,
           next_trigger_at = ?,
           alarm_state = 'scheduled',
           snooze_until = NULL,
           snooze_count = 0,
           updated_at = ?
       WHERE id = ?`,
      nextTriggerAt,
      now,
      id
    );
  } else {
    await db.runAsync(
      `UPDATE alarms
       SET is_enabled = 0,
           next_trigger_at = NULL,
           alarm_state = 'idle',
           snooze_until = NULL,
           snooze_count = 0,
           updated_at = ?
       WHERE id = ?`,
      now,
      id
    );
  }

  return getAlarmById(db, id);
}

export async function rescheduleStaleAlarmDb(
  db: SQLiteDatabase,
  id: number
): Promise<Alarm | null> {
  const existing = await getAlarmById(db, id);
  if (!existing) return null;

  const now = Date.now();
  if (existing.repeatDays.length > 0) {
    const nextTriggerAt = computeNextAlarmTimestamp(
      existing.hour,
      existing.minute,
      existing.repeatDays,
      now
    );
    await db.runAsync(
      `UPDATE alarms
       SET next_trigger_at = ?,
           alarm_state = 'scheduled',
           snooze_until = NULL,
           snooze_count = 0,
           updated_at = ?
       WHERE id = ?`,
      nextTriggerAt,
      now,
      id
    );
  } else {
    await db.runAsync(
      `UPDATE alarms
       SET is_enabled = 0,
           next_trigger_at = NULL,
           alarm_state = 'idle',
           snooze_until = NULL,
           snooze_count = 0,
           updated_at = ?
       WHERE id = ?`,
      now,
      id
    );
  }
  return getAlarmById(db, id);
}

export async function deleteAlarm(db: SQLiteDatabase, id: number): Promise<void> {
  const existing = await getAlarmById(db, id);
  await db.runAsync('DELETE FROM alarms WHERE id = ?', id);
  if (existing?.customSoundUri) {
    await cleanupOrphanedCustomSound(db, existing.customSoundUri, id);
  }
}
