-- Changing a handle used to break every public link already shared. The handle a creator gives up now stays theirs: it
-- still finds their pages, and nobody else can take it, so an old link never opens a stranger's page
-- (docs/creator-publish.md › When a handle changes).
create table public.creator_past_handles (
  handle text primary key check (handle ~ '^[a-z0-9_]{3,30}$'),
  creator_id uuid not null references public.creators(id) on delete cascade,
  given_up_at timestamptz not null default clock_timestamp()
);
create index creator_past_handles_creator_idx on public.creator_past_handles(creator_id, given_up_at desc);
alter table public.creator_past_handles enable row level security;
revoke all on public.creator_past_handles from anon, authenticated;
grant select on public.creator_past_handles to authenticated;
grant all on public.creator_past_handles to service_role;
-- Only the trigger below writes here.
create policy creator_past_handles_read on public.creator_past_handles for select to authenticated
  using (creator_id = (select app.current_creator_id()));

-- Whose handle this is: the creator using it now, or the one who gave it up.
create or replace function app.creator_for_handle(p_handle text)
returns uuid language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select c.id from public.creators c where c.handle operator(extensions.=) lower(p_handle)::extensions.citext),
    (select h.creator_id from public.creator_past_handles h where h.handle = lower(p_handle)))
$$;
revoke execute on function app.creator_for_handle(text) from public, anon, authenticated;

-- Every way of changing a handle goes through here, so the rule holds whoever writes the row. Both names are locked, in
-- a fixed order, so someone claiming a handle at the moment it is given up waits and is then refused.
create or replace function app.keep_past_handle()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_old text := case when tg_op = 'UPDATE' then lower(old.handle::text) end;
  v_new text := lower(new.handle::text);
  v_name text;
begin
  if v_old is not distinct from v_new then return new; end if;
  for v_name in select n from unnest(array[v_old, v_new]) n where n is not null order by n loop
    perform pg_advisory_xact_lock(hashtextextended('creator-handle:' || v_name, 0));
  end loop;
  if exists (select 1 from public.creator_past_handles h where h.handle = v_new and h.creator_id <> new.id) then
    raise exception 'handle is kept for its former owner' using errcode = '23505';
  end if;
  -- Taking back one of their own.
  delete from public.creator_past_handles h where h.handle = v_new;
  if v_old is not null then
    insert into public.creator_past_handles (handle, creator_id) values (v_old, new.id)
    on conflict (handle) do update set creator_id = excluded.creator_id, given_up_at = excluded.given_up_at;
    -- The ten latest are kept, so one account can't collect names without end.
    delete from public.creator_past_handles h where h.creator_id = new.id and h.handle not in (
      select k.handle from public.creator_past_handles k where k.creator_id = new.id order by k.given_up_at desc limit 10);
  end if;
  return new;
end $$;
revoke execute on function app.keep_past_handle() from public, anon, authenticated;
create trigger creators_keep_past_handle before insert or update of handle on public.creators
  for each row execute function app.keep_past_handle();

