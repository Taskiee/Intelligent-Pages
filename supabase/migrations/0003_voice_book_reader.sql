-- Voice Book Reader: structured pages, more formats, synced study tools,
-- and a daily AI allowance. Safe to run more than once. Existing books,
-- notes and progress are kept.

-- ── Books: file format ──────────────────────────────────────────────────────
alter table public.books add column if not exists format text not null default 'pdf';
alter table public.books drop constraint if exists books_format_check;
alter table public.books add constraint books_format_check check (format in ('pdf', 'doc', 'docx', 'epub'));

-- ── Pages: structured elements, one cached copy per extraction method ───────
alter table public.page_text add column if not exists elements jsonb;
alter table public.page_text add column if not exists method text not null default 'standard';
update public.page_text set method = 'gemini' where source = 'gemini' and method <> 'gemini';
alter table public.page_text drop constraint if exists page_text_method_check;
alter table public.page_text add constraint page_text_method_check check (method in ('standard', 'gemini'));
alter table public.page_text drop constraint if exists page_text_book_id_page_number_key;
create unique index if not exists page_text_book_page_method_key on public.page_text (book_id, page_number, method);

-- Old policy checked only the row being replaced, not the new one.
drop policy if exists "page_text_update_own" on public.page_text;
create policy "page_text_update_own" on public.page_text
  for update using (
    exists (select 1 from public.books b where b.id = page_text.book_id and b.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.books b where b.id = page_text.book_id and b.user_id = auth.uid())
  );

-- ── Study tools: timers, tasks, cards, sketch boards, pages read ────────────
-- scope is 'global' (timers, tasks) or a book id (cards, sketch, pages read).
create table if not exists public.study_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null,
  key text not null,
  book_id uuid references public.books(id) on delete cascade,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, scope, key)
);
alter table public.study_state enable row level security;
drop policy if exists "study_state_all_own" on public.study_state;
create policy "study_state_all_own" on public.study_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── Daily AI allowance, so one account can't use up your free quota ─────────
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  kind text not null,
  used int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.ai_usage enable row level security;
drop policy if exists "ai_usage_select_own" on public.ai_usage;
create policy "ai_usage_select_own" on public.ai_usage for select using (auth.uid() = user_id);
-- No insert or update policy: only the function below can change usage.

-- Counts one AI request. Returns false once today's allowance is used. The
-- limits live here because a signed-in user could call this function directly.
create or replace function public.use_ai_credit(p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := case p_kind when 'chat' then 100 when 'quiz' then 30 when 'extract' then 200 else 0 end;
  v_used int;
begin
  if auth.uid() is null or v_limit = 0 then
    return false;
  end if;
  insert into public.ai_usage as u (user_id, kind, used)
  values (auth.uid(), p_kind, 1)
  on conflict (user_id, day, kind) do update set used = u.used + 1 where u.used < v_limit
  returning u.used into v_used;
  return v_used is not null;
end;
$$;
revoke all on function public.use_ai_credit(text) from public;
grant execute on function public.use_ai_credit(text) to authenticated;
