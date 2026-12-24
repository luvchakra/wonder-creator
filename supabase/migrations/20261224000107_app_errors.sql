-- App errors (24 Dec 2026): what broke for people, so the team hears of it without waiting for a complaint.
-- docs/app-errors.md. One row per kind of failure, counted; never who it happened to, or what they wrote.
-- Written by the server when something fails; read and marked fixed by platform administrators, through the server.
create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (char_length(fingerprint) between 1 and 100),
  event text not null check (char_length(event) between 1 and 80),
  route text check (char_length(route) <= 200),
  detail text check (char_length(detail) <= 300),
  -- The latest request id or page digest: finds the full entry in the server log.
  last_ref text check (char_length(last_ref) <= 80),
  seen bigint not null default 0,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- When the team was last told, and when an administrator marked it fixed. Happening again reopens it.
  alerted_at timestamptz,
  resolved_at timestamptz
);
create index app_errors_open_idx on public.app_errors(last_seen_at desc) where resolved_at is null;
create index app_errors_seen_idx on public.app_errors(last_seen_at desc);
create index app_errors_alerted_idx on public.app_errors(alerted_at) where alerted_at is not null;

alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

-- Counts a failure and says whether to tell the team now: the first time, when a fixed one comes back, and once a day while
-- it goes on; at most ten in an hour, so a bad day is a handful of emails. Keeps the 500 most recent kinds.
create or replace function public.app_error_record(p_fingerprint text, p_event text, p_route text, p_detail text, p_ref text, p_times integer)
returns table (tell boolean, seen bigint) language plpgsql security definer set search_path = ''
as $$
declare v public.app_errors; v_new uuid; v_tell boolean;
begin
  insert into public.app_errors(fingerprint, event, route, detail) values (p_fingerprint, p_event, p_route, p_detail)
  on conflict (fingerprint) do nothing returning app_errors.id into v_new;
  if v_new is not null then
    delete from public.app_errors e where e.id in (
      select o.id from public.app_errors o where o.id <> v_new order by o.last_seen_at desc offset 499
    );
  end if;
  select * into v from public.app_errors e where e.fingerprint = p_fingerprint for update;
  -- Dropped between the two statements by another new kind: nothing left to count.
  if v.id is null then return; end if;
  v_tell := (v.alerted_at is null or v.resolved_at is not null or v.alerted_at < now() - interval '24 hours')
    and (select count(*) from public.app_errors e where e.alerted_at > now() - interval '1 hour') < 10;
  return query
    update public.app_errors e
    set seen = e.seen + greatest(coalesce(p_times, 1), 1), last_seen_at = now(), last_ref = p_ref, resolved_at = null,
        alerted_at = case when v_tell then now() when v.resolved_at is not null then null else e.alerted_at end
    where e.id = v.id
    returning v_tell, e.seen;
end $$;
revoke execute on function public.app_error_record(text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.app_error_record(text, text, text, text, text, integer) to service_role;

-- Marks one fixed. The server has checked the caller is a platform administrator; the change and its audit entry happen
-- together. False when there is no such row.
create or replace function public.app_error_resolve(p_creator uuid, p_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_resolved timestamptz;
begin
  select e.resolved_at into v_resolved from public.app_errors e where e.id = p_id for update;
  if not found then return false; end if;
  if v_resolved is null then
    update public.app_errors e set resolved_at = now() where e.id = p_id;
    insert into public.audit_logs(tenant_id, actor_user_id, actor_creator_id, action, object_type, object_id, metadata)
    select c.tenant_id, c.user_id, c.id, 'admin.app_error_fixed', 'app_error', p_id, '{}'::jsonb
    from public.creators c where c.id = p_creator;
  end if;
  return true;
end $$;
revoke execute on function public.app_error_resolve(uuid, uuid) from public, anon, authenticated;
grant execute on function public.app_error_resolve(uuid, uuid) to service_role;
