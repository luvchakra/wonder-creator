-- Deleting an account safely (CREATOR-19), and confirming it's you without a password (CREATOR-20). docs/security.md.

-- Shared spaces --------------------------------------------------------------------------------------------------
-- Creative Rooms and Communities belong to one creator, and go with their account. When other people are in one, the
-- owner now chooses first: hand it to somebody in it, or delete it for everyone.

alter table public.crew_activity drop constraint crew_activity_kind_check;
alter table public.crew_activity add constraint crew_activity_kind_check
  check (kind in ('crew_created', 'crew_updated', 'invited', 'invite_cancelled', 'joined', 'declined', 'role_changed', 'left', 'removed', 'asked', 'answered', 'owner_changed'));

-- Everyone else in a space: its active crew, and people on one of its parts only.
create or replace function app.project_others(p_project uuid, p_owner uuid)
returns table (creator_id uuid, access text, since timestamptz)
language sql stable security definer set search_path = ''
as $$
  select distinct on (x.creator_id) x.creator_id, x.access, x.since from (
    select m.creator_id, m.access, m.joined_at as since, 0 as rank
    from public.crews c join public.crew_members m on m.crew_id = c.id
    where c.project_id = p_project and m.status = 'active'
    union all
    select pm.creator_id, 'part', null, 1
    from public.project_parts pp join public.project_part_members pm on pm.part_id = pp.id
    where pp.project_id = p_project and pm.status = 'active'
  ) x
  where x.creator_id <> p_owner
  order by x.creator_id, x.rank
$$;
revoke execute on function app.project_others(uuid, uuid) from public, anon, authenticated;

-- The caller's own spaces that other people are in, with who could take each one (moderators first, then the longest there).
create or replace function public.account_shared_spaces()
returns table (id uuid, title text, community boolean, people_count integer, people jsonb)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.title, p.community_privacy is not null, o.n, o.people
  from public.projects p
  cross join lateral (
    select max(r.n)::int as n,
      jsonb_agg(jsonb_build_object('id', r.creator_id, 'name', r.display_name, 'handle', r.handle, 'access', r.access) order by r.pos) as people
    from (
      select x.creator_id, x.access, c.display_name, c.handle, count(*) over () as n,
        row_number() over (order by case x.access when 'admin' then 0 when 'member' then 1 else 2 end, x.since nulls last, c.display_name) as pos
      from app.project_others(p.id, p.creator_id) x join public.creators c on c.id = x.creator_id
    ) r where r.pos <= 100
  ) o
  where p.creator_id = app.current_creator_id() and o.n > 0
  order by o.n desc, p.title
$$;
revoke execute on function public.account_shared_spaces() from public, anon;
grant execute on function public.account_shared_spaces() to authenticated;

-- Carries out the owner's choices: `[{"id": <space>, "to": <creator> | null}]`, null meaning delete it with the account.
-- All of them or none. Refused while a shared space has no choice, so nobody loses one the owner wasn't asked about.
-- The server calls this once the owner has confirmed it's them.
create or replace function public.account_hand_over_spaces(p_creator uuid, p_choices jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare v record; v_crew uuid; v_done integer := 0;
begin
  if p_creator is null or jsonb_typeof(p_choices) is distinct from 'array' then raise exception 'invalid choices' using errcode = '22023'; end if;
  for v in
    select p.id, p.title, p.brief, ch.id is not null as chosen, ch."to" as heir
    from public.projects p
    left join (select distinct on (x.id) x.id, x."to" from jsonb_to_recordset(p_choices) as x(id uuid, "to" uuid) order by x.id) ch on ch.id = p.id
    where p.creator_id = p_creator
    order by p.id for update of p
  loop
    if not v.chosen then
      if exists (select 1 from app.project_others(v.id, p_creator)) then raise exception 'undecided space' using errcode = '55000'; end if;
      continue;
    end if;
    if v.heir is null then continue; end if;
    if not exists (select 1 from app.project_others(v.id, p_creator) o where o.creator_id = v.heir) then
      raise exception 'not in this space' using errcode = '55000';
    end if;

    select c.id into v_crew from public.crews c where c.project_id = v.id;
    if v_crew is null then
      -- A Room made of parts only: its crew starts with the new owner.
      insert into public.crews(project_id, creator_id, name, purpose, status) values (v.id, v.heir, left(v.title, 120), left(v.brief, 2000), 'active')
      returning id into v_crew;
    else
      update public.crews set creator_id = v.heir where id = v_crew;
      update public.crew_members set access = 'admin' where crew_id = v_crew and creator_id = p_creator;
      insert into public.crew_members(crew_id, creator_id, access, status, joined_at) values (v_crew, v.heir, 'owner', 'active', now())
      on conflict (crew_id, creator_id) do update set access = 'owner', status = 'active', ended_at = null, joined_at = coalesce(public.crew_members.joined_at, now());
    end if;
    update public.projects set creator_id = v.heir where id = v.id;

    -- What the owner set up for everyone stays: the parts, and links to other people's Creations and topics.
    update public.project_parts set created_by = v.heir where project_id = v.id and created_by = p_creator;
    update public.project_items i set creator_id = v.heir from public.artifacts a
    where i.project_id = v.id and i.creator_id = p_creator and a.id = i.artifact_id and a.creator_id <> p_creator;
    update public.open_conversation_links l set started_by = v.heir from public.open_conversations o
    where l.project_id = v.id and l.started_by = p_creator and o.id = l.conversation_id and o.creator_id <> p_creator;

    insert into public.crew_activity(crew_id, actor_creator_id, subject_creator_id, kind) values (v_crew, p_creator, v.heir, 'owner_changed');
    insert into public.audit_logs(tenant_id, actor_user_id, actor_creator_id, action, object_type, object_id, metadata)
    select c.tenant_id, c.user_id, c.id, 'project.owner_changed', 'project', v.id, jsonb_build_object('to', v.heir)
    from public.creators c where c.id = p_creator;
    v_done := v_done + 1;
  end loop;
  return v_done;
end $$;
revoke execute on function public.account_hand_over_spaces(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.account_hand_over_spaces(uuid, jsonb) to service_role;

-- The new owner hears of it in the bell. The rest of the feed (migration 091) is unchanged.
alter function public.notifications_feed() rename to notifications_feed_base;
alter function public.notifications_feed_base() set schema app;
create function public.notifications_feed()
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select app.notifications_feed_base() || jsonb_build_object(
    'handed_over', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'project_id', p.id, 'title', p.title, 'community', p.community_privacy is not null, 'created_at', a.created_at) order by a.created_at desc)
      from (
        select * from public.crew_activity
        where kind = 'owner_changed' and subject_creator_id = app.current_creator_id() and created_at >= now() - interval '7 days'
        order by created_at desc limit 10
      ) a
      join public.crews c on c.id = a.crew_id
      join public.projects p on p.id = c.project_id and p.creator_id = app.current_creator_id()
    ), '[]'::jsonb))
