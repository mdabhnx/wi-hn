-- Run this script in your Supabase Dashboard -> SQL Editor.
-- It creates the synced Postgres tables, Row-Level Security (RLS) policies,
-- and the private `note-media` Storage bucket for images and voice recordings.

-- 1. Notes table (mirrors local SQLite `notes` + `jsonb` blocks)
create table if not exists public.notes (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  plain_text text not null default '',
  font_family text not null default 'system',
  font_size integer not null default 17,
  is_pinned boolean not null default false,
  color_tag text not null default 'none',
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint
);

create index if not exists idx_supabase_notes_user_updated
  on public.notes (user_id, updated_at desc);

-- 2. Todos table (mirrors local SQLite `todos`, excluding device-local notification IDs)
create table if not exists public.todos (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  is_completed boolean not null default false,
  priority text not null default 'medium',
  color_tag text not null default 'none',
  reminder_at bigint,
  escalation_delay_sec integer not null default 120,
  repeat_rule text not null default 'none',
  reminder_state text not null default 'none',
  reminding_started_at bigint,
  snooze_count integer not null default 0,
  created_at bigint not null,
  updated_at bigint not null,
  completed_at bigint,
  deleted_at bigint
);

create index if not exists idx_supabase_todos_user_updated
  on public.todos (user_id, updated_at desc);

-- 3. User settings (excludes device-local 6-digit passcode)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme_mode text not null default 'light',
  default_font_family text not null default 'system',
  default_font_size integer not null default 17,
  default_escalation_delay_sec integer not null default 120,
  alarm_sound_enabled boolean not null default true,
  updated_at bigint not null
);

-- 4. Enable Row-Level Security (RLS)
alter table public.notes enable row level security;
alter table public.todos enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "notes_owner_all" on public.notes;
create policy "notes_owner_all"
  on public.notes
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "todos_owner_all" on public.todos;
create policy "todos_owner_all"
  on public.todos
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_owner_all" on public.user_settings;
create policy "user_settings_owner_all"
  on public.user_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Private Storage bucket for images & voice notes
insert into storage.buckets (id, name, public)
values ('note-media', 'note-media', false)
on conflict (id) do nothing;

drop policy if exists "note_media_owner_select" on storage.objects;
create policy "note_media_owner_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'note-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "note_media_owner_insert" on storage.objects;
create policy "note_media_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'note-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "note_media_owner_update" on storage.objects;
create policy "note_media_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'note-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'note-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "note_media_owner_delete" on storage.objects;
create policy "note_media_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'note-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
