import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  FontFamilyId,
  Note,
  NoteBlock,
  NoteColorTag,
  NoteRow,
} from '@/types/note';
import { deleteAudioFileSafely } from '@/utils/audioFiles';
import {
  blocksToPlainText,
  createEmptyBlock,
  parseBlocksJson,
} from '@/utils/blocks';

function mapRowToNote(row: NoteRow): Note {
  const validFonts: FontFamilyId[] = ['system', 'inter', 'lora', 'mono', 'caveat'];
  const fontFamily: FontFamilyId = validFonts.includes(row.font_family as FontFamilyId)
    ? (row.font_family as FontFamilyId)
    : 'system';

  const validTags: NoteColorTag[] = ['none', 'teal', 'green', 'mint', 'sky', 'violet'];
  const normalizedTag =
    row.color_tag === 'amber'
      ? 'teal'
      : row.color_tag === 'sage'
        ? 'green'
        : row.color_tag;
  const colorTag: NoteColorTag = validTags.includes(normalizedTag as NoteColorTag)
    ? (normalizedTag as NoteColorTag)
    : 'none';

  return {
    id: row.id,
    title: row.title,
    blocks: parseBlocksJson(row.blocks_json),
    plainText: row.plain_text,
    fontFamily,
    fontSize: row.font_size || 17,
    isPinned: row.is_pinned === 1,
    colorTag,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getAllNotes(
  db: SQLiteDatabase,
  searchQuery = ''
): Promise<Note[]> {
  const trimmed = searchQuery.trim();
  let rows: NoteRow[];

  if (trimmed.length > 0) {
    const pattern = `%${trimmed}%`;
    rows = await db.getAllAsync<NoteRow>(
      `SELECT * FROM notes
       WHERE title LIKE ? OR plain_text LIKE ?
       ORDER BY is_pinned DESC, updated_at DESC`,
      pattern,
      pattern
    );
  } else {
    rows = await db.getAllAsync<NoteRow>(
      'SELECT * FROM notes ORDER BY is_pinned DESC, updated_at DESC'
    );
  }

  return rows.map(mapRowToNote);
}

export async function getNoteById(
  db: SQLiteDatabase,
  id: number
): Promise<Note | null> {
  const row = await db.getFirstAsync<NoteRow>(
    'SELECT * FROM notes WHERE id = ?',
    id
  );
  return row ? mapRowToNote(row) : null;
}

export async function createNote(
  db: SQLiteDatabase,
  options?: {
    title?: string;
    blocks?: NoteBlock[];
    fontFamily?: FontFamilyId;
    fontSize?: number;
    colorTag?: NoteColorTag;
  }
): Promise<Note> {
  const now = Date.now();
  const blocks = options?.blocks?.length ? options.blocks : [createEmptyBlock()];
  const title = options?.title ?? '';
  const fontFamily = options?.fontFamily ?? 'system';
  const fontSize = options?.fontSize ?? 17;
  const colorTag = options?.colorTag ?? 'none';
  const plainText = blocksToPlainText(blocks);

  const result = await db.runAsync(
    `INSERT INTO notes (title, blocks_json, plain_text, font_family, font_size, is_pinned, color_tag, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    title,
    JSON.stringify(blocks),
    plainText,
    fontFamily,
    fontSize,
    colorTag,
    now,
    now
  );

  return {
    id: result.lastInsertRowId,
    title,
    blocks,
    plainText,
    fontFamily,
    fontSize,
    isPinned: false,
    colorTag,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateNote(
  db: SQLiteDatabase,
  id: number,
  patch: {
    title?: string;
    blocks?: NoteBlock[];
    fontFamily?: FontFamilyId;
    fontSize?: number;
    isPinned?: boolean;
    colorTag?: NoteColorTag;
  }
): Promise<void> {
  const existing = await getNoteById(db, id);
  if (!existing) return;

  const title = patch.title !== undefined ? patch.title : existing.title;
  const blocks = patch.blocks !== undefined ? patch.blocks : existing.blocks;
  const fontFamily =
    patch.fontFamily !== undefined ? patch.fontFamily : existing.fontFamily;
  const fontSize = patch.fontSize !== undefined ? patch.fontSize : existing.fontSize;
  const isPinned = patch.isPinned !== undefined ? patch.isPinned : existing.isPinned;
  const colorTag = patch.colorTag !== undefined ? patch.colorTag : existing.colorTag;
  const plainText = blocksToPlainText(blocks);
  const now = Date.now();

  await db.runAsync(
    `UPDATE notes
     SET title = ?, blocks_json = ?, plain_text = ?, font_family = ?, font_size = ?, is_pinned = ?, color_tag = ?, updated_at = ?
     WHERE id = ?`,
    title,
    JSON.stringify(blocks),
    plainText,
    fontFamily,
    fontSize,
    isPinned ? 1 : 0,
    colorTag,
    now,
    id
  );
}

export async function deleteNote(db: SQLiteDatabase, id: number): Promise<void> {
  const existing = await getNoteById(db, id);
  if (existing) {
    for (const block of existing.blocks) {
      if (block.type === 'audio' && block.audioUri) {
        deleteAudioFileSafely(block.audioUri);
      }
      if (block.type === 'image' && block.imageUri) {
        deleteAudioFileSafely(block.imageUri);
      }
    }
  }
  await db.runAsync('DELETE FROM notes WHERE id = ?', id);
}

export async function togglePinNote(
  db: SQLiteDatabase,
  id: number,
  isPinned: boolean
): Promise<void> {
  await db.runAsync(
    'UPDATE notes SET is_pinned = ? WHERE id = ?',
    isPinned ? 1 : 0,
    id
  );
}

export async function getNotesCount(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM notes'
  );
  return row?.count ?? 0;
}
