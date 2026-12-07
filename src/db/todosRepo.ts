import type { SQLiteDatabase } from 'expo-sqlite';
import { DEFAULT_ESCALATION_DELAY_SEC } from './database';
import type { NoteColorTag, SyncStatus } from '@/types/note';
import type {
  ReminderState,
  Todo,
  TodoFilter,
  TodoPriority,
  TodoRepeatRule,
  TodoRow,
} from '@/types/todo';
import { emitLocalDataChanged } from '@/utils/syncEvents';
import { generateUuid } from '@/utils/uuid';

const ACTIVE_TODO_FILTER =
  "deleted_at IS NULL AND COALESCE(sync_status, 'pending') != 'deleted'";

const VALID_TAGS: NoteColorTag[] = ['none', 'teal', 'green', 'mint', 'sky', 'violet'];
const VALID_PRIORITIES: TodoPriority[] = ['low', 'medium', 'high'];
const VALID_REPEATS: TodoRepeatRule[] = ['none', 'daily', 'weekly'];
const VALID_STATES: ReminderState[] = [
  'none',
  'scheduled',
  'reminding',
  'alarming',
  'acknowledged',
];

function normalizeSyncStatus(raw: string | null): SyncStatus {
  if (raw === 'synced' || raw === 'deleted') return raw;
  return 'pending';
}

function mapRowToTodo(row: TodoRow): Todo {
  const colorTag: NoteColorTag = VALID_TAGS.includes(row.color_tag as NoteColorTag)
    ? (row.color_tag as NoteColorTag)
    : 'none';
  const priority: TodoPriority = VALID_PRIORITIES.includes(row.priority as TodoPriority)
    ? (row.priority as TodoPriority)
    : 'medium';
  const repeatRule: TodoRepeatRule = VALID_REPEATS.includes(row.repeat_rule as TodoRepeatRule)
    ? (row.repeat_rule as TodoRepeatRule)
    : 'none';
  const reminderState: ReminderState = VALID_STATES.includes(
    row.reminder_state as ReminderState
  )
    ? (row.reminder_state as ReminderState)
    : 'none';

  return {
    id: row.id,
    remoteId: row.remote_id ?? generateUuid(),
    title: row.title,
    description: row.description ?? '',
    isCompleted: row.is_completed === 1,
    priority,
    colorTag,
    reminderAt: row.reminder_at ?? null,
    escalationDelaySec: row.escalation_delay_sec || DEFAULT_ESCALATION_DELAY_SEC,
    repeatRule,
    reminderState,
    remindingStartedAt: row.reminding_started_at ?? null,
    snoozeCount: row.snooze_count ?? 0,
    reminderNotificationId: row.reminder_notification_id ?? null,
    alarmNotificationId: row.alarm_notification_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at ?? null,
    deletedAt: row.deleted_at ?? null,
    syncStatus: normalizeSyncStatus(row.sync_status),
    lastSyncedAt: row.last_synced_at ?? null,
  };
}

export function computeNextOccurrence(
  baseTimestamp: number,
  rule: TodoRepeatRule
): number | null {
  if (rule === 'none') return null;
  const stepMs = rule === 'daily' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  let next = baseTimestamp + stepMs;
  const now = Date.now();
  while (next <= now) {
    next += stepMs;
  }
  return next;
}

export async function getTodos(
  db: SQLiteDatabase,
  options?: { filter?: TodoFilter; searchQuery?: string }
): Promise<Todo[]> {
  const filter = options?.filter ?? 'active';
  const search = (options?.searchQuery ?? '').trim();

  const clauses: string[] = [ACTIVE_TODO_FILTER];
  const params: (string | number)[] = [];

  if (filter === 'active') {
    clauses.push('is_completed = 0');
  } else if (filter === 'completed') {
    clauses.push('is_completed = 1');
  } else if (filter === 'reminders') {
    clauses.push('is_completed = 0 AND reminder_at IS NOT NULL');
  }

  if (search.length > 0) {
    const pattern = `%${search}%`;
    clauses.push('(title LIKE ? OR description LIKE ?)');
    params.push(pattern, pattern);
  }

  const whereClause = `WHERE ${clauses.join(' AND ')}`;

  const rows = await db.getAllAsync<TodoRow>(
    `SELECT * FROM todos
     ${whereClause}
     ORDER BY
       is_completed ASC,
       CASE reminder_state
         WHEN 'alarming' THEN 0
         WHEN 'reminding' THEN 1
         WHEN 'scheduled' THEN 2
         ELSE 3
       END ASC,
       CASE WHEN reminder_at IS NULL THEN 1 ELSE 0 END ASC,
       reminder_at ASC,
       CASE priority
         WHEN 'high' THEN 0
         WHEN 'medium' THEN 1
         ELSE 2
       END ASC,
       updated_at DESC`,
    ...params
  );

  return rows.map(mapRowToTodo);
}

