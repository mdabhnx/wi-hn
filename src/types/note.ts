export type FontFamilyId =
  | 'system'
  | 'inter'
  | 'lora'
  | 'mono'
  | 'caveat'
  | 'lexend-deca'
  | 'livvic';

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'quote'
  | 'bullet'
  | 'numbered'
  | 'checklist'
  | 'code'
  | 'divider'
  | 'audio'
  | 'image';

export type TextAlign = 'left' | 'center' | 'right';

export type NoteColorTag = 'none' | 'teal' | 'green' | 'mint' | 'sky' | 'violet';

export type ThemeMode = 'light' | 'dark' | 'system';

export type SyncStatus = 'pending' | 'synced' | 'deleted';

export interface NoteBlock {
  id: string;
  type: BlockType;
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  checked?: boolean;
  fontFamily?: FontFamilyId;
  fontSize?: number;
  align?: TextAlign;
  highlight?: boolean;
  audioUri?: string;
  audioDurationMs?: number;
  waveform?: number[];
  autoRecord?: boolean;
  imageUri?: string;
  imageWidth?: number;
  imageHeight?: number;
  mediaStoragePath?: string;
}

export interface Note {
  id: number;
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
  deletedAt: number | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
}

export interface NoteRow {
  id: number;
  remote_id: string | null;
  title: string;
  blocks_json: string;
  plain_text: string;
  font_family: string;
  font_size: number;
  is_pinned: number;
  color_tag: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  sync_status: string | null;
  last_synced_at: number | null;
}