-- Free to this creator: nobody uses it, and nobody else gave it up.
create or replace function public.handle_available(p_handle text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_handle ~ '^[a-z0-9_]{3,30}$'
     and lower(p_handle) not in ('admin', 'support', 'wonder', 'wondercreator', 'creatorbrain', 'settings', 'api', 'huddles', 'create', 'space', 'profile', 'help', 'about')
     and not exists (select 1 from public.creators c where lower(c.handle::text) = lower(p_handle))
     and not exists (select 1 from public.creator_past_handles h where h.handle = lower(p_handle) and h.creator_id is distinct from app.current_creator_id())
$$;

-- In the app: the handle a creator uses now, from one they gave up. Only when the caller may see that creator, so a
-- hidden profile's new name isn't given away.
create or replace function public.current_handle_of(p_handle text)
returns text language sql stable security definer set search_path = ''
as $$
  select c.handle::text from public.creator_past_handles h join public.creators c on c.id = h.creator_id
  where h.handle = lower(p_handle) and app.can_view_creator(c.id)
$$;
revoke execute on function public.current_handle_of(text) from public, anon;
grant execute on function public.current_handle_of(text) to authenticated;

-- The public pages answer to both. Each returns the current handle, and the page sends visitors there. Only the way the
-- creator is found has changed.
create or replace function public.public_creator_page(p_handle text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when p.is_published then app.creator_page_payload(c.id) end
  from public.creators c join public.creator_pages p on p.creator_id = c.id
  where c.id = app.creator_for_handle(p_handle)
$$;

create or replace function public.public_work(p_handle text, p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'workId', w.id, 'slug', w.slug, 'visibility', w.visibility, 'settings', w.settings,
    'revision', jsonb_build_object('number', r.revision_number, 'publishedAt', r.published_at),
    'manifest', r.manifest, 'snapshot', r.snapshot, 'rights', r.rights_snapshot, 'provenance', r.provenance_snapshot,
    'creator', jsonb_build_object('handle', c.handle, 'name', c.display_name, 'avatarObjectId', c.avatar_object_id,
      'pagePublished', coalesce((select p.is_published from public.creator_pages p where p.creator_id = c.id), false)),
    'more', coalesce((select jsonb_agg(x.card) from (select app.public_card(o) as card from public.published_works o
      where o.creator_id = c.id and o.id <> w.id and o.visibility = 'public' and o.unpublished_at is null and o.current_revision_id is not null
      order by o.featured desc, o.updated_at desc limit 3) x), '[]'),
    'conversation', (select jsonb_build_object('id', o.id, 'title', o.title, 'replyCount', o.reply_count)
      from public.open_conversations o where o.id = (w.settings->>'conversationId')::uuid and o.removed_at is null and o.visibility in ('community', 'public'))
  )
  from public.creators c
  join public.published_works w on w.creator_id = c.id and w.slug = lower(p_slug)
  join public.published_revisions r on r.id = w.current_revision_id
  where c.id = app.creator_for_handle(p_handle) and w.visibility in ('public', 'unlisted') and w.unpublished_at is null
$$;

create or replace function public.public_dejavu(p_handle text, p_dejavu uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'creator', jsonb_build_object('handle', c.handle, 'name', c.display_name),
    'dejavu', jsonb_build_object('id', d.id, 'name', d.name, 'description', d.description),
    'items', coalesce((
      select jsonb_agg(i.item order by i.at) from (
        select m.occurred_at as at, jsonb_build_object('kind', 'creation', 'at', m.occurred_at, 'card', app.public_card(w)) as item
        from public.dejavu_moments dm join public.moment_references m on m.id = dm.moment_id and m.deleted_at is null and m.entity_type = 'creation'
        join public.published_works w on w.artifact_id = m.entity_id and w.creator_id = c.id and w.visibility = 'public' and w.unpublished_at is null and w.current_revision_id is not null
        where dm.dejavu_id = d.id
        union all
        select s.created_at, jsonb_build_object('kind', 'moment', 'at', s.created_at, 'moment', jsonb_build_object('id', s.id, 'body', s.body, 'kind', s.kind,
          'imageObjectId', (select mm.storage_object_id from public.scrapbook_attachments a join public.creative_materials mm on mm.id = a.material_id and mm.type in ('image', 'sketch') and mm.storage_object_id is not null where a.post_id = s.id order by a.position limit 1)))
        from public.dejavu_moments dm join public.moment_references m on m.id = dm.moment_id and m.deleted_at is null and m.entity_type = 'scrapbook_entry'
        join public.scrapbook_posts s on s.id = m.entity_id and s.visibility = 'public' and s.id = any(p.public_moment_ids)
        where dm.dejavu_id = d.id
      ) i), '[]')
  )
  from public.creators c
  join public.creator_pages p on p.creator_id = c.id and p.is_published
  join public.dejavus d on d.id = p_dejavu and d.creator_id = c.id and d.id = any(p.public_dejavu_ids) and d.archived_at is null
  where c.id = app.creator_for_handle(p_handle)
$$;

create or replace function public.public_creator_page_testimonials(p_handle text)
returns table (id uuid, from_name text, from_handle text, body text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select t.id, w.display_name, w.handle::text, t.body, t.created_at
  from public.creator_testimonials t
  join public.creators c on c.id = t.to_creator_id
  join public.creators w on w.id = t.from_creator_id
  join public.creator_pages pg on pg.creator_id = c.id and pg.is_published
  where c.id = app.creator_for_handle(p_handle) and c.visibility = 'public' and t.status = 'shown' and t.on_creator_page
  order by t.created_at desc
  limit 12
$$;