export async function getTodoById(
  db: SQLiteDatabase,
  id: number
): Promise<Todo | null> {
  const row = await db.getFirstAsync<TodoRow>(
    `SELECT * FROM todos WHERE id = ? AND ${ACTIVE_TODO_FILTER}`,
    id
  );
  return row ? mapRowToTodo(row) : null;
}

export async function getTodoByRemoteId(
  db: SQLiteDatabase,
  remoteId: string
): Promise<Todo | null> {
  const row = await db.getFirstAsync<TodoRow>(
    'SELECT * FROM todos WHERE remote_id = ?',
    remoteId
  );
  return row ? mapRowToTodo(row) : null;
}

export async function getPendingReminderTodos(db: SQLiteDatabase): Promise<Todo[]> {
  const rows = await db.getAllAsync<TodoRow>(
    `SELECT * FROM todos
     WHERE ${ACTIVE_TODO_FILTER}
       AND is_completed = 0
       AND reminder_at IS NOT NULL
       AND reminder_state IN ('scheduled', 'reminding', 'alarming')
     ORDER BY reminder_at ASC`
  );
  return rows.map(mapRowToTodo);
}

export async function getTodoCounts(db: SQLiteDatabase): Promise<{
  active: number;
  completed: number;
  withReminders: number;
}> {
  const row = await db.getFirstAsync<{
    active: number;
    completed: number;
    with_reminders: number;
  }>(
    `SELECT
       SUM(CASE WHEN is_completed = 0 THEN 1 ELSE 0 END) AS active,
       SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) AS completed,
       SUM(CASE WHEN is_completed = 0 AND reminder_at IS NOT NULL AND reminder_state IN ('scheduled', 'reminding', 'alarming') THEN 1 ELSE 0 END) AS with_reminders
     FROM todos
     WHERE ${ACTIVE_TODO_FILTER}`
  );
  return {
    active: row?.active ?? 0,
    completed: row?.completed ?? 0,
    withReminders: row?.with_reminders ?? 0,
  };
}

export interface SaveTodoInput {
  title: string;
  description?: string;
  priority?: TodoPriority;
  colorTag?: NoteColorTag;
  reminderAt: number | null;
  escalationDelaySec?: number;
  repeatRule?: TodoRepeatRule;
}

export async function createTodo(
  db: SQLiteDatabase,
  input: SaveTodoInput
): Promise<Todo> {
  const now = Date.now();
  const remoteId = generateUuid();
  const title = input.title.trim();
  const description = (input.description ?? '').trim();
  const priority = input.priority ?? 'medium';
  const colorTag = input.colorTag ?? 'none';
  const reminderAt = input.reminderAt;
  const escalationDelaySec =
    input.escalationDelaySec ?? DEFAULT_ESCALATION_DELAY_SEC;
  const repeatRule = input.repeatRule ?? 'none';
  const reminderState: ReminderState = reminderAt !== null ? 'scheduled' : 'none';

  const result = await db.runAsync(
    `INSERT INTO todos (
       remote_id, title, description, is_completed, priority, color_tag,
       reminder_at, escalation_delay_sec, repeat_rule, reminder_state,
       reminding_started_at, snooze_count, created_at, updated_at, sync_status
     ) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, 'pending')`,
    remoteId,
    title,
    description,
    priority,
    colorTag,
    reminderAt,
    escalationDelaySec,
    repeatRule,
    reminderState,
    now,
    now
  );

  const created = await getTodoById(db, result.lastInsertRowId);
  if (!created) {
    throw new Error('Failed to load newly created todo');
  }
  emitLocalDataChanged();
  return created;
}

export async function updateTodo(
  db: SQLiteDatabase,
  id: number,
  input: SaveTodoInput
): Promise<Todo | null> {
  const existing = await getTodoById(db, id);
  if (!existing) return null;

  const now = Date.now();
  const reminderAt = input.reminderAt;
  const reminderChanged = existing.reminderAt !== reminderAt;
  let nextState: ReminderState = existing.reminderState;
  let nextRemindingStartedAt = existing.remindingStartedAt;
  let nextSnoozeCount = existing.snoozeCount;

  if (reminderAt === null) {
    nextState = 'none';
    nextRemindingStartedAt = null;
    nextSnoozeCount = 0;
  } else if (
    reminderChanged ||
    existing.reminderState === 'none' ||
    existing.reminderState === 'acknowledged'
  ) {
    nextState = 'scheduled';
    nextRemindingStartedAt = null;
    if (reminderChanged) nextSnoozeCount = 0;
  }

  await db.runAsync(
    `UPDATE todos
     SET title = ?,
         description = ?,
         priority = ?,
         color_tag = ?,
         reminder_at = ?,
         escalation_delay_sec = ?,
         repeat_rule = ?,
         reminder_state = ?,
         reminding_started_at = ?,
         snooze_count = ?,
         updated_at = ?,
         sync_status = 'pending'
     WHERE id = ?`,
    input.title.trim(),
    (input.description ?? '').trim(),
    input.priority ?? 'medium',
    input.colorTag ?? 'none',
    reminderAt,
    input.escalationDelaySec ?? existing.escalationDelaySec,
    input.repeatRule ?? existing.repeatRule,
    nextState,
    nextRemindingStartedAt,
    nextSnoozeCount,
    now,
    id
  );

  emitLocalDataChanged();
  return getTodoById(db, id);
}