$$;
revoke execute on function public.notifications_feed() from public, anon;
grant execute on function public.notifications_feed() to authenticated;

-- Confirming it's you without a password --------------------------------------------------------------------------
-- People who joined with Google have none, so the server emails them a code. One live code per person: for one action,
-- once, for ten minutes, with five tries. Only a keyed hash is kept.

create or replace function public.account_has_password()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select coalesce(u.encrypted_password, '') <> '' from auth.users u where u.id = auth.uid()), false) $$;
revoke execute on function public.account_has_password() from public, anon;
grant execute on function public.account_has_password() to authenticated;

create table public.step_up_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  action text not null check (char_length(action) between 1 and 80),
  code_hash text not null check (char_length(code_hash) = 64),
  tries integer not null default 0,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);
alter table public.step_up_codes enable row level security;
revoke all on public.step_up_codes from anon, authenticated;

-- Keeps a new code, replacing any other. False when one for the same action went out in the last minute and still works.
create or replace function public.step_up_code_store(p_user uuid, p_action text, p_hash text)
returns boolean language sql security definer set search_path = ''
as $$
  with kept as (
    insert into public.step_up_codes as s (user_id, action, code_hash) values (p_user, p_action, p_hash)
    on conflict (user_id) do update set action = excluded.action, code_hash = excluded.code_hash, tries = 0, sent_at = now(), expires_at = now() + interval '10 minutes'
    where s.action <> excluded.action or s.tries >= 5 or s.sent_at < now() - interval '1 minute'
    returning 1
  ) select exists (select 1 from kept)
$$;
revoke execute on function public.step_up_code_store(uuid, text, text) from public, anon, authenticated;
grant execute on function public.step_up_code_store(uuid, text, text) to service_role;

-- Spends a try. 'ok' uses the code up; 'expired' means a new one is needed.
create or replace function public.step_up_code_use(p_user uuid, p_action text, p_hash text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v public.step_up_codes;
begin
  select * into v from public.step_up_codes where user_id = p_user for update;
  if v.user_id is null or v.action <> p_action or v.expires_at <= now() or v.tries >= 5 then return 'expired'; end if;
  if v.code_hash = p_hash then
    delete from public.step_up_codes where user_id = p_user;
    return 'ok';
  end if;
  update public.step_up_codes set tries = tries + 1 where user_id = p_user;
  return case when v.tries + 1 >= 5 then 'expired' else 'wrong' end;
end $$;
revoke execute on function public.step_up_code_use(uuid, text, text) from public, anon, authenticated;
grant execute on function public.step_up_code_use(uuid, text, text) to service_role;

-- An email that didn't go out leaves nothing behind, so the next try sends at once.
create or replace function public.step_up_code_drop(p_user uuid)
returns void language sql security definer set search_path = ''
as $$ delete from public.step_up_codes where user_id = p_user $$;
revoke execute on function public.step_up_code_drop(uuid) from public, anon, authenticated;
grant execute on function public.step_up_code_drop(uuid) to service_role;
