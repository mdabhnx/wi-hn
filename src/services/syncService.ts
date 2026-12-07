import type { SQLiteDatabase } from 'expo-sqlite';
import { getSupabaseClient, SUPABASE_MEDIA_BUCKET } from '@/lib/supabase';
import {
  getNoteByRemoteId,
  getPendingNotesForSync,
  markNoteSynced,
  purgeNoteById,
  updateLocalNoteBlocksOnly,
  upsertNoteFromRemote,
} from '@/db/notesRepo';
import {
  applyRemoteSettings,
  getSyncableSettings,
  setLastSyncAt,
} from '@/db/settingsRepo';
import {
  getPendingTodosForSync,
  getTodoByRemoteId,
  markTodoSynced,
  purgeTodoById,
  setTodoNotificationIds,
  upsertTodoFromRemote,
} from '@/db/todosRepo';
import { normalizeFontFamily } from '@/theme/fonts';
import type {
  Note,
  NoteBlock,
  NoteColorTag,
} from '@/types/note';
import type {
  ReminderState,
  TodoPriority,
  TodoRepeatRule,
} from '@/types/todo';
import {
  deleteAudioFileSafely,
  fileExistsLocally,
  inferMediaInfo,
  readMediaBytesAsync,
  writeDownloadedMediaAsync,
} from '@/utils/audioFiles';
import { blocksToPlainText } from '@/utils/blocks';
import {
  cancelTodoNotifications,
  scheduleTodoNotifications,
} from '@/utils/notifications';

export interface SyncRunResult {
  ok: boolean;
  error?: string;
  pushedCount: number;
  pulledCount: number;
  settingsUpdated: boolean;
  syncedAt: number;
}

interface RemoteNoteRow {
  id: string;
  user_id: string;
  title: string;
  blocks: NoteBlock[];
  plain_text: string;
  font_family: string;
  font_size: number;
  is_pinned: boolean;
  color_tag: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

interface RemoteTodoRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  is_completed: boolean;
  priority: string;
  color_tag: string;
  reminder_at: number | null;
  escalation_delay_sec: number;
  repeat_rule: string;
  reminder_state: string;
  reminding_started_at: number | null;
  snooze_count: number;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
  deleted_at: number | null;
}

interface RemoteUserSettingsRow {
  user_id: string;
  theme_mode: string;
  default_font_family: string;
  default_font_size: number;
  default_escalation_delay_sec: number;
  alarm_sound_enabled: boolean;
  updated_at: number;
}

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

function sanitizeColorTag(raw: string): NoteColorTag {
  return VALID_TAGS.includes(raw as NoteColorTag) ? (raw as NoteColorTag) : 'none';
}

function stripLocalMediaUris(blocks: NoteBlock[]): NoteBlock[] {
  return blocks.map((block) => {
    if (block.type === 'image') {
      const { imageUri: _localUri, autoRecord: _auto, ...rest } = block;
      return rest;
    }
    if (block.type === 'audio') {
      const { audioUri: _localUri, autoRecord: _auto, ...rest } = block;
      return rest;
    }
    const { autoRecord: _auto, ...rest } = block;
    return rest;
  });
}

