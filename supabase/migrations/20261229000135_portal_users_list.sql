-- The Users page of the WonderApps portal (Kunal, 29 December 2026: a list of users with what is known about each, in pages).
-- One row per account, for the portal's own sign-in to the database and nobody else. docs/member-sources.md › The list of members.
-- Never add here: passwords, keys, codes or sign-in links, card details, IP addresses, or anything a person wrote or keeps in
-- the app. Who someone is (name, email address, handle, languages, creative fields) stays blank until they agree to the Privacy
-- notice of 29 December 2026 or a later one, the first to say that our team sees it here. The notice also limits two things:
--   * `source` is null: the notice says where someone came from is used only to see which posts and pages help;
--   * the counts show only for those who said yes to usage measures, which the notice calls optional.
create view wonderapps_dashboard.users_list as
select u.id::text as id,
  case when k.agreed then nullif(btrim(c.display_name), '') end as name,
  case when k.agreed then u.email::text end as email,
  u.created_at as joined_at,
  greatest(v.last_seen_at, u.last_sign_in_at) as last_seen_at,
  (select string_agg(distinct case i.provider when 'email' then 'Email' when 'google' then 'Google' else i.provider end, ', ')
    from auth.identities i where i.user_id = u.id) as sign_in_method,
  null::text as source,
  null::text as plan,
  case
    when u.banned_until > now() then 'Blocked'
    when u.email_confirmed_at is null then 'Email not confirmed'
    when c.onboarding_step is distinct from 'complete' then 'Setting up'
    else 'Active'
  end as status,
  jsonb_strip_nulls(jsonb_build_object(
    'Handle', case when k.agreed then c.handle::text end,
    'Role', case when exists (select 1 from public.platform_moderators m where m.creator_id = c.id) then 'Moderator' else 'Member' end,
    'Profile seen by', case c.visibility when 'public' then 'Everyone' when 'creators_only' then 'Creators only' when 'private' then 'Nobody else' end,
    'Languages', case when k.agreed then (select string_agg(l.value, ', ' order by l.position) from public.creator_languages l where l.creator_id = c.id) end,
    'Creative fields', case when k.agreed then (select string_agg(d.value, ', ' order by d.position) from public.creator_disciplines d where d.creator_id = c.id) end,
    'Email confirmed', u.email_confirmed_at is not null,
    'Onboarding finished', c.onboarding_step is not distinct from 'complete',
    'Joined by pilot invite', exists (select 1 from public.pilot_users p where p.user_id = u.id),
    'Agreed to privacy notice of', k.notice,
    'Said yes to product emails', coalesce(k.emails, false),
    'Said yes to usage measures', coalesce(k.measures, false),
    'Creations', case when k.measures then (select count(*) from public.artifacts a where a.creator_id = c.id) end,
    'Materials', case when k.measures then (select count(*) from public.creative_materials a where a.creator_id = c.id) end,
    'Published works', case when k.measures then (select count(*) from public.published_works a where a.creator_id = c.id and a.unpublished_at is null) end,
    'Creative Rooms started', case when k.measures then (select count(*) from public.projects a where a.creator_id = c.id) end,
    'Huddles started', case when k.measures then (select count(*) from public.huddles a where a.started_by_creator_id = c.id) end,
    'CreativeMind chats', case when k.measures then (select count(*) from public.conversations a where a.creator_id = c.id) end
  )) as details
from auth.users u
left join public.creators c on c.user_id = u.id
left join public.creator_visits v on v.creator_id = c.id
-- The latest answer to each question.
left join lateral (
  select max(r.notice_version) filter (where r.purpose = 'privacy_notice' and r.granted) as notice,
    bool_or(r.granted and r.notice_version >= '2026-12-29') filter (where r.purpose = 'privacy_notice') as agreed,
    bool_or(r.granted) filter (where r.purpose = 'product_emails') as emails,
    bool_or(r.granted) filter (where r.purpose = 'product_analytics') as measures
  from (
    select distinct on (x.purpose) x.purpose, x.granted, x.notice_version from public.consent_records x
    where x.creator_id = c.id order by x.purpose, x.created_at desc, x.id desc
  ) r
) k on true
where u.deleted_at is null
  and not exists (select 1 from wonderapps_dashboard.left_out o where o.id = u.id::text);
revoke all on wonderapps_dashboard.users_list from public, anon, authenticated, service_role;
grant select on wonderapps_dashboard.users_list to wonderapps_dashboard;
