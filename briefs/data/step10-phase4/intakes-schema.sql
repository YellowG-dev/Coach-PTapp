-- Step 10 · Phase 4 · schema: client intake (order A, invite first)
--
-- WRITES (schema). ALREADY RUN on the **PT app** project, 27 Dec 2026, 18:5x.
-- Kept as the record. It was meant to run once in the SQL Editor of that project
-- (qpkdqyazdzhoohowkouy) BEFORE deploying the client-invite function and
-- BEFORE merging the Phase 4a code.
--
-- What it adds
--   public.intakes             one row per client: open -> submitted -> closed
--   public.create_client(...)  profile + coach link + open intake for a new
--                              account. SERVER KEY ONLY (client-invite calls it)
--   public.submit_intake(...)  the client sends or updates their answers
--   public.open_intake(...)    the coach asks an existing client for an intake
--   public.close_intake(...)   the coach deletes the answers without publishing
--   trigger on programs        publishing a programme deletes the answers
--   trigger on consents        withdrawing C1 deletes the answers
--
-- Rules (Phase 0, 7 Oct 2026; Phase 4, 27 Dec 2026)
--   * Answers are health data. They exist only between submit and close; a
--     closed row keeps its dates and nothing else (the table enforces it).
--   * No active C1, no answers: submit_intake refuses.
--   * Nobody writes the table directly. No write policy exists; every change
--     goes through the functions below, which act on auth.uid().
--   * The coach reads a client's intake only while sharing is on, like day_logs.
--   * Only someone who already coaches a client can be given a new one, so a
--     client account cannot turn itself into a coach.
--   * The server key gets no direct access to the table; it may only run
--     create_client.
--
-- Guard: one transaction; stops, changing nothing, if public.intakes exists.
--
-- Tested 27 Dec 2026:
--   * this exact file on a local Postgres with the same tables and access
--     rules: 55 checks, 0 failed;
--   * on the live database inside a transaction forced to roll back (table,
--     policy, create_client, submit_intake, both triggers, grants): invite,
--     refusal without C1, submit, coach read, deletion on publish, and
--     publishing for an existing client all as intended. Not exercised live:
--     open_intake, close_intake and the withdrawal trigger's effect.
--     Afterwards: no table, no function, all row counts as before.

begin;

do $$
begin
  if to_regclass('public.intakes') is not null then
    raise exception 'public.intakes already exists: nothing changed';
  end if;
end
$$;

-- 1. Table ----------------------------------------------------------------------

create table public.intakes (
  client_id          uuid primary key references auth.users(id) on delete cascade,
  coach_id           uuid not null,
  opened_at          timestamptz not null default now(),
  submitted_at       timestamptz,
  closed_at          timestamptz,
  close_reason       text check (close_reason in ('programme', 'withdrawn', 'coach')),
  questions_version  text check (length(questions_version) between 1 and 40),
  language           text check (language in ('fi', 'en')),
  answers            jsonb,
  foreign key (coach_id, client_id)
    references public.coach_links (coach_id, client_id) on delete cascade,
  check ((closed_at is null) = (close_reason is null)),
  -- answers exist exactly while submitted and not closed
  check ((answers is not null) = (submitted_at is not null and closed_at is null)),
  check (answers is null or jsonb_typeof(answers) = 'object')
);

create index intakes_coach_idx on public.intakes (coach_id, client_id);

alter table public.intakes enable row level security;

create policy intakes_select on public.intakes
  for select to authenticated
  using (
    client_id = auth.uid()
    or (coach_id = auth.uid() and public.is_coach_of(client_id))
  );

revoke all on public.intakes from anon, authenticated, service_role;
grant select on public.intakes to authenticated;

-- 2. Functions --------------------------------------------------------------------

