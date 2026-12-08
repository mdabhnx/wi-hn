export type AlarmSoundId =
  | 'classic'
  | 'chime'
  | 'radar'
  | 'siren'
  | 'zen'
  | 'vibrate_only'
  | 'custom';

export type AlarmPuzzleType = 'math' | 'memory' | 'sequence' | 'random';

export type AlarmPuzzleDifficulty = 'easy' | 'medium' | 'hard';

export type AlarmCriticalSnooze = 'none' | 'once' | 'always';

export type AlarmState = 'idle' | 'scheduled' | 'ringing' | 'snoozed';

export interface Alarm {
  id: number;
  label: string;
  hour: number;
  minute: number;
  repeatDays: number[]; // 0 = Sun .. 6 = Sat; empty = one-time
  isEnabled: boolean;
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
  nextTriggerAt: number | null;
  alarmState: AlarmState;
  snoozeUntil: number | null;
  snoozeCount: number;
  notificationIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface AlarmRow {
  id: number;
  label: string;
  hour: number;
  minute: number;
  repeat_days_json: string;
  is_enabled: number;
  is_critical: number;
  puzzle_type: string;
  puzzle_difficulty: string;
  critical_snooze: string;
  sound_id: string;
  custom_sound_uri: string | null;
  custom_sound_name: string | null;
  vibrate: number;
  gradual_volume: number;
  snooze_minutes: number;
  next_trigger_at: number | null;
  alarm_state: string;
  snooze_until: number | null;
  snooze_count: number;
  notification_ids_json: string;
  created_at: number;
  updated_at: number;
}
