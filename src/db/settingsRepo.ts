import type { SQLiteDatabase } from 'expo-sqlite';
import type { FontFamilyId, ThemeMode } from '@/types/note';
import { DEFAULT_PASSCODE } from './database';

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

export async function getStoredPasscode(db: SQLiteDatabase): Promise<string> {
  const value = await getSetting(db, 'passcode');
  if (!value) {
    await setSetting(db, 'passcode', DEFAULT_PASSCODE);
    return DEFAULT_PASSCODE;
  }
  return value;
}

export async function verifyPasscode(
  db: SQLiteDatabase,
  candidate: string
): Promise<boolean> {
  const stored = await getStoredPasscode(db);
  return candidate === stored;
}

export async function updatePasscode(
  db: SQLiteDatabase,
  newPin: string
): Promise<void> {
  await setSetting(db, 'passcode', newPin);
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
}

export async function getEditorDefaults(db: SQLiteDatabase): Promise<{
  fontFamily: FontFamilyId;
  fontSize: number;
}> {
  const fontRaw = await getSetting(db, 'default_font_family');
  const sizeRaw = await getSetting(db, 'default_font_size');

  const validFonts: FontFamilyId[] = ['system', 'inter', 'lora', 'mono', 'caveat'];
  const fontFamily: FontFamilyId = validFonts.includes(fontRaw as FontFamilyId)
    ? (fontRaw as FontFamilyId)
    : 'system';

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
}
