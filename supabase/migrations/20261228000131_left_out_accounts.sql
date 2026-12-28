-- Kunal, 28 December 2026: no number on the WonderApps portal may include test accounts, or accounts used for development.
-- One list says who is left out; the portal's shared script (WonderApps, leave-out-own-accounts.sql) makes every table its
-- role reads follow that list. Nothing here changes the app's own data. docs/member-sources.md › Who is left out.

-- Our own addresses, as LIKE patterns in lower case. Typed straight into the live database: never write one in this
-- repository. Nobody is granted anything on it.
create table wonderapps_dashboard.own_addresses (
  pattern text primary key check (pattern = lower(pattern) and pattern like '%_@_%')
);
alter table wonderapps_dashboard.own_addresses enable row level security;
revoke all on wonderapps_dashboard.own_addresses from public, anon, authenticated, service_role;

-- Every id an account left out can be known by: its creator's and its sign-in's. Runs as its owner; the portal's role is
-- given the ids alone, by the shared script.
create view wonderapps_dashboard.left_out as
with accounts as (
  select u.id as user_id, c.id as creator_id
  from auth.users u
  left join public.creators c on c.user_id = u.id
  where lower(u.email) ~ '@(.*\.)?(example\.(com|org|net)|example|test|invalid|localhost)$'
    or exists (select 1 from wonderapps_dashboard.own_addresses o where lower(u.email) like o.pattern)
    or exists (select 1 from wonderapps_dashboard.excluded_accounts x where x.account_id in (u.id::text, c.id::text))
)
select user_id::text as id, 'sign-in'::text as kind from accounts
union
select creator_id::text, 'creator' from accounts where creator_id is not null;
revoke all on wonderapps_dashboard.left_out from public, anon, authenticated, service_role;

-- The same totals as before, now following the list above.
create or replace view wonderapps_dashboard.new_members_by_source as
select (u.email_confirmed_at at time zone 'Asia/Kolkata')::date as day,
  coalesce(s.source, 'unknown') as source,
  coalesce(s.medium, '') as medium,
  coalesce(s.campaign, '') as campaign,
  coalesce(s.landing, '') as landing,
  count(*)::integer as members
from public.creators c
join auth.users u on u.id = c.user_id
left join public.member_sources s on s.creator_id = c.id
where u.email_confirmed_at is not null and u.deleted_at is null
  and not exists (select 1 from wonderapps_dashboard.left_out o where o.id = c.id::text)
group by 1, 2, 3, 4, 5;
