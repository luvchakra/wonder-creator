-- Invite links for pilot users (Kunal, 28 Dec 2026; docs/coming-soon.md › Pilot users): a platform administrator makes a link, and
-- whoever opens it can create an account and sign in later, while everyone else still reads Coming soon. Only adds things.
create table public.pilot_invites (
  id uuid primary key default gen_random_uuid(),
  -- The secret part of the link. The administrator copies it again later, so it is kept as it is; only the server reads it.
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  name text not null check (char_length(name) between 1 and 80),
  max_people integer check (max_people between 1 and 10000),
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.pilot_invites enable row level security;
revoke all on public.pilot_invites from public, anon, authenticated;
grant select, insert, update on public.pilot_invites to service_role;

-- One row per person let in. It starts as the address typed on the invite page, and belongs to the account from its first
-- sign-in: a later change of address keeps it, and deleting the account deletes it.
create table public.pilot_users (
  email text primary key check (char_length(email) <= 200 and email = lower(btrim(email)) and email like '%_@_%'),
  invite_id uuid not null references public.pilot_invites(id),
  user_id uuid unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index pilot_users_invite_idx on public.pilot_users (invite_id, created_at desc);
create index pilot_users_created_idx on public.pilot_users (created_at desc);
alter table public.pilot_users enable row level security;
revoke all on public.pilot_users from public, anon, authenticated;
grant select, delete on public.pilot_users to service_role;

-- Takes a place on an invite for one address: 'ok', or why not. The row lock keeps the limit when people come at once.
create function public.pilot_invite_use(p_token text, p_email text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v public.pilot_invites;
  v_email text := lower(btrim(p_email));
begin
  select * into v from public.pilot_invites i where i.token = p_token for update;
  if v.id is null or not v.active then return 'off'; end if;
  if v.ends_at <= now() then return 'ended'; end if;
  if exists (select 1 from public.pilot_users p where p.email = v_email) then return 'ok'; end if;
  if v.max_people <= (select count(*) from public.pilot_users p where p.invite_id = v.id) then return 'full'; end if;
  insert into public.pilot_users (email, invite_id) values (v_email, v.id) on conflict do nothing;
  return 'ok';
end $$;
revoke execute on function public.pilot_invite_use(text, text) from public, anon, authenticated;
grant execute on function public.pilot_invite_use(text, text) to service_role;

-- How many places each invite has given out, for Platform admin.
create function public.pilot_invite_counts()
returns table (invite_id uuid, people bigint) language sql stable security definer set search_path = ''
as $$ select p.invite_id, count(*) from public.pilot_users p group by p.invite_id $$;
revoke execute on function public.pilot_invite_counts() from public, anon, authenticated;
grant execute on function public.pilot_invite_counts() to service_role;

-- The two doors of migration 132, which now know pilot users.
create or replace function app.before_user_created(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(event #>> '{user,email}');
begin
  if app.door_open(v_email, true) or exists (select 1 from public.pilot_users p where p.email = v_email and p.user_id is null) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Coming soon. New accounts aren’t open yet.'));
end $$;

create or replace function app.before_sign_in(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_how text := coalesce(event ->> 'authentication_method', '');
  v_email text := lower(event #>> '{claims,email}');
  v_user uuid := (event ->> 'user_id')::uuid;
begin
  if v_how in ('token_refresh', 'totp') then
    return event;
  end if;
  -- The first sign-in makes the place this account's own.
  update public.pilot_users p set user_id = v_user
    where p.email = v_email and p.user_id is null and not exists (select 1 from public.pilot_users o where o.user_id = v_user);
  if app.door_open(v_email, false) or exists (select 1 from public.pilot_users p where p.user_id = v_user) then
    return event;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Coming soon. Sign-in isn’t open yet.'));
end $$;

-- Retention: a place nobody used goes after 30 days, and is free again. (Same function as before, plus that one line.)
create or replace function app.run_retention()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb := '{}'::jsonb;
  n bigint;
begin
  delete from public.ai_proposals where status in ('expired', 'rejected', 'cancelled', 'failed', 'executed') and created_at < now() - interval '90 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('ai_proposals', n);
  delete from public.ai_proposals where status = 'pending' and expires_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('ai_proposals_expired', n);
  delete from public.artifact_shares where expires_at is not null and expires_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('artifact_shares', n);
  delete from public.open_conversation_replies where deleted_at is not null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('conversation_replies_deleted', n);
  delete from public.moment_references where deleted_at is not null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('moment_references_deleted', n);
  delete from public.moment_connections where expires_at is not null and expires_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('moment_connections', n);
  delete from public.jobs where status in ('succeeded', 'dead') and updated_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('jobs', n);
  delete from public.capture_receipts where created_at < now() - interval '90 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('capture_receipts', n);
  delete from public.rate_limit_counters where window_start < now() - interval '1 day';
  get diagnostics n = row_count; result := result || jsonb_build_object('rate_limit_counters', n);
  delete from public.privacy_requests where closed_at is not null and closed_at < now() - interval '3 years';
  get diagnostics n = row_count; result := result || jsonb_build_object('privacy_requests', n);
  delete from public.source_context_records where expires_at is not null and expires_at < now();
  get diagnostics n = row_count; result := result || jsonb_build_object('source_context_records', n);
  delete from public.context_candidates where expires_at < now() and state <> 'imported';
  get diagnostics n = row_count; result := result || jsonb_build_object('context_candidates', n);
  delete from public.source_sync_jobs where status in ('completed', 'partially_complete', 'cancelled', 'failed') and updated_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('source_sync_jobs', n);
  delete from public.contact_messages where created_at < now() - interval '12 months';
  get diagnostics n = row_count; result := result || jsonb_build_object('contact_messages', n);
  delete from public.waitlist where created_at < now() - interval '12 months';
  get diagnostics n = row_count; result := result || jsonb_build_object('waitlist', n);
  delete from public.pilot_users where user_id is null and created_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('pilot_users', n);
  perform app.record_audit('retention.run', 'system', null, result, null);
  return result;
end $$;
revoke execute on function app.run_retention() from public, anon, authenticated;
