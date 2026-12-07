import type { NoteColorTag, SyncStatus } from './note';

export type TodoPriority = 'low' | 'medium' | 'high';

export type TodoRepeatRule = 'none' | 'daily' | 'weekly';

export type ReminderState =
  | 'none'
  | 'scheduled'
  | 'reminding'
  | 'alarming'
  | 'acknowledged';

export type TodoFilter = 'active' | 'reminders' | 'completed' | 'all';

export interface Todo {
  id: number;
  remoteId: string;
  title: string;
  description: string;
  isCompleted: boolean;
  priority: TodoPriority;
  colorTag: NoteColorTag;
  reminderAt: number | null;
  escalationDelaySec: number;
  repeatRule: TodoRepeatRule;
  reminderState: ReminderState;
  remindingStartedAt: number | null;
  snoozeCount: number;
  reminderNotificationId: string | null;
  alarmNotificationId: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  deletedAt: number | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
}

export interface TodoRow {
  id: number;
  remote_id: string | null;
  title: string;
  description: string;
  is_completed: number;
  priority: string;
  color_tag: string;
  reminder_at: number | null;
  escalation_delay_sec: number;
  repeat_rule: string;
  reminder_state: string;
  reminding_started_at: number | null;
  snooze_count: number;
  reminder_notification_id: string | null;
  alarm_notification_id: string | null;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
  deleted_at: number | null;
  sync_status: string | null;
  last_synced_at: number | null;
}
