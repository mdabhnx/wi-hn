import type { SQLiteDatabase } from 'expo-sqlite';
import { normalizeFontFamily } from '@/theme/fonts';
import type {
  FontFamilyId,
  Note,
  NoteBlock,
  NoteColorTag,
  NoteRow,
  SyncStatus,
} from '@/types/note';
import { deleteAudioFileSafely } from '@/utils/audioFiles';
import {
  blocksToPlainText,
  createEmptyBlock,
  parseBlocksJson,
} from '@/utils/blocks';
import { emitLocalDataChanged } from '@/utils/syncEvents';
import { generateUuid } from '@/utils/uuid';

const ACTIVE_NOTE_FILTER =
  "deleted_at IS NULL AND COALESCE(sync_status, 'pending') != 'deleted'";

function normalizeSyncStatus(raw: string | null): SyncStatus {
  if (raw === 'synced' || raw === 'deleted') return raw;
  return 'pending';
}

function mapRowToNote(row: NoteRow): Note {
  const fontFamily = normalizeFontFamily(row.font_family);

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
    remoteId: row.remote_id ?? generateUuid(),
    title: row.title,
    blocks: parseBlocksJson(row.blocks_json),
    plainText: row.plain_text,
    fontFamily,
    fontSize: row.font_size || 17,
    isPinned: row.is_pinned === 1,
    colorTag,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
    syncStatus: normalizeSyncStatus(row.sync_status),
    lastSyncedAt: row.last_synced_at ?? null,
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
       WHERE ${ACTIVE_NOTE_FILTER}
         AND (title LIKE ? OR plain_text LIKE ?)
       ORDER BY is_pinned DESC, updated_at DESC`,
      pattern,
      pattern
    );
  } else {
    rows = await db.getAllAsync<NoteRow>(
      `SELECT * FROM notes
       WHERE ${ACTIVE_NOTE_FILTER}
       ORDER BY is_pinned DESC, updated_at DESC`
    );
  }

  return rows.map(mapRowToNote);
}

export async function getNoteById(
  db: SQLiteDatabase,
  id: number
): Promise<Note | null> {
  const row = await db.getFirstAsync<NoteRow>(
    `SELECT * FROM notes WHERE id = ? AND ${ACTIVE_NOTE_FILTER}`,
    id
  );
  return row ? mapRowToNote(row) : null;
}

export async function getNoteByRemoteId(
  db: SQLiteDatabase,
  remoteId: string
): Promise<Note | null> {
  const row = await db.getFirstAsync<NoteRow>(
    'SELECT * FROM notes WHERE remote_id = ?',
    remoteId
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
  const remoteId = generateUuid();
  const blocks = options?.blocks?.length ? options.blocks : [createEmptyBlock()];
  const title = options?.title ?? '';
  const fontFamily = options?.fontFamily ?? 'system';
  const fontSize = options?.fontSize ?? 17;
  const colorTag = options?.colorTag ?? 'none';
  const plainText = blocksToPlainText(blocks);

  const result = await db.runAsync(
    `INSERT INTO notes (
       remote_id, title, blocks_json, plain_text, font_family, font_size,
       is_pinned, color_tag, created_at, updated_at, sync_status
     ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'pending')`,
    remoteId,
    title,
    JSON.stringify(blocks),
    plainText,
    fontFamily,
    fontSize,
    colorTag,
    now,
    now
  );

  emitLocalDataChanged();

  return {
    id: result.lastInsertRowId,
    remoteId,
    title,
    blocks,
    plainText,
    fontFamily,
    fontSize,
    isPinned: false,
    colorTag,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'pending',
    lastSyncedAt: null,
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
  const existingMediaById = new Map(
    existing.blocks
      .filter((b) => Boolean(b.mediaStoragePath))
      .map((b) => [b.id, b.mediaStoragePath!])
  );
  const blocks =
    patch.blocks !== undefined
      ? patch.blocks.map((b) =>
          !b.mediaStoragePath && existingMediaById.has(b.id)
            ? { ...b, mediaStoragePath: existingMediaById.get(b.id) }
            : b
        )
      : existing.blocks;
  const fontFamily =
    patch.fontFamily !== undefined ? patch.fontFamily : existing.fontFamily;
  const fontSize = patch.fontSize !== undefined ? patch.fontSize : existing.fontSize;
  const isPinned = patch.isPinned !== undefined ? patch.isPinned : existing.isPinned;
  const colorTag = patch.colorTag !== undefined ? patch.colorTag : existing.colorTag;
  const plainText = blocksToPlainText(blocks);
  const now = Date.now();

  await db.runAsync(
    `UPDATE notes
     SET title = ?, blocks_json = ?, plain_text = ?, font_family = ?, font_size = ?,
         is_pinned = ?, color_tag = ?, updated_at = ?, sync_status = 'pending'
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

  emitLocalDataChanged();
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
  const now = Date.now();
  await db.runAsync(
    `UPDATE notes
     SET sync_status = 'deleted', deleted_at = ?, updated_at = ?
     WHERE id = ?`,
    now,
    now,
    id
  );
  emitLocalDataChanged();
}

