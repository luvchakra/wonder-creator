-- Whether a Creation is published on its own page right now, so its label says what the public can really see
-- (Kunal, 24 Dec 2026). The Creation's own status and privacy don't move when it is published: they decide who can open
-- the working copy, while the page shows a frozen revision.
--
-- The rule is public_work's: not taken down, not private, with a revision and an address. The creator gets every one of
-- theirs. Anyone else gets only public ones of Creations they can already open; a link-only page is the creator's to share.
create or replace function public.creation_publications(p_artifacts uuid[])
returns table (artifact_id uuid, visibility text, path text)
language sql stable security definer set search_path = ''
as $$
  select w.artifact_id, w.visibility, '/p/' || c.handle || '/' || w.slug
  from public.published_works w
  join public.creators c on c.id = w.creator_id
  where w.artifact_id = any(p_artifacts)
    and w.unpublished_at is null and w.visibility in ('public', 'unlisted') and w.current_revision_id is not null
    and c.handle is not null
    and (w.creator_id = app.current_creator_id() or (w.visibility = 'public' and app.can_read_artifact(w.artifact_id)))
$$;
revoke execute on function public.creation_publications(uuid[]) from public, anon;
grant execute on function public.creation_publications(uuid[]) to authenticated;