async function prepareBlocksForPush(
  userId: string,
  note: Note
): Promise<{ localBlocks: NoteBlock[]; remoteBlocks: NoteBlock[]; blocksMutated: boolean }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  let blocksMutated = false;
  const localBlocks: NoteBlock[] = [];

  for (const block of note.blocks) {
    if (block.type === 'image' && block.imageUri && !block.mediaStoragePath) {
      if (fileExistsLocally(block.imageUri)) {
        const bytes = await readMediaBytesAsync(block.imageUri);
        if (!bytes) {
          throw new Error('Failed to read local image for upload.');
        }
        const { ext, contentType } = inferMediaInfo(block.imageUri, 'image');
        const storagePath = `${userId}/${note.remoteId}/${block.id}.${ext}`;
        const { error } = await supabase.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .upload(storagePath, bytes, { contentType, upsert: true });
        if (error) {
          throw new Error(`Image upload failed: ${error.message}`);
        }
        blocksMutated = true;
        localBlocks.push({ ...block, mediaStoragePath: storagePath });
        continue;
      }
    }

    if (block.type === 'audio' && block.audioUri && !block.mediaStoragePath) {
      if (fileExistsLocally(block.audioUri)) {
        const bytes = await readMediaBytesAsync(block.audioUri);
        if (!bytes) {
          throw new Error('Failed to read local voice recording for upload.');
        }
        const { ext, contentType } = inferMediaInfo(block.audioUri, 'audio');
        const storagePath = `${userId}/${note.remoteId}/${block.id}.${ext}`;
        const { error } = await supabase.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .upload(storagePath, bytes, { contentType, upsert: true });
        if (error) {
          throw new Error(`Audio upload failed: ${error.message}`);
        }
        blocksMutated = true;
        localBlocks.push({ ...block, mediaStoragePath: storagePath });
        continue;
      }
    }

    localBlocks.push(block);
  }

  return {
    localBlocks,
    remoteBlocks: stripLocalMediaUris(localBlocks),
    blocksMutated,
  };
}

async function hydrateBlocksFromRemote(
  remoteBlocks: NoteBlock[],
  existingLocalBlocks?: NoteBlock[]
): Promise<NoteBlock[]> {
  const supabase = getSupabaseClient();
  const existingById = new Map(
    (existingLocalBlocks ?? []).map((b) => [b.id, b])
  );

  const hydrated: NoteBlock[] = [];

  for (const block of remoteBlocks) {
    const existing = existingById.get(block.id);

    if (block.type === 'image' && block.mediaStoragePath) {
      if (
        existing?.mediaStoragePath === block.mediaStoragePath &&
        fileExistsLocally(existing.imageUri)
      ) {
        hydrated.push({ ...block, imageUri: existing.imageUri });
        continue;
      }

      if (supabase) {
        const { data, error } = await supabase.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .download(block.mediaStoragePath);
        if (!error && data) {
          const filename = block.mediaStoragePath.split('/').pop() ?? `${block.id}.jpg`;
          const localUri = await writeDownloadedMediaAsync('image', filename, data);
          if (localUri) {
            hydrated.push({ ...block, imageUri: localUri });
            continue;
          }
        }
      }
    }

    if (block.type === 'audio' && block.mediaStoragePath) {
      if (
        existing?.mediaStoragePath === block.mediaStoragePath &&
        fileExistsLocally(existing.audioUri)
      ) {
        hydrated.push({ ...block, audioUri: existing.audioUri });
        continue;
      }

      if (supabase) {
        const { data, error } = await supabase.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .download(block.mediaStoragePath);
        if (!error && data) {
          const filename = block.mediaStoragePath.split('/').pop() ?? `${block.id}.m4a`;
          const localUri = await writeDownloadedMediaAsync('audio', filename, data);
          if (localUri) {
            hydrated.push({ ...block, audioUri: localUri });
            continue;
          }
        }
      }
    }

    hydrated.push(block);
  }

  return hydrated;
}

function collectMediaPaths(blocks: NoteBlock[]): string[] {
  return blocks
    .map((b) => b.mediaStoragePath)
    .filter((p): p is string => Boolean(p));
}

function cleanupLocalNoteMedia(blocks: NoteBlock[]): void {
  for (const block of blocks) {
    if (block.type === 'image' && block.imageUri) {
      deleteAudioFileSafely(block.imageUri);
    }
    if (block.type === 'audio' && block.audioUri) {
      deleteAudioFileSafely(block.audioUri);
    }
  }
}

