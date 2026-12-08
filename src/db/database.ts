import type { SQLiteDatabase } from 'expo-sqlite';
import type { NoteBlock } from '@/types/note';
import { blocksToPlainText } from '@/utils/blocks';
import { generateUuid } from '@/utils/uuid';

export const DATABASE_NAME = 'wihn_notes.db';
export const DEFAULT_PASSCODE = '255241';
export const DEFAULT_ESCALATION_DELAY_SEC = 120;

const WELCOME_BLOCKS: NoteBlock[] = [
  {
    id: 'welcome_1',
    type: 'paragraph',
    text: 'Welcome to WI@HN — your private, offline-first notebook secured with a local PIN and backed by SQLite.',
  },
  {
    id: 'welcome_2',
    type: 'quote',
    text: 'Good notes capture a thought in seconds and stay effortless to read years later.',
    italic: true,
  },
  {
    id: 'welcome_3',
    type: 'h2',
    text: 'What you can style in the editor',
    bold: true,
  },
  {
    id: 'welcome_4',
    type: 'bullet',
    text: 'Switch fonts between Default, Inter, Lora, Mono, Hand, Lexend Deca, and Livvic.',
  },
  {
    id: 'welcome_5',
    type: 'bullet',
    text: 'Adjust font size, toggle Bold, Italic, Underline, Strikethrough, and Highlights.',
  },
  {
    id: 'welcome_6',
    type: 'checklist',
    text: 'Try tapping the Aa button below to change typography',
    checked: false,
  },
  {
    id: 'welcome_7',
    type: 'checklist',
    text: 'Explore Light & Dark mode inside Settings',
    checked: true,
  },
];

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  const DATABASE_VERSION = 4;

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  const versionRow = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version'
  );
  const currentDbVersion = versionRow?.user_version ?? 0;

  if (currentDbVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL DEFAULT '',
        blocks_json TEXT NOT NULL,
        plain_text TEXT NOT NULL DEFAULT '',
        font_family TEXT NOT NULL DEFAULT 'system',
        font_size INTEGER NOT NULL DEFAULT 17,
        is_pinned INTEGER NOT NULL DEFAULT 0,
        color_tag TEXT NOT NULL DEFAULT 'none',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes (is_pinned DESC, updated_at DESC);
    `);

    // Seed default passcode (255241) and preferences in SQLite
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'passcode',
      DEFAULT_PASSCODE
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'theme_mode',
      'light'
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'default_font_family',
      'system'
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'default_font_size',
      '17'
    );

    const seededRow = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      'seeded_welcome_note'
    );

    if (!seededRow) {
      const now = Date.now();
      const plainText = blocksToPlainText(WELCOME_BLOCKS);
      await db.runAsync(
        `INSERT INTO notes (title, blocks_json, plain_text, font_family, font_size, is_pinned, color_tag, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        'Welcome to WI@HN',
        JSON.stringify(WELCOME_BLOCKS),
        plainText,
        'system',
        17,
        1,
        'teal',
        now,
        now
      );
      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        'seeded_welcome_note',
        '1'
      );
    }
  }

  if (currentDbVersion < 2) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS todos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_completed INTEGER NOT NULL DEFAULT 0,
        priority TEXT NOT NULL DEFAULT 'medium',
        color_tag TEXT NOT NULL DEFAULT 'none',
        reminder_at INTEGER,
        escalation_delay_sec INTEGER NOT NULL DEFAULT 120,
        repeat_rule TEXT NOT NULL DEFAULT 'none',
        reminder_state TEXT NOT NULL DEFAULT 'none',
        reminding_started_at INTEGER,
        snooze_count INTEGER NOT NULL DEFAULT 0,
        reminder_notification_id TEXT,
        alarm_notification_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        completed_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_todos_active ON todos (is_completed ASC, reminder_at ASC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_todos_reminder_state ON todos (reminder_state, reminder_at);
    `);

    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'default_escalation_delay_sec',
      String(DEFAULT_ESCALATION_DELAY_SEC)
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'alarm_sound_enabled',
      '1'
    );
  }

  if (currentDbVersion < 3) {
    const noteCols = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(notes)'
    );
    const noteColNames = new Set(noteCols.map((c) => c.name));
    if (!noteColNames.has('remote_id')) {
      await db.execAsync('ALTER TABLE notes ADD COLUMN remote_id TEXT;');
    }
    if (!noteColNames.has('sync_status')) {
      await db.execAsync(
        "ALTER TABLE notes ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'pending';"
      );
    }
    if (!noteColNames.has('deleted_at')) {
      await db.execAsync('ALTER TABLE notes ADD COLUMN deleted_at INTEGER;');
    }
    if (!noteColNames.has('last_synced_at')) {
      await db.execAsync('ALTER TABLE notes ADD COLUMN last_synced_at INTEGER;');
    }

    const notesWithoutRemote = await db.getAllAsync<{ id: number }>(
      'SELECT id FROM notes WHERE remote_id IS NULL'
    );
    for (const row of notesWithoutRemote) {
      await db.runAsync(
        'UPDATE notes SET remote_id = ? WHERE id = ?',
        generateUuid(),
        row.id
      );
    }

    const todoCols = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(todos)'
    );
    const todoColNames = new Set(todoCols.map((c) => c.name));
    if (!todoColNames.has('remote_id')) {
      await db.execAsync('ALTER TABLE todos ADD COLUMN remote_id TEXT;');
    }
    if (!todoColNames.has('sync_status')) {
      await db.execAsync(
        "ALTER TABLE todos ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'pending';"
      );
    }
    if (!todoColNames.has('deleted_at')) {
      await db.execAsync('ALTER TABLE todos ADD COLUMN deleted_at INTEGER;');
    }
    if (!todoColNames.has('last_synced_at')) {
      await db.execAsync('ALTER TABLE todos ADD COLUMN last_synced_at INTEGER;');
    }

    const todosWithoutRemote = await db.getAllAsync<{ id: number }>(
      'SELECT id FROM todos WHERE remote_id IS NULL'
    );
    for (const row of todosWithoutRemote) {
      await db.runAsync(
        'UPDATE todos SET remote_id = ? WHERE id = ?',
        generateUuid(),
        row.id
      );
    }

    await db.execAsync(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_remote_id ON notes (remote_id);
      CREATE INDEX IF NOT EXISTS idx_notes_sync_status ON notes (sync_status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_todos_remote_id ON todos (remote_id);
      CREATE INDEX IF NOT EXISTS idx_todos_sync_status ON todos (sync_status);
    `);

    const existingPasscodeRow = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      'passcode'
    );
    const hadCustomPasscode =
      currentDbVersion > 0 &&
      Boolean(existingPasscodeRow?.value) &&
      existingPasscodeRow?.value !== DEFAULT_PASSCODE;

    if (!hadCustomPasscode) {
      await db.runAsync('DELETE FROM app_settings WHERE key = ?', 'passcode');
    }

    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'passcode_enabled',
      hadCustomPasscode ? '1' : '0'
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'passcode_prompted',
      hadCustomPasscode ? '1' : '0'
    );
    await db.runAsync(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
      'settings_updated_at',
      '0'
    );
  }

  if (currentDbVersion < 4) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS alarms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label TEXT NOT NULL DEFAULT '',
        hour INTEGER NOT NULL,
        minute INTEGER NOT NULL,
        repeat_days_json TEXT NOT NULL DEFAULT '[]',
        is_enabled INTEGER NOT NULL DEFAULT 1,
        is_critical INTEGER NOT NULL DEFAULT 0,
        puzzle_type TEXT NOT NULL DEFAULT 'math',
        puzzle_difficulty TEXT NOT NULL DEFAULT 'medium',
        critical_snooze TEXT NOT NULL DEFAULT 'none',
        sound_id TEXT NOT NULL DEFAULT 'classic',
        custom_sound_uri TEXT,
        custom_sound_name TEXT,
        vibrate INTEGER NOT NULL DEFAULT 1,
        gradual_volume INTEGER NOT NULL DEFAULT 1,
        snooze_minutes INTEGER NOT NULL DEFAULT 5,
        next_trigger_at INTEGER,
        alarm_state TEXT NOT NULL DEFAULT 'scheduled',
        snooze_until INTEGER,
        snooze_count INTEGER NOT NULL DEFAULT 0,
        notification_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_alarms_enabled_next
        ON alarms (is_enabled DESC, hour ASC, minute ASC);
    `);
  }

  if (currentDbVersion < DATABASE_VERSION) {
    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
  }
}
