-- "Coming soon" for sign-in and sign-up (Kunal, 28 Dec 2026; docs/coming-soon.md). Platform admin › Sign-in and sign-up opens and
-- closes both; platform administrators can always sign in. The two switches are rows of public.feature_flags, `sign_in_open`
-- and `sign_up_open`; a missing row means open. The auth server itself asks the two functions below (Authentication ›
-- Hooks), so going around the app's own pages gets nobody in. Nothing calls them until the hooks are switched on.

-- Who the administrators are is server configuration (WONDERCREATOR_PLATFORM_ADMIN_EMAILS). The app copies the list here,
-- because the auth server can't read it there.
create table app.sign_in_admins (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%')
);
alter table app.sign_in_admins enable row level security;
revoke all on app.sign_in_admins from public, anon, authenticated, service_role;

create function public.sign_in_admins_set(p_emails text[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_emails text[] := array(select distinct lower(btrim(e)) from unnest(p_emails) e where e like '%_@_%');
begin
  -- An empty list would leave nobody able to open the doors again.
  if cardinality(v_emails) = 0 then
    raise exception 'At least one administrator is needed.' using errcode = '22023';
  end if;
  delete from app.sign_in_admins a where a.email <> all (v_emails);
  insert into app.sign_in_admins (email) select e from unnest(v_emails) e on conflict do nothing;
end $$;
revoke execute on function public.sign_in_admins_set(text[]) from public, anon, authenticated;
grant execute on function public.sign_in_admins_set(text[]) to service_role;

-- Whether this address may come in by this door now. Joining also needs sign-in to be open: a new account is signed in.
create function app.door_open(p_email text, p_joining boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from app.sign_in_admins a where a.email = lower(p_email))
    or not exists (
      select 1 from public.feature_flags f
      where not f.enabled and (f.name = 'sign_in_open' or (p_joining and f.name = 'sign_up_open')));
$$;
revoke execute on function app.door_open(text, boolean) from public, anon, authenticated, service_role;

-- Before User Created hook: every new account, by email or Google.
create function app.before_user_created(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if app.door_open(event #>> '{user,email}', true) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Coming soon. New accounts aren’t open yet.'));
end $$;

-- Custom Access Token hook: every new sign-in, however it is made. Someone already signed in stays signed in: refreshing a
-- session, or adding its second step, starts no new one.
create function app.before_sign_in(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_how text := coalesce(event ->> 'authentication_method', '');
begin
  if v_how in ('token_refresh', 'totp') or app.door_open(event #>> '{claims,email}', false) then
    return event;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Coming soon. Sign-in isn’t open yet.'));
end $$;
revoke execute on function app.before_user_created(jsonb), app.before_sign_in(jsonb) from public, anon, authenticated, service_role;
grant execute on function app.before_user_created(jsonb), app.before_sign_in(jsonb) to supabase_auth_admin;

-- Asked for by WonderApps, 28 Dec 2026: only the app's own roles call this, not every role in the database (the portal's
-- read-only login could). Visitors and creators keep the rights they were given by name.
revoke execute on function public.public_creator_page_testimonials(text) from public;