export async function togglePinNote(
  db: SQLiteDatabase,
  id: number,
  isPinned: boolean
): Promise<void> {
  await db.runAsync(
    `UPDATE notes
     SET is_pinned = ?, updated_at = ?, sync_status = 'pending'
     WHERE id = ?`,
    isPinned ? 1 : 0,
    Date.now(),
    id
  );
  emitLocalDataChanged();
}

export async function getNotesCount(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM notes WHERE ${ACTIVE_NOTE_FILTER}`
  );
  return row?.count ?? 0;
}

export async function getPendingNotesForSync(
  db: SQLiteDatabase
): Promise<Note[]> {
  const rows = await db.getAllAsync<NoteRow>(
    "SELECT * FROM notes WHERE COALESCE(sync_status, 'pending') IN ('pending', 'deleted')"
  );
  return rows.map(mapRowToNote);
}

export async function getAllSyncedNotes(db: SQLiteDatabase): Promise<Note[]> {
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT * FROM notes WHERE ${ACTIVE_NOTE_FILTER}`
  );
  return rows.map(mapRowToNote);
}

export async function markNoteSynced(
  db: SQLiteDatabase,
  id: number,
  syncedAt: number,
  updatedBlocks?: NoteBlock[]
): Promise<void> {
  if (updatedBlocks) {
    await db.runAsync(
      `UPDATE notes
       SET blocks_json = ?, sync_status = 'synced', last_synced_at = ?
       WHERE id = ?`,
      JSON.stringify(updatedBlocks),
      syncedAt,
      id
    );
  } else {
    await db.runAsync(
      `UPDATE notes
       SET sync_status = 'synced', last_synced_at = ?
       WHERE id = ?`,
      syncedAt,
      id
    );
  }
}

export async function updateLocalNoteBlocksOnly(
  db: SQLiteDatabase,
  id: number,
  blocks: NoteBlock[]
): Promise<void> {
  await db.runAsync(
    'UPDATE notes SET blocks_json = ? WHERE id = ?',
    JSON.stringify(blocks),
    id
  );
}

export async function purgeNoteById(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM notes WHERE id = ?', id);
}

export async function upsertNoteFromRemote(
  db: SQLiteDatabase,
  remote: {
    remoteId: string;
    title: string;
    blocks: NoteBlock[];
    plainText: string;
    fontFamily: FontFamilyId;
    fontSize: number;
    isPinned: boolean;
    colorTag: NoteColorTag;
    createdAt: number;
    updatedAt: number;
    syncedAt: number;
  }
): Promise<Note> {
  const existing = await getNoteByRemoteId(db, remote.remoteId);
  const blocksJson = JSON.stringify(remote.blocks);

  if (existing) {
    await db.runAsync(
      `UPDATE notes
       SET title = ?, blocks_json = ?, plain_text = ?, font_family = ?, font_size = ?,
           is_pinned = ?, color_tag = ?, created_at = ?, updated_at = ?,
           deleted_at = NULL, sync_status = 'synced', last_synced_at = ?
       WHERE id = ?`,
      remote.title,
      blocksJson,
      remote.plainText,
      remote.fontFamily,
      remote.fontSize,
      remote.isPinned ? 1 : 0,
      remote.colorTag,
      remote.createdAt,
      remote.updatedAt,
      remote.syncedAt,
      existing.id
    );
    return (await getNoteByRemoteId(db, remote.remoteId))!;
  }

  await db.runAsync(
    `INSERT INTO notes (
       remote_id, title, blocks_json, plain_text, font_family, font_size,
       is_pinned, color_tag, created_at, updated_at, deleted_at, sync_status, last_synced_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'synced', ?)`,
    remote.remoteId,
    remote.title,
    blocksJson,
    remote.plainText,
    remote.fontFamily,
    remote.fontSize,
    remote.isPinned ? 1 : 0,
    remote.colorTag,
    remote.createdAt,
    remote.updatedAt,
    remote.syncedAt
  );
  return (await getNoteByRemoteId(db, remote.remoteId))!;
}
