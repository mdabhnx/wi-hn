import type { SQLiteDatabase } from 'expo-sqlite';
import type { NoteBlock } from '@/types/note';
import { blocksToPlainText } from '@/utils/blocks';

export const DATABASE_NAME = 'wihn_notes.db';
export const DEFAULT_PASSCODE = '255241';

const WELCOME_BLOCKS: NoteBlock[] = [
  {
    id: 'welcome_1',
    type: 'paragraph',
    text: 'Welcome to Wihn Notes — your private, offline-first notebook secured with a local PIN and backed by SQLite.',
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
    text: 'Switch fonts between Default, Inter, Lora Serif, JetBrains Mono, and Handwritten.',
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
  const DATABASE_VERSION = 1;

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
        'Welcome to Wihn Notes',
        JSON.stringify(WELCOME_BLOCKS),
        plainText,
        'system',
        17,
        1,
        'amber',
        now,
        now
      );
      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        'seeded_welcome_note',
        '1'
      );
    }

    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
  }
}