export async function setTodoNotificationIds(
  db: SQLiteDatabase,
  id: number,
  reminderNotificationId: string | null,
  alarmNotificationId: string | null
): Promise<void> {
  await db.runAsync(
    `UPDATE todos
     SET reminder_notification_id = ?, alarm_notification_id = ?
     WHERE id = ?`,
    reminderNotificationId,
    alarmNotificationId,
    id
  );
}

export async function markTodoReminding(
  db: SQLiteDatabase,
  id: number,
  startedAt: number
): Promise<Todo | null> {
  await db.runAsync(
    `UPDATE todos
     SET reminder_state = 'reminding',
         reminding_started_at = COALESCE(reminding_started_at, ?),
         updated_at = ?,
         sync_status = 'pending'
     WHERE id = ? AND is_completed = 0 AND reminder_state = 'scheduled'`,
    startedAt,
    Date.now(),
    id
  );
  emitLocalDataChanged();
  return getTodoById(db, id);
}

export async function markTodoAlarming(
  db: SQLiteDatabase,
  id: number
): Promise<Todo | null> {
  await db.runAsync(
    `UPDATE todos
     SET reminder_state = 'alarming',
         updated_at = ?,
         sync_status = 'pending'
     WHERE id = ? AND is_completed = 0 AND reminder_state IN ('scheduled', 'reminding')`,
    Date.now(),
    id
  );
  emitLocalDataChanged();
  return getTodoById(db, id);
}

export async function acknowledgeTodoReminder(
  db: SQLiteDatabase,
  id: number,
  markCompleted: boolean
): Promise<Todo | null> {
  const existing = await getTodoById(db, id);
  if (!existing) return null;

  const now = Date.now();
  if (markCompleted && existing.repeatRule !== 'none' && existing.reminderAt !== null) {
    const nextReminderAt = computeNextOccurrence(existing.reminderAt, existing.repeatRule);
    await db.runAsync(
      `UPDATE todos
       SET reminder_at = ?,
           reminder_state = 'scheduled',
           reminding_started_at = NULL,
           snooze_count = 0,
           reminder_notification_id = NULL,
           alarm_notification_id = NULL,
           updated_at = ?,
           sync_status = 'pending'
       WHERE id = ?`,
      nextReminderAt,
      now,
      id
    );
    emitLocalDataChanged();
    return getTodoById(db, id);
  }

  await db.runAsync(
    `UPDATE todos
     SET is_completed = CASE WHEN ? = 1 THEN 1 ELSE is_completed END,
         completed_at = CASE WHEN ? = 1 THEN ? ELSE completed_at END,
         reminder_state = 'acknowledged',
         reminding_started_at = NULL,
         reminder_notification_id = NULL,
         alarm_notification_id = NULL,
         updated_at = ?,
         sync_status = 'pending'
     WHERE id = ?`,
    markCompleted ? 1 : 0,
    markCompleted ? 1 : 0,
    now,
    now,
    id
  );

  emitLocalDataChanged();
  return getTodoById(db, id);
}

export async function extendTodoReminderDb(
  db: SQLiteDatabase,
  id: number,
  nextReminderAt: number
): Promise<Todo | null> {
  const now = Date.now();
  await db.runAsync(
    `UPDATE todos
     SET reminder_at = ?,
         reminder_state = 'scheduled',
         reminding_started_at = NULL,
         snooze_count = snooze_count + 1,
         reminder_notification_id = NULL,
         alarm_notification_id = NULL,
         updated_at = ?,
         sync_status = 'pending'
     WHERE id = ?`,
    nextReminderAt,
    now,
    id
  );
  emitLocalDataChanged();
  return getTodoById(db, id);
}

