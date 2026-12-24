-- A published page is frozen, but it names its pictures, recordings and films by file, and deleting the Material used
-- to delete the file under it: visitors got an empty frame. The creator now chooses, when deleting, whether the page
-- keeps it (docs/creator-publish.md › Deleting something a page shows).
--
-- A kept file has no Material any more. It is marked here, and the server deletes it once no live page names it.
alter table public.storage_objects add column kept_for_pages_at timestamptz;
create index storage_objects_kept_idx on public.storage_objects(creator_id) where kept_for_pages_at is not null;

-- Does this frozen revision show the file? Looks at every value, so a new place for media in a snapshot is covered.
create or replace function app.revision_shows(p_snapshot jsonb, p_manifest jsonb, p_objects uuid[])
returns boolean language sql immutable set search_path = ''
as $$
  select exists (
    select 1 from unnest(p_objects) o
    where jsonb_path_exists(p_snapshot, 'strict $.** ? (@ == $id)', jsonb_build_object('id', o::text), true)
       or jsonb_path_exists(p_manifest, 'strict $.** ? (@ == $id)', jsonb_build_object('id', o::text), true)
  )
$$;
revoke execute on function app.revision_shows(jsonb, jsonb, uuid[]) from public, anon;
grant execute on function app.revision_shows(jsonb, jsonb, uuid[]) to authenticated, service_role;

-- Where one of the caller's own Materials is shown publicly: the published works whose current revision names its file
-- (or a Carousel slide's copy of it), and the Moments on their Creator Page. Runs as the caller, under RLS.
create or replace function public.material_public_uses(p_material uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with m as (
    select id, creator_id, storage_object_id from public.creative_materials
    where id = p_material and creator_id = app.current_creator_id()
  ), o as (
    select array(
      select storage_object_id from m where storage_object_id is not null
      union
      select a.storage_object_id from public.image_generation_assets a join m on a.source_material_id = m.id and a.creator_id = m.creator_id
    ) as ids
  )
  select jsonb_build_object(
    'objectIds', to_jsonb(o.ids),
    'workIds', coalesce((select jsonb_agg(w.id order by w.updated_at desc)
      from m join public.published_works w on w.creator_id = m.creator_id and w.unpublished_at is null
      join public.published_revisions r on r.id = w.current_revision_id
      where app.revision_shows(r.snapshot, r.manifest, o.ids)), '[]'),
    'moments', (select count(distinct s.id)
      from m join public.creator_pages p on p.creator_id = m.creator_id and p.is_published
      join public.scrapbook_attachments a on a.material_id = m.id
      join public.scrapbook_posts s on s.id = a.post_id and s.creator_id = m.creator_id and s.visibility = 'public' and s.id = any(p.public_moment_ids)))
  from o
$$;
revoke execute on function public.material_public_uses(uuid) from public, anon;
grant execute on function public.material_public_uses(uuid) to authenticated;

-- A creator's kept files that nothing shows any more: the page was updated, taken down or deleted. Server only.
create or replace function public.published_files_released(p_creator uuid)
returns table (id uuid, bucket text, path text) language sql stable security definer set search_path = ''
as $$
  select o.id, o.bucket, o.path
  from public.storage_objects o
  where o.creator_id = p_creator and o.kept_for_pages_at is not null
    and not exists (select 1 from public.creative_materials m where m.storage_object_id = o.id)
    and not exists (
      select 1 from public.published_works w join public.published_revisions r on r.id = w.current_revision_id
      where w.creator_id = p_creator and w.unpublished_at is null and app.revision_shows(r.snapshot, r.manifest, array[o.id]))
  limit 500
$$;
revoke execute on function public.published_files_released(uuid) from public, anon, authenticated;
grant execute on function public.published_files_released(uuid) to service_role;
