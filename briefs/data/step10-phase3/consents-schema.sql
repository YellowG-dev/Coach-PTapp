-- Step 10 · Phase 3 · schema: consents, withdrawal, coaching end date
--
-- WRITES (schema). Run once in the SQL Editor of the **PT app** project
-- (qpkdqyazdzhoohowkouy) BEFORE merging the Phase 3 code. The new apps read
-- `consents` on sign-in; without this table they cannot record a consent.
--
-- What it adds
--   public.consents                 one row per consent given; ended rows kept
--   public.give_consent(...)        the only way to record a consent (C1, C2)
--   public.withdraw_consent(code)   the only way to withdraw; does the side effects
--   coach_links.ended_at            the coaching end date (6-month deletion rule)
--   public.set_coaching_end(...)    coach sets or clears that date
--
-- Rules (Step 10 Phase 0, decided 7 Oct 2026; Phase 3, decided 14 Nov 2026)
--   * Clients never insert, update or delete consent rows directly: no write
--     policy exists. Both functions run as SECURITY DEFINER and act only on
--     auth.uid().
--   * One active row per user and code. Giving a new text version ends the old
--     row with end_reason 'superseded' (not a withdrawal).
--   * C2 needs an active C1. C3 (AI drafting) is refused until Step 11.
--   * withdraw C2: deletes the user's wearable tokens, connections, days and
--     workouts at once (Phase 0 retention table).
--   * withdraw C1: ends coaching -> also withdraws C2 (with its deletions),
--     turns coach sharing off, and sets coach_links.ended_at to today if unset.
--     Everything else is deleted later by the 6-month rule.
--   * A linked coach can read a client's consent rows even with sharing off,
--     so a withdrawal is visible.
--
-- Guard: the whole file is one transaction and stops, changing nothing, if
-- public.consents or coach_links.ended_at already exists.
--
-- Dry run on the live database, 28 Nov 2026, inside a transaction forced to
-- roll back (users simulated through request.jwt.claims + role authenticated):
--   C2 before C1 refused; same version twice = same row; new version = new
--   row, old one 'superseded'; C3 refused; direct insert and update by a
--   client refused; an unlinked client sees 0 of another client's rows and
--   cannot set an end date; the coach sees the client's rows and can;
--   withdraw C1 -> C2 ended, 2 tokens + 2 connections + 187 days + 703
--   workouts deleted for that client only, sharing false, end date kept;
--   another user's wearable rows untouched. Afterwards: no table, no column,
--   all rows as before.

begin;

do $$
begin
  if to_regclass('public.consents') is not null then
    raise exception 'public.consents already exists: nothing changed';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'coach_links' and column_name = 'ended_at') then
    raise exception 'coach_links.ended_at already exists: nothing changed';
  end if;
end
$$;

-- 1. Consents -----------------------------------------------------------------

create table public.consents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  code          text not null check (code in ('C1', 'C2', 'C3')),
  text_version  text not null check (length(text_version) between 1 and 40),
  language      text not null check (language in ('fi', 'en')),
  given_at      timestamptz not null default now(),
  ended_at      timestamptz,
  end_reason    text check (end_reason in ('withdrawn', 'superseded')),
  check ((ended_at is null) = (end_reason is null)),
  check (ended_at is null or ended_at >= given_at)
);

create unique index consents_one_active
  on public.consents (user_id, code) where ended_at is null;
create index consents_user_idx on public.consents (user_id);

alter table public.consents enable row level security;

create policy consents_select on public.consents
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.coach_links l
               where l.coach_id = auth.uid() and l.client_id = consents.user_id)
  );

revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;

-- 2. Coaching end date ----------------------------------------------------------

alter table public.coach_links add column ended_at date;

-- 3. Functions -----------------------------------------------------------------

create function public.give_consent(p_code text, p_version text, p_language text)
returns public.consents
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cur public.consents;
  res public.consents;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_code not in ('C1', 'C2') then
    raise exception 'consent % cannot be given yet', p_code;
  end if;
  if p_code = 'C2' and not exists (
       select 1 from public.consents
       where user_id = uid and code = 'C1' and ended_at is null) then
    raise exception 'C2 needs an active C1';
  end if;

  select * into cur from public.consents
   where user_id = uid and code = p_code and ended_at is null;

  if found and cur.text_version = p_version then
    return cur;                                   -- already given on this text
  end if;
  if found then
    update public.consents set ended_at = now(), end_reason = 'superseded'
     where id = cur.id;
  end if;

  insert into public.consents (user_id, code, text_version, language)
  values (uid, p_code, p_version, p_language)
  returning * into res;
  return res;
end
$$;

create function public.withdraw_consent(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  n_c int := 0;
  n_tokens int := 0; n_conns int := 0; n_days int := 0; n_workouts int := 0;
  n_links int := 0;
  sub jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_code not in ('C1', 'C2') then
    raise exception 'consent % cannot be withdrawn here', p_code;
  end if;

  update public.consents set ended_at = now(), end_reason = 'withdrawn'
   where user_id = uid and code = p_code and ended_at is null;
  get diagnostics n_c = row_count;

  if p_code = 'C2' then
    delete from public.wearable_tokens      where user_id = uid; get diagnostics n_tokens   = row_count;
    delete from public.wearable_connections where user_id = uid; get diagnostics n_conns    = row_count;
    delete from public.wearable_days        where user_id = uid; get diagnostics n_days     = row_count;
    delete from public.wearable_workouts    where user_id = uid; get diagnostics n_workouts = row_count;
    return jsonb_build_object('code', 'C2', 'ended', n_c, 'tokens', n_tokens,
      'connections', n_conns, 'days', n_days, 'workouts', n_workouts);
  end if;

  -- C1: ending coaching takes C2 with it.
  sub := public.withdraw_consent('C2');
  update public.coach_links
     set sharing_enabled = false,
         ended_at = coalesce(ended_at, current_date)
   where client_id = uid;
  get diagnostics n_links = row_count;
  return jsonb_build_object('code', 'C1', 'ended', n_c, 'links', n_links, 'c2', sub);
end
$$;

create function public.set_coaching_end(p_client uuid, p_end date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.coach_links set ended_at = p_end
   where coach_id = auth.uid() and client_id = p_client;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not your client'; end if;
end
$$;

revoke all on function public.give_consent(text, text, text)  from public, anon;
revoke all on function public.withdraw_consent(text)          from public, anon;
revoke all on function public.set_coaching_end(uuid, date)    from public, anon;
grant execute on function public.give_consent(text, text, text) to authenticated;
grant execute on function public.withdraw_consent(text)         to authenticated;
grant execute on function public.set_coaching_end(uuid, date)   to authenticated;

commit;

-- Check afterwards (read-only):
--   select to_regclass('public.consents'),
--          (select count(*) from pg_policy where polrelid = 'public.consents'::regclass) as policies,
--          (select count(*) from information_schema.columns
--            where table_name = 'coach_links' and column_name = 'ended_at') as ended_at_col;
--   expected: public.consents | 1 | 1
