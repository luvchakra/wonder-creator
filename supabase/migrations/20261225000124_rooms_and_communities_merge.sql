-- Creative Rooms and Communities become one feature (owner, 25 Dec 2026; docs/communities.md). Every Room now has the
-- same privacy: Private (the default), Unlisted or Public. A "community" was already a Room with `community_privacy` set.
--
-- Nobody gains sight of anything: Private means what an ordinary Room meant (its owner, its crew and those they invite).
-- Undoing it: `app.room_merge_backup` lists the Rooms and links as they were.

create table app.room_merge_backup (
  kind text not null check (kind in ('room', 'link')),
  id uuid not null,
  merged_at timestamptz not null default now(),
  primary key (kind, id)
);
alter table app.room_merge_backup enable row level security;
revoke all on app.room_merge_backup from public, anon, authenticated;
insert into app.room_merge_backup (kind, id) select 'room', id from public.projects where community_privacy is null;

-- A Room started from an Open Conversation points back to it. That conversation isn't one of the Room's topics: it keeps
-- its own audience, so it must not close to everyone else now that the Room is Private. It gets a link kind of its own.
alter table public.open_conversation_links drop constraint open_conversation_links_kind_check;
alter table public.open_conversation_links add constraint open_conversation_links_kind_check check (kind in ('huddle', 'project', 'origin'));
alter table public.open_conversation_links drop constraint open_conversation_links_check;
alter table public.open_conversation_links add constraint open_conversation_links_check
  check ((kind = 'huddle' and huddle_id is not null and project_id is null) or (kind in ('project', 'origin') and project_id is not null and huddle_id is null));
insert into app.room_merge_backup (kind, id)
  select 'link', l.id from public.open_conversation_links l join public.projects p on p.id = l.project_id
  where l.kind = 'project' and p.community_privacy is null;
update public.open_conversation_links l set kind = 'origin' from public.projects p
  where p.id = l.project_id and l.kind = 'project' and p.community_privacy is null;

create or replace function public.open_conversation_link(p_conversation uuid, p_kind text, p_target uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_me uuid := app.current_creator_id();
begin
  if not app.can_view_conversation(p_conversation) then raise exception 'not found' using errcode = 'P0002'; end if;
  if p_kind = 'huddle' and not exists (select 1 from public.huddles h where h.id = p_target and h.started_by_creator_id = v_me) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_kind = 'huddle' and not app.may_add_to_conversation(p_conversation) then
    raise exception 'Join the community first' using errcode = '42501';
  end if;
  -- A topic is its author's to put in a Room: linking someone else's conversation as a topic would change who can read it.
  -- When a Room's owner points at someone else's conversation, it is only where the Room came from.
  if p_kind = 'project' and app.owns_project(p_target) and not exists (select 1 from public.open_conversations c where c.id = p_conversation and c.creator_id = v_me) then
    p_kind := 'origin';
  end if;
  if p_kind = 'project' and not (
    app.can_read_project(p_target) and exists (select 1 from public.open_conversations c where c.id = p_conversation and c.creator_id = v_me)
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_kind = 'origin' and not app.owns_project(p_target) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- A limited topic can't join a Room: its audience is the Room's.
  if p_kind = 'project' and app.is_community(p_target) and exists (select 1 from public.open_conversations c where c.id = p_conversation and c.visibility = 'limited') then
    raise exception 'A community topic is open to its community' using errcode = '22023';
  end if;
  if p_kind in ('project', 'origin') then
    select id into v_id from public.open_conversation_links where conversation_id = p_conversation and project_id = p_target and kind = p_kind;
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.open_conversation_links (conversation_id, kind, huddle_id, project_id, started_by)
  values (p_conversation, p_kind, case when p_kind = 'huddle' then p_target end, case when p_kind in ('project', 'origin') then p_target end, v_me)
  returning id into v_id;
  perform app.record_audit('community.conversation_' || p_kind, 'open_conversation', p_conversation, jsonb_build_object('target', p_target), null);
  return v_id;
end
$$;

-- Every Room: Private unless its owner opens it. (An older client that only sets visibility = 'discoverable' still opens
-- a Public one, as before.)
create or replace function app.project_community_privacy()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.visibility = 'discoverable' and coalesce(new.community_privacy, 'private') = 'private' then new.community_privacy := 'public'; end if;
  end if;
  if new.community_privacy is null then
    raise exception 'A Creative Room is Private, Unlisted or Public' using errcode = '42501';
  end if;
  new.visibility := case when new.community_privacy = 'public' then 'discoverable' else 'private' end;
  return new;
end $$;

-- Filling this in isn't activity: the Rooms keep the dates they had.
alter table public.projects disable trigger user;
update public.projects set community_privacy = 'private' where community_privacy is null;
alter table public.projects enable trigger user;
alter table public.projects alter column community_privacy set default 'private', alter column community_privacy set not null;

-- An invitation past its date opens nothing (docs/communities.md): these now answer for every Room, so they check the date
-- the way the crew's own invitation page does.
create or replace function app.can_see_community(p_project uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project and p.community_privacy is not null and p.status <> 'archived'
      and app.current_creator_id() is not null
      and not app.blocked_between(p.creator_id, app.current_creator_id())
      and (
        p.community_privacy in ('public', 'unlisted')
        or app.can_read_project(p.id)
        or exists (select 1 from public.crews c join public.crew_members m on m.crew_id = c.id
                   where c.project_id = p.id and m.creator_id = app.current_creator_id() and app.invite_open(m))
      )
  )
$$;
create or replace function public.community_join(p_project uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := app.require_creator(); v_owner uuid; v_crew uuid; v_title text; v_brief text; v_privacy text; v_status text;
begin
  select p.creator_id, p.title, p.brief, p.community_privacy into v_owner, v_title, v_brief, v_privacy from public.projects p
  where p.id = p_project and p.community_privacy is not null and p.status <> 'archived';
  if v_owner is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if app.blocked_between(v_owner, v_me) then raise exception 'not found' using errcode = 'P0002'; end if;
  select id into v_crew from public.crews where project_id = p_project;
  if v_crew is not null then
    select case when m.status = 'invited' and not app.invite_open(m) then 'expired' else m.status end into v_status
    from public.crew_members m where m.crew_id = v_crew and m.creator_id = v_me;
  end if;
  if v_status = 'active' then return v_crew; end if;
  if v_privacy = 'private' and v_owner <> v_me and v_status is distinct from 'invited' then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if v_status = 'removed' then raise exception 'the hosts removed you from this community' using errcode = '42501'; end if;
  if v_crew is null then
    -- Creating the crew makes its owner an active owner member, so look again before adding the caller.
    insert into public.crews(project_id, creator_id, name, purpose, status) values (p_project, v_owner, left(v_title, 120), left(v_brief, 2000), 'active')
    on conflict (project_id) do nothing;
    select id into v_crew from public.crews where project_id = p_project;
    select status into v_status from public.crew_members where crew_id = v_crew and creator_id = v_me;
    if v_status = 'active' then return v_crew; end if;
  end if;
  insert into public.crew_members(crew_id, creator_id, access, status, joined_at)
  values (v_crew, v_me, 'member', 'active', now())
  on conflict (crew_id, creator_id) do update set status = 'active', joined_at = now(), ended_at = null,
    access = case when public.crew_members.status = 'invited' then public.crew_members.access else 'member' end;
  perform app.crew_log(v_crew, 'joined', v_me, jsonb_build_object('via', 'community'));
  perform app.record_audit('community.joined', 'project', p_project, '{}'::jsonb, null);
  return v_crew;
end $$;
