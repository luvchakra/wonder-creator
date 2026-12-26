-- Where new members come from (CREATOR-84, docs/member-sources.md): one record per account, written once at sign-up and
-- never changed, and one view of totals for the WonderApps portal. Only adds things. The names in the
-- `wonderapps_dashboard` schema are shared by every WonderApps app: never rename them.
create table public.member_sources (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  source text not null check (source in ('google','search','ai','youtube','instagram','facebook','linkedin','whatsapp','x','reddit','email','wonderapps','share','other','direct')),
  medium text not null default '' check (medium ~ '^[a-z0-9-]{0,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9-]{0,40}$'),
  landing text not null default 'other' check (landing ~ '^[a-z0-9-]{1,40}$'),
  created_at timestamptz not null default now()
);
alter table public.member_sources enable row level security;
revoke all on public.member_sources from public, anon, authenticated;
grant select on public.member_sources to authenticated;
grant select, insert, update, delete on public.member_sources to service_role;
-- The creator's own row is theirs to read (the data download). Nobody writes one except through the functions below.
create policy member_sources_select on public.member_sources for select to authenticated
  using (creator_id = (select app.current_creator_id()));

-- The one place a record is written. What the browser sent is checked here, whichever way it came: an unknown source saves
-- nothing, a tag that breaks the rules is left empty, an unknown page is `other`. Off when the users' switch is off
-- (Platform admin › Feature flags).
create or replace function app.save_member_source(p_user uuid, p_source text, p_medium text, p_campaign text, p_landing text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce((select f.enabled from public.feature_flags f where f.name = 'member_sources_enabled'), true) then
    return;
  end if;
  if p_source is null or p_source not in ('google','search','ai','youtube','instagram','facebook','linkedin','whatsapp','x','reddit','email','wonderapps','share','other','direct') then
    return;
  end if;
  insert into public.member_sources (creator_id, source, medium, campaign, landing)
  select c.id, p_source,
    case when p_medium ~ '^[a-z0-9-]{1,40}$' then p_medium else '' end,
    case when p_campaign ~ '^[a-z0-9-]{1,40}$' then p_campaign else '' end,
    case when p_landing in ('home','about','contact','help','careers','legal','sign-up','sign-in','creator-page','published-work','shared-link') then p_landing else 'other' end
  from public.creators c join auth.users u on u.id = c.user_id
  where c.user_id = p_user and u.created_at > now() - interval '24 hours'
  on conflict (creator_id) do nothing;
end $$;
revoke execute on function app.save_member_source(uuid, text, text, text, text) from public, anon, authenticated, service_role;

-- Google sign-in: the app sends what the tab kept, once, after the first sign-in.
create or replace function public.record_member_source(p_source text, p_medium text, p_campaign text, p_landing text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  perform app.save_member_source(auth.uid(), p_source, p_medium, p_campaign, p_landing);
end $$;
revoke execute on function public.record_member_source(text, text, text, text) from public, anon;
grant execute on function public.record_member_source(text, text, text, text) to authenticated;

-- Email sign-up: the values come with the sign-up itself, as `join_source`, because the emailed link may open anywhere.
-- They are taken out of the account's own details at once: those end up in the sign-in cookie, and this never may.
-- Whatever goes wrong here, the sign-up goes on; the member then counts as unknown.
create or replace function app.take_join_source()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v jsonb := new.raw_user_meta_data -> 'join_source';
begin
  begin
    perform app.save_member_source(new.id, v ->> 'source', v ->> 'medium', v ->> 'campaign', v ->> 'landing');
  exception when others then
    raise warning 'member source not saved: %', sqlstate;
  end;
  begin
    update auth.users set raw_user_meta_data = raw_user_meta_data - 'join_source' where id = new.id;
  exception when others then
    raise warning 'join_source not cleared: %', sqlstate;
  end;
  return null;
end $$;
revoke execute on function app.take_join_source() from public, anon, authenticated, service_role;
-- Runs after on_auth_user_created (triggers run in name order), which makes the creator this needs.
create trigger on_auth_user_source after insert or update of raw_user_meta_data on auth.users
  for each row when (new.raw_user_meta_data ? 'join_source')
  execute function app.take_join_source();

-- What the portal reads. The role already exists on the live database; elsewhere (tests, the test site) it can't sign in.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'wonderapps_dashboard') then
    create role wonderapps_dashboard nologin;
  end if;
end $$;
create schema if not exists wonderapps_dashboard;
revoke all on schema wonderapps_dashboard from public, anon, authenticated, service_role;

-- Accounts left out of the totals by id (a creator's or a sign-in's), never by address: our own test accounts, and platform
-- administrators, whom the database can't tell apart because the server's settings name them (docs/member-sources.md).
create table wonderapps_dashboard.excluded_accounts (
  account_id text primary key,
  note text,
  added_at timestamptz not null default now()
);
alter table wonderapps_dashboard.excluded_accounts enable row level security;
revoke all on wonderapps_dashboard.excluded_accounts from public, anon, authenticated, service_role;

-- Totals only: how many people joined, by where they came from and the India day their account became usable (email
-- confirmed, or a first Google sign-in). Runs as its owner, so the portal's role needs nothing on the tables behind it.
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
  and lower(u.email) !~ '@(.*\.)?(example\.(com|org|net)|example|test|invalid|localhost)$'
  and not exists (select 1 from wonderapps_dashboard.excluded_accounts x where x.account_id in (c.id::text, u.id::text))
group by 1, 2, 3, 4, 5;
revoke all on wonderapps_dashboard.new_members_by_source from public, anon, authenticated, service_role;
grant usage on schema wonderapps_dashboard to wonderapps_dashboard;
grant select on wonderapps_dashboard.new_members_by_source to wonderapps_dashboard;
