-- A license past its end date isn't active any more. Its stored status doesn't change on the day, so what is counted as
-- active looks at the date too: a Creative Room's rights summary said "1 active" for a license that had ended.
-- Same function as migration 036 otherwise; its grants stay.
create or replace function public.project_rights_summary(p_project uuid)
returns table (
  artifact_id uuid, title text, owner_id uuid, owner_name text, ownership_kind text, copyright_holder text,
  attribution_required boolean, derivatives_allowed boolean, co_owners jsonb, collaborators jsonb, signoffs jsonb,
  active_licenses int, exclusive_licenses int
) language sql stable security definer set search_path = ''
as $$
  select a.id, a.title, a.creator_id, c.display_name, r.ownership_kind, r.copyright_holder,
    coalesce(r.attribution_required, true), coalesce(r.derivatives_allowed, false),
    coalesce((select jsonb_agg(jsonb_build_object('name', o.owner_name, 'creatorId', o.owner_creator_id, 'share', o.share_percent) order by o.share_percent desc)
              from public.rights_owners o where o.rights_id = r.id), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('creatorId', ac.contributor_creator_id, 'name', cc.display_name, 'role', ac.role, 'access', ac.access) order by ac.created_at)
              from public.artifact_contributors ac join public.creators cc on cc.id = ac.contributor_creator_id where ac.artifact_id = a.id), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('creatorId', rs.creator_id, 'name', sc.display_name, 'decision', so.decision, 'note', so.note, 'at', so.created_at))
              from app.required_signers(a.id) rs join public.creators sc on sc.id = rs.creator_id
              left join public.publication_signoffs so on so.artifact_id = a.id and so.version_id = a.current_version_id and so.creator_id = rs.creator_id), '[]'::jsonb),
    (select count(*)::int from public.licenses l where l.rights_id = r.id and l.status = 'active' and (l.ends_on is null or l.ends_on >= current_date)),
    (select count(*)::int from public.licenses l where l.rights_id = r.id and l.status = 'active' and (l.ends_on is null or l.ends_on >= current_date) and l.exclusive)
  from public.project_items i
  join public.artifacts a on a.id = i.artifact_id
  join public.creators c on c.id = a.creator_id
  left join public.rights_records r on r.artifact_id = a.id
  where i.project_id = p_project and i.kind = 'artifact' and app.can_read_project(p_project)
  order by a.title
$$;