export async function runFullSync(
  db: SQLiteDatabase,
  userId: string
): Promise<SyncRunResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      error: 'Supabase is not configured.',
      pushedCount: 0,
      pulledCount: 0,
      settingsUpdated: false,
      syncedAt: Date.now(),
    };
  }

  const syncedAt = Date.now();
  let pushedCount = 0;
  let pulledCount = 0;
  let settingsUpdated = false;

  try {
    // 1. Push pending & deleted local notes
    const pendingNotes = await getPendingNotesForSync(db);
    for (const note of pendingNotes) {
      if (note.syncStatus === 'deleted') {
        const deletedAt = note.deletedAt ?? syncedAt;
        const { error } = await supabase.from('notes').upsert(
          {
            id: note.remoteId,
            user_id: userId,
            title: note.title,
            blocks: stripLocalMediaUris(note.blocks),
            plain_text: note.plainText,
            font_family: note.fontFamily,
            font_size: note.fontSize,
            is_pinned: note.isPinned,
            color_tag: note.colorTag,
            created_at: note.createdAt,
            updated_at: note.updatedAt,
            deleted_at: deletedAt,
          },
          { onConflict: 'id' }
        );
        if (error) {
          throw new Error(`Note delete sync failed: ${error.message}`);
        }
        const storagePaths = collectMediaPaths(note.blocks);
        if (storagePaths.length > 0) {
          await supabase.storage
            .from(SUPABASE_MEDIA_BUCKET)
            .remove(storagePaths)
            .catch(() => {});
        }
        await purgeNoteById(db, note.id);
        pushedCount += 1;
        continue;
      }

      const { localBlocks, remoteBlocks, blocksMutated } =
        await prepareBlocksForPush(userId, note);

      const { error } = await supabase.from('notes').upsert(
        {
          id: note.remoteId,
          user_id: userId,
          title: note.title,
          blocks: remoteBlocks,
          plain_text: blocksToPlainText(localBlocks),
          font_family: note.fontFamily,
          font_size: note.fontSize,
          is_pinned: note.isPinned,
          color_tag: note.colorTag,
          created_at: note.createdAt,
          updated_at: note.updatedAt,
          deleted_at: null,
        },
        { onConflict: 'id' }
      );
      if (error) {
        throw new Error(`Note sync failed: ${error.message}`);
      }

      await markNoteSynced(
        db,
        note.id,
        syncedAt,
        blocksMutated ? localBlocks : undefined
      );
      pushedCount += 1;
    }

    // 2. Push pending & deleted local todos
    const pendingTodos = await getPendingTodosForSync(db);
    for (const todo of pendingTodos) {
      if (todo.syncStatus === 'deleted') {
        const deletedAt = todo.deletedAt ?? syncedAt;
        const { error } = await supabase.from('todos').upsert(
          {
            id: todo.remoteId,
            user_id: userId,
            title: todo.title,
            description: todo.description,
            is_completed: todo.isCompleted,
            priority: todo.priority,
            color_tag: todo.colorTag,
            reminder_at: todo.reminderAt,
            escalation_delay_sec: todo.escalationDelaySec,
            repeat_rule: todo.repeatRule,
            reminder_state: todo.reminderState,
            reminding_started_at: todo.remindingStartedAt,
            snooze_count: todo.snoozeCount,
            created_at: todo.createdAt,
            updated_at: todo.updatedAt,
            completed_at: todo.completedAt,
            deleted_at: deletedAt,
          },
          { onConflict: 'id' }
        );
        if (error) {
          throw new Error(`Todo delete sync failed: ${error.message}`);
        }
        await purgeTodoById(db, todo.id);
        pushedCount += 1;
        continue;
      }

      const { error } = await supabase.from('todos').upsert(
        {
          id: todo.remoteId,
          user_id: userId,
          title: todo.title,
          description: todo.description,
          is_completed: todo.isCompleted,
          priority: todo.priority,
          color_tag: todo.colorTag,
          reminder_at: todo.reminderAt,
          escalation_delay_sec: todo.escalationDelaySec,
          repeat_rule: todo.repeatRule,
          reminder_state: todo.reminderState,
          reminding_started_at: todo.remindingStartedAt,
          snooze_count: todo.snoozeCount,
          created_at: todo.createdAt,
          updated_at: todo.updatedAt,
          completed_at: todo.completedAt,
          deleted_at: null,
        },
        { onConflict: 'id' }
      );
      if (error) {
        throw new Error(`Todo sync failed: ${error.message}`);
      }
      await markTodoSynced(db, todo.id, syncedAt);
      pushedCount += 1;
    }

    // 3. Pull notes from Supabase & hydrate missing media files
    const { data: remoteNotes, error: notesPullErr } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', userId);
    if (notesPullErr) {
      throw new Error(`Failed to fetch notes: ${notesPullErr.message}`);
    }

    for (const remote of (remoteNotes ?? []) as RemoteNoteRow[]) {
      const local = await getNoteByRemoteId(db, remote.id);

      if (remote.deleted_at !== null) {
        if (
          local &&
          (local.syncStatus !== 'pending' || remote.updated_at >= local.updatedAt)
        ) {
          cleanupLocalNoteMedia(local.blocks);
          await purgeNoteById(db, local.id);
          pulledCount += 1;
        }
        continue;
      }

      const remoteBlocks = Array.isArray(remote.blocks) ? remote.blocks : [];

      if (!local || remote.updated_at > local.updatedAt) {
        const hydratedBlocks = await hydrateBlocksFromRemote(
          remoteBlocks,
          local?.blocks
        );
        await upsertNoteFromRemote(db, {
          remoteId: remote.id,
          title: remote.title ?? '',
          blocks: hydratedBlocks,
          plainText: remote.plain_text ?? blocksToPlainText(hydratedBlocks),
          fontFamily: normalizeFontFamily(remote.font_family),
          fontSize: Number(remote.font_size) || 17,
          isPinned: Boolean(remote.is_pinned),
          colorTag: sanitizeColorTag(remote.color_tag),
          createdAt: Number(remote.created_at) || syncedAt,
          updatedAt: Number(remote.updated_at) || syncedAt,
          syncedAt,
        });
        pulledCount += 1;
      } else if (local.syncStatus === 'synced') {
        // Ensure local media files exist if cleared or partially restored
        const hasMissingLocalMedia = local.blocks.some(
          (b) =>
            ((b.type === 'image' && b.mediaStoragePath && !fileExistsLocally(b.imageUri)) ||
              (b.type === 'audio' && b.mediaStoragePath && !fileExistsLocally(b.audioUri)))
        );
        if (hasMissingLocalMedia) {
          const hydratedBlocks = await hydrateBlocksFromRemote(
            local.blocks,
            local.blocks
          );
          await updateLocalNoteBlocksOnly(db, local.id, hydratedBlocks);
          pulledCount += 1;
        }
      }
    }

    // 4. Pull todos from Supabase & reschedule local reminders
    const { data: remoteTodos, error: todosPullErr } = await supabase
      .from('todos')
      .select('*')
      .eq('user_id', userId);
    if (todosPullErr) {
      throw new Error(`Failed to fetch todos: ${todosPullErr.message}`);
    }

    for (const remote of (remoteTodos ?? []) as RemoteTodoRow[]) {
      const local = await getTodoByRemoteId(db, remote.id);

      if (remote.deleted_at !== null) {
        if (
          local &&
          (local.syncStatus !== 'pending' || remote.updated_at >= local.updatedAt)
        ) {
          await cancelTodoNotifications(
            local.reminderNotificationId,
            local.alarmNotificationId
          );
          await purgeTodoById(db, local.id);
          pulledCount += 1;
        }
        continue;
      }

      if (!local || remote.updated_at > local.updatedAt) {
        const upserted = await upsertTodoFromRemote(db, {
          remoteId: remote.id,
          title: remote.title,
          description: remote.description ?? '',
          isCompleted: Boolean(remote.is_completed),
          priority: VALID_PRIORITIES.includes(remote.priority as TodoPriority)
            ? (remote.priority as TodoPriority)
            : 'medium',
          colorTag: sanitizeColorTag(remote.color_tag),
          reminderAt:
            remote.reminder_at !== null && remote.reminder_at !== undefined
              ? Number(remote.reminder_at)
              : null,
          escalationDelaySec: Number(remote.escalation_delay_sec) || 120,
          repeatRule: VALID_REPEATS.includes(remote.repeat_rule as TodoRepeatRule)
            ? (remote.repeat_rule as TodoRepeatRule)
            : 'none',
          reminderState: VALID_STATES.includes(remote.reminder_state as ReminderState)
            ? (remote.reminder_state as ReminderState)
            : 'none',
          remindingStartedAt:
            remote.reminding_started_at !== null &&
            remote.reminding_started_at !== undefined
              ? Number(remote.reminding_started_at)
              : null,
          snoozeCount: Number(remote.snooze_count) || 0,
          createdAt: Number(remote.created_at) || syncedAt,
          updatedAt: Number(remote.updated_at) || syncedAt,
          completedAt:
            remote.completed_at !== null && remote.completed_at !== undefined
              ? Number(remote.completed_at)
              : null,
          syncedAt,
        });

        if (
          !upserted.isCompleted &&
          upserted.reminderAt !== null &&
          upserted.reminderState === 'scheduled' &&
          upserted.reminderAt > Date.now()
        ) {
          const ids = await scheduleTodoNotifications(upserted);
          await setTodoNotificationIds(
            db,
            upserted.id,
            ids.reminderNotificationId,
            ids.alarmNotificationId
          );
        }
        pulledCount += 1;
      }
    }

    // 5. Sync user_settings (excluding local passcode)
    const localSettings = await getSyncableSettings(db);
    const { data: remoteSettings, error: settingsPullErr } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle<RemoteUserSettingsRow>();

    if (!settingsPullErr) {
      if (
        remoteSettings &&
        Number(remoteSettings.updated_at) > localSettings.updatedAt
      ) {
        const themeMode =
          remoteSettings.theme_mode === 'dark' ||
          remoteSettings.theme_mode === 'system'
            ? remoteSettings.theme_mode
            : 'light';
        await applyRemoteSettings(db, {
          themeMode,
          defaultFontFamily: normalizeFontFamily(
            remoteSettings.default_font_family
          ),
          defaultFontSize: Number(remoteSettings.default_font_size) || 17,
          defaultEscalationDelaySec:
            Number(remoteSettings.default_escalation_delay_sec) || 120,
          alarmSoundEnabled: Boolean(remoteSettings.alarm_sound_enabled),
          updatedAt: Number(remoteSettings.updated_at),
        });
        settingsUpdated = true;
      } else if (
        localSettings.updatedAt > 0 &&
        (!remoteSettings ||
          localSettings.updatedAt > Number(remoteSettings.updated_at))
      ) {
        await supabase.from('user_settings').upsert(
          {
            user_id: userId,
            theme_mode: localSettings.themeMode,
            default_font_family: localSettings.defaultFontFamily,
            default_font_size: localSettings.defaultFontSize,
            default_escalation_delay_sec: localSettings.defaultEscalationDelaySec,
            alarm_sound_enabled: localSettings.alarmSoundEnabled,
            updated_at: localSettings.updatedAt,
          },
          { onConflict: 'user_id' }
        );
      }
    }

    await setLastSyncAt(db, syncedAt);

    return {
      ok: true,
      pushedCount,
      pulledCount,
      settingsUpdated,
      syncedAt,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sync failed.',
      pushedCount,
      pulledCount,
      settingsUpdated,
      syncedAt,
    };
  }
}