create function public.create_client(p_coach uuid, p_client uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  nm text := btrim(coalesce(p_name, ''));
begin
  if p_coach is null or p_client is null then raise exception 'coach and client are required'; end if;
  if length(nm) not between 1 and 60 then raise exception 'name must be 1-60 characters'; end if;
  if not exists (select 1 from public.coach_links where coach_id = p_coach) then
    raise exception 'not a coach';
  end if;
  if exists (select 1 from public.coach_links where client_id = p_client or coach_id = p_client)
     or exists (select 1 from public.profiles where id = p_client) then
    raise exception 'this account is already in use';
  end if;

  insert into public.profiles (id, display_name) values (p_client, nm);
  insert into public.coach_links (coach_id, client_id) values (p_coach, p_client);
  insert into public.intakes (client_id, coach_id) values (p_client, p_coach);
end
$$;

create function public.submit_intake(p_answers jsonb, p_version text, p_language text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ts timestamptz;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or p_answers = '{}'::jsonb then
    raise exception 'no answers';
  end if;
  if octet_length(p_answers::text) > 60000 then raise exception 'answers are too long'; end if;
  if p_version is null or p_language is null then raise exception 'version and language are required'; end if;
  if not exists (select 1 from public.consents
                 where user_id = uid and code = 'C1' and ended_at is null) then
    raise exception 'consent C1 is needed first';
  end if;

  update public.intakes
     set answers = p_answers, questions_version = p_version, language = p_language,
         submitted_at = now()
   where client_id = uid and closed_at is null
  returning submitted_at into ts;
  if not found then raise exception 'no open intake'; end if;
  return ts;
end
$$;

create function public.open_intake(p_client uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.is_coach_of(p_client) then raise exception 'not your client, or sharing is off'; end if;
  -- An intake that is already open is left alone, answers included.
  insert into public.intakes as i (client_id, coach_id) values (p_client, auth.uid())
  on conflict (client_id) do update
     set coach_id = excluded.coach_id, opened_at = now(), submitted_at = null,
         closed_at = null, close_reason = null, questions_version = null, language = null
   where i.closed_at is not null;
end
$$;

create function public.close_intake(p_client uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.intakes
     set answers = null, closed_at = now(), close_reason = 'coach'
   where client_id = p_client and coach_id = auth.uid() and closed_at is null;
  if not found then raise exception 'no open intake for this client'; end if;
end
$$;

-- 3. Automatic deletion -------------------------------------------------------------

create function public.intake_close_on_programme()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only a submitted intake: publishing before the client has answered leaves
  -- the form open.
  update public.intakes
     set answers = null, closed_at = now(), close_reason = 'programme'
   where client_id = new.assigned_to and coach_id = new.owner_id
     and submitted_at is not null and closed_at is null;
  return null;
end
$$;

create trigger programs_close_intake
  after insert on public.programs
  for each row when (new.assigned_to is not null)
  execute function public.intake_close_on_programme();

create function public.intake_close_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.intakes
     set answers = null, closed_at = now(), close_reason = 'withdrawn'
   where client_id = new.user_id and closed_at is null;
  return null;
end
$$;

create trigger consents_close_intake
  after update of ended_at on public.consents
  for each row
  when (new.code = 'C1' and new.end_reason = 'withdrawn' and old.ended_at is null)
  execute function public.intake_close_on_withdrawal();

-- 4. Who may run what ---------------------------------------------------------------

revoke all on function public.create_client(uuid, uuid, text)      from public, anon, authenticated;
revoke all on function public.submit_intake(jsonb, text, text)     from public, anon;
revoke all on function public.open_intake(uuid)                    from public, anon;
revoke all on function public.close_intake(uuid)                   from public, anon;
revoke all on function public.intake_close_on_programme()          from public, anon, authenticated;
revoke all on function public.intake_close_on_withdrawal()         from public, anon, authenticated;
grant execute on function public.create_client(uuid, uuid, text)   to service_role;
grant execute on function public.submit_intake(jsonb, text, text)  to authenticated;
grant execute on function public.open_intake(uuid)                 to authenticated;
grant execute on function public.close_intake(uuid)                to authenticated;

commit;

-- Check afterwards (read-only):
--   select to_regclass('public.intakes') as tbl,
--          (select count(*) from pg_policy where polrelid = 'public.intakes'::regclass) as policies,
--          (select count(*) from pg_trigger where tgname in ('programs_close_intake','consents_close_intake')) as triggers,
--          has_function_privilege('service_role','public.create_client(uuid,uuid,text)','execute') as server_can,
--          has_function_privilege('authenticated','public.create_client(uuid,uuid,text)','execute') as user_can;
--   expected: intakes | 1 | 2 | true | false
