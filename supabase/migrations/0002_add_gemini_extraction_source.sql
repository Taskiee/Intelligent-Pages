-- Adds 'gemini' as a valid page_text.source value, for the optional
-- Gemini-vision page extraction mode. Idempotent — safe to re-run, and
-- safe to run against a page_text table that ended up in an unexpected
-- state from an earlier migration attempt.

do $$
begin
  -- Guard against the table not existing yet at all (shouldn't happen if
  -- 0001_init.sql ran, but fails loudly with a clear message if it hasn't).
  if to_regclass('public.page_text') is null then
    raise exception 'public.page_text does not exist — run 0001_init.sql first.';
  end if;

  -- Guard against a page_text table that somehow doesn't have a `source`
  -- column yet (e.g. it was created by a partial/earlier migration run).
  -- Adding it here makes this migration self-healing instead of assuming
  -- the column is already exactly as 0001_init.sql defines it.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'page_text' and column_name = 'source'
  ) then
    alter table public.page_text add column source text not null default 'native';
  end if;
end $$;

-- Drop whatever the existing source check constraint is named (Postgres
-- auto-names inline CHECK constraints from CREATE TABLE, and that name
-- can differ from what a later ALTER TABLE expects) and replace it with
-- one that explicitly allows 'gemini'.
alter table public.page_text drop constraint if exists page_text_source_check;

do $$
declare
  existing_constraint text;
begin
  select conname into existing_constraint
  from pg_constraint
  where conrelid = 'public.page_text'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%source%';

  if existing_constraint is not null then
    execute format('alter table public.page_text drop constraint %I', existing_constraint);
  end if;
end $$;

alter table public.page_text add constraint page_text_source_check
  check (source in ('native', 'ocr', 'gemini'));
