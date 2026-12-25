-- Communities from a member's side (owner, 25 Dec 2026: "make this more useful from a community member perspective").
--
--   community_mine            also returns what the community is about and how many topics it has, so the Communities
--                             page can list every community the caller belongs to, Unlisted and Private included.
--   community_topics_for_me   the latest topics in the caller's communities (or in one community they can see), each
--                             with its last post and whether that post is new to them.
--
-- "New" is private to the reader: someone else posted after the caller last read the topic, or after they joined when
-- they never opened it. Order is by latest activity only; nothing is ranked.

drop function public.community_mine(int);
create function public.community_mine(p_limit int default 12)
returns table (id uuid, title text, avatar_object_id uuid, cover_material_id uuid, privacy text, is_host boolean, last_activity_at timestamptz, brief text, topic_count int)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.title, p.avatar_object_id, p.cover_material_id, p.community_privacy, app.community_host(p.id),
         greatest(p.updated_at, coalesce(t.latest, p.updated_at)), left(p.brief, 400), t.topics
  from public.projects p
  cross join lateral (
    select count(*)::int as topics, max(coalesce(o.last_reply_at, o.created_at)) as latest
    from public.open_conversation_links l join public.open_conversations o on o.id = l.conversation_id
    where l.project_id = p.id and l.kind = 'project' and o.removed_at is null
  ) t
  where p.community_privacy is not null and p.status <> 'archived' and app.can_read_project(p.id)
  order by 7 desc
  limit least(greatest(coalesce(p_limit, 12), 1), 50)
$$;
revoke execute on function public.community_mine(int) from public, anon;
grant execute on function public.community_mine(int) to authenticated;

create function public.community_topics_for_me(p_project uuid default null, p_limit int default 30)
returns table (
  id uuid, title text, intent text, creator_id uuid, author_name text, reply_count int, closed boolean, last_activity_at timestamptz,
  community_id uuid, community_title text, last_post_by uuid, last_post_name text, last_post_excerpt text, is_new boolean
)
language sql stable security definer set search_path = ''
as $$
  with me as materialized (select app.current_creator_id() as id),
  places as materialized (
    select p.id, p.title,
           -- Null when the caller isn't a member: nothing is "new" to someone looking in from outside.
           case when app.can_read_project(p.id) then coalesce(
             (select m.joined_at from public.crews c join public.crew_members m on m.crew_id = c.id
              where c.project_id = p.id and m.creator_id = me.id and m.status = 'active'), p.created_at) end as since
    from public.projects p cross join me
    where me.id is not null and p.community_privacy is not null and p.status <> 'archived'
      and case when p_project is null then app.can_read_project(p.id) else p.id = p_project and app.can_see_community(p.id) end
  ),
  -- A topic in two of the caller's communities is listed once, in the one it joined first.
  linked as (
    select distinct on (l.conversation_id) l.conversation_id, pl.id as place_id, pl.title as place_title, pl.since
    from places pl join public.open_conversation_links l on l.project_id = pl.id and l.kind = 'project'
    order by l.conversation_id, l.created_at
  ),
  topics as (
    select o.id, o.title, o.intent, o.creator_id, o.body, o.reply_count, o.created_at, o.closed_at is not null as closed,
           coalesce(o.last_reply_at, o.created_at) as last_at, k.place_id, k.place_title, k.since
    from linked k join public.open_conversations o on o.id = k.conversation_id cross join me
    where o.removed_at is null
      and not exists (select 1 from public.creator_mutes x where x.muter_creator_id = me.id and x.muted_creator_id = o.creator_id)
      and app.can_view_conversation(o.id)
    order by last_at desc, o.id
    limit least(greatest(coalesce(p_limit, 30), 1), 60)
  )
  select t.id, t.title, t.intent, t.creator_id, a.display_name, t.reply_count, t.closed, t.last_at, t.place_id, t.place_title,
         last.by_id, b.display_name, left(regexp_replace(btrim(last.body), '\s+', ' ', 'g'), 160),
         coalesce(t.since is not null and last.by_id <> me.id and last.at > greatest(t.since, r.last_read_at), false)
  from topics t cross join me
  join public.creators a on a.id = t.creator_id
  -- The last post the caller may read: the newest reply by someone they haven't blocked or muted, else the first post.
  cross join lateral (
    select x.by_id, x.body, x.at from (
      (select p.creator_id as by_id, p.body, p.created_at as at, 0 as n from public.open_conversation_replies p
       where p.conversation_id = t.id and p.deleted_at is null and p.removed_at is null
         and not app.blocked_between(p.creator_id, me.id)
         and not exists (select 1 from public.creator_mutes x where x.muter_creator_id = me.id and x.muted_creator_id = p.creator_id)
       order by p.created_at desc limit 1)
      union all
      select t.creator_id, t.body, t.created_at, 1
    ) x order by x.n limit 1
  ) last
  join public.creators b on b.id = last.by_id
  left join public.open_conversation_reads r on r.conversation_id = t.id and r.creator_id = me.id
  order by t.last_at desc, t.id
$$;
revoke execute on function public.community_topics_for_me(uuid, int) from public, anon;
grant execute on function public.community_topics_for_me(uuid, int) to authenticated;
