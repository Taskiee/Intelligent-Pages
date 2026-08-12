-- AI Book Reader — initial schema
-- Every table is scoped to auth.uid() via RLS.
--
-- Fully idempotent: safe to paste and run this whole file again at any
-- time (e.g. to recreate a table you dropped, or recover from a partial
-- run). CREATE POLICY and CREATE TRIGGER have no IF NOT EXISTS in
-- Postgres, so each one here is preceded by a DROP ... IF EXISTS —
-- without that, a second run would error on the first "already exists"
-- policy/trigger and roll back the *entire* script (Supabase's SQL editor
-- runs a pasted script as one transaction), silently undoing anything
-- earlier in the same run, including table creation.

create extension if not exists "uuid-ossp";

-- ─────────────────────────────────────────────────────────────
-- books
-- ─────────────────────────────────────────────────────────────
create table if not exists public.books (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  storage_path text not null,          -- {user_id}/{book_id}.pdf in the private bucket
  page_count int not null,
  last_page int not null default 1,
  thumbnail_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.books enable row level security;

drop policy if exists "books_select_own" on public.books;
create policy "books_select_own" on public.books
  for select using (auth.uid() = user_id);
drop policy if exists "books_insert_own" on public.books;
create policy "books_insert_own" on public.books
  for insert with check (auth.uid() = user_id);
drop policy if exists "books_update_own" on public.books;
create policy "books_update_own" on public.books
  for update using (auth.uid() = user_id);
drop policy if exists "books_delete_own" on public.books;
create policy "books_delete_own" on public.books
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- page_text — cache of extracted/OCR'd/Gemini-transcribed text, keyed
-- per book+page. `source` records which pipeline produced it.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.page_text (
  id uuid primary key default uuid_generate_v4(),
  book_id uuid not null references public.books(id) on delete cascade,
  page_number int not null,
  content text not null,               -- paragraph structure preserved (\n\n between paragraphs)
  source text not null check (source in ('native', 'ocr', 'gemini')),
  char_count int not null,
  created_at timestamptz not null default now(),
  unique (book_id, page_number)
);

alter table public.page_text enable row level security;

drop policy if exists "page_text_select_own" on public.page_text;
create policy "page_text_select_own" on public.page_text
  for select using (
    exists (select 1 from public.books b where b.id = page_text.book_id and b.user_id = auth.uid())
  );
drop policy if exists "page_text_insert_own" on public.page_text;
create policy "page_text_insert_own" on public.page_text
  for insert with check (
    exists (select 1 from public.books b where b.id = page_text.book_id and b.user_id = auth.uid())
  );
drop policy if exists "page_text_update_own" on public.page_text;
create policy "page_text_update_own" on public.page_text
  for update using (
    exists (select 1 from public.books b where b.id = page_text.book_id and b.user_id = auth.uid())
  );

-- ─────────────────────────────────────────────────────────────
-- reading_progress
-- ─────────────────────────────────────────────────────────────
create table if not exists public.reading_progress (
  id uuid primary key default uuid_generate_v4(),
  book_id uuid not null references public.books(id) on delete cascade unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  pages_completed int not null default 0,
  percentage numeric(5,2) not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.reading_progress enable row level security;

drop policy if exists "progress_all_own" on public.reading_progress;
create policy "progress_all_own" on public.reading_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- notes — one rich-text doc per book (JSON content + plain text mirror)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.notes (
  id uuid primary key default uuid_generate_v4(),
  book_id uuid not null references public.books(id) on delete cascade unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  content_html text not null default '',
  content_text text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.notes enable row level security;

drop policy if exists "notes_all_own" on public.notes;
create policy "notes_all_own" on public.notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- ai_messages — per-book assistant conversation history
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ai_messages (
  id uuid primary key default uuid_generate_v4(),
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  page_number int,
  created_at timestamptz not null default now()
);

alter table public.ai_messages enable row level security;

drop policy if exists "ai_messages_all_own" on public.ai_messages;
create policy "ai_messages_all_own" on public.ai_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- storage: private per-user bucket
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('books', 'books', false)
on conflict (id) do nothing;

drop policy if exists "books_bucket_select_own" on storage.objects;
create policy "books_bucket_select_own"
  on storage.objects for select
  using (bucket_id = 'books' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "books_bucket_insert_own" on storage.objects;
create policy "books_bucket_insert_own"
  on storage.objects for insert
  with check (bucket_id = 'books' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "books_bucket_delete_own" on storage.objects;
create policy "books_bucket_delete_own"
  on storage.objects for delete
  using (bucket_id = 'books' and (storage.foldername(name))[1] = auth.uid()::text);

-- keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists books_set_updated_at on public.books;
create trigger books_set_updated_at before update on public.books
  for each row execute function public.set_updated_at();
drop trigger if exists notes_set_updated_at on public.notes;
create trigger notes_set_updated_at before update on public.notes
  for each row execute function public.set_updated_at();