export async function toggleTodoCompleted(
  db: SQLiteDatabase,
  id: number,
  completed: boolean
): Promise<{ todo: Todo | null; rescheduledNext: boolean }> {
  const existing = await getTodoById(db, id);
  if (!existing) return { todo: null, rescheduledNext: false };

  const now = Date.now();

  if (completed && existing.repeatRule !== 'none' && existing.reminderAt !== null) {
    const nextAt = computeNextOccurrence(existing.reminderAt, existing.repeatRule);
    await db.runAsync(
      `UPDATE todos
       SET reminder_at = ?,
           reminder_state = 'scheduled',
           reminding_started_at = NULL,
           snooze_count = 0,
           reminder_notification_id = NULL,
           alarm_notification_id = NULL,
           updated_at = ?,
           sync_status = 'pending'
       WHERE id = ?`,
      nextAt,
      now,
      id
    );
    emitLocalDataChanged();
    return { todo: await getTodoById(db, id), rescheduledNext: true };
  }

  const nextReminderState: ReminderState =
    completed && existing.reminderState !== 'none'
      ? 'acknowledged'
      : !completed && existing.reminderAt !== null && existing.reminderAt > now
        ? 'scheduled'
        : existing.reminderState;

  await db.runAsync(
    `UPDATE todos
     SET is_completed = ?,
         completed_at = ?,
         reminder_state = ?,
         reminding_started_at = NULL,
         updated_at = ?,
         sync_status = 'pending'
     WHERE id = ?`,
    completed ? 1 : 0,
    completed ? now : null,
    nextReminderState,
    now,
    id
  );

  emitLocalDataChanged();
  return { todo: await getTodoById(db, id), rescheduledNext: false };
}

export async function deleteTodo(db: SQLiteDatabase, id: number): Promise<void> {
  const now = Date.now();
  await db.runAsync(
    `UPDATE todos
     SET sync_status = 'deleted',
         deleted_at = ?,
         updated_at = ?,
         reminder_notification_id = NULL,
         alarm_notification_id = NULL
     WHERE id = ?`,
    now,
    now,
    id
  );
  emitLocalDataChanged();
}

export async function getPendingTodosForSync(
  db: SQLiteDatabase
): Promise<Todo[]> {
  const rows = await db.getAllAsync<TodoRow>(
    "SELECT * FROM todos WHERE COALESCE(sync_status, 'pending') IN ('pending', 'deleted')"
  );
  return rows.map(mapRowToTodo);
}

export async function markTodoSynced(
  db: SQLiteDatabase,
  id: number,
  syncedAt: number
): Promise<void> {
  await db.runAsync(
    `UPDATE todos
     SET sync_status = 'synced', last_synced_at = ?
     WHERE id = ?`,
    syncedAt,
    id
  );
}

export async function purgeTodoById(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM todos WHERE id = ?', id);
}

export async function upsertTodoFromRemote(
  db: SQLiteDatabase,
  remote: {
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
    createdAt: number;
    updatedAt: number;
    completedAt: number | null;
    syncedAt: number;
  }
): Promise<Todo> {
  const existing = await getTodoByRemoteId(db, remote.remoteId);

  if (existing) {
    await db.runAsync(
      `UPDATE todos
       SET title = ?,
           description = ?,
           is_completed = ?,
           priority = ?,
           color_tag = ?,
           reminder_at = ?,
           escalation_delay_sec = ?,
           repeat_rule = ?,
           reminder_state = ?,
           reminding_started_at = ?,
           snooze_count = ?,
           created_at = ?,
           updated_at = ?,
           completed_at = ?,
           deleted_at = NULL,
           sync_status = 'synced',
           last_synced_at = ?
       WHERE id = ?`,
      remote.title,
      remote.description,
      remote.isCompleted ? 1 : 0,
      remote.priority,
      remote.colorTag,
      remote.reminderAt,
      remote.escalationDelaySec,
      remote.repeatRule,
      remote.reminderState,
      remote.remindingStartedAt,
      remote.snoozeCount,
      remote.createdAt,
      remote.updatedAt,
      remote.completedAt,
      remote.syncedAt,
      existing.id
    );
    return (await getTodoByRemoteId(db, remote.remoteId))!;
  }

  await db.runAsync(
    `INSERT INTO todos (
       remote_id, title, description, is_completed, priority, color_tag,
       reminder_at, escalation_delay_sec, repeat_rule, reminder_state,
       reminding_started_at, snooze_count, created_at, updated_at, completed_at,
       deleted_at, sync_status, last_synced_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'synced', ?)`,
    remote.remoteId,
    remote.title,
    remote.description,
    remote.isCompleted ? 1 : 0,
    remote.priority,
    remote.colorTag,
    remote.reminderAt,
    remote.escalationDelaySec,
    remote.repeatRule,
    remote.reminderState,
    remote.remindingStartedAt,
    remote.snoozeCount,
    remote.createdAt,
    remote.updatedAt,
    remote.completedAt,
    remote.syncedAt
  );
  return (await getTodoByRemoteId(db, remote.remoteId))!;
}
