-- A password changes only after the server has checked it's the person (CREATOR-30). docs/security.md.
--
-- The auth server lets any signed-in session set a new password, so someone holding a session could pick one and then
-- pass every "confirm your password" (account deletion, licences, ownership). Its own "require current password" setting
-- doesn't cover people without a password, or sessions opened from an emailed link (sign-up included), however old.
-- So the database asks for a permit, which only the server can write, right after its own check.

create table app.password_permits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '1 minute'
);
alter table app.password_permits enable row level security;
revoke all on app.password_permits from public, anon, authenticated;

create or replace function public.account_allow_password_change(p_user uuid)
returns void language sql security definer set search_path = ''
as $$
  insert into app.password_permits(user_id) values (p_user)
  on conflict (user_id) do update set expires_at = now() + interval '1 minute'
$$;
revoke execute on function public.account_allow_password_change(uuid) from public, anon, authenticated;
grant execute on function public.account_allow_password_change(uuid) to service_role;

-- New accounts are inserts, and removing a password sets none: neither needs a permit.
create or replace function app.require_password_permit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from app.password_permits where user_id = new.id and expires_at > now();
  if not found then raise exception 'password change not confirmed' using errcode = '42501'; end if;
  return new;
end $$;
revoke execute on function app.require_password_permit() from public, anon, authenticated;

create trigger require_password_permit before update of encrypted_password on auth.users
for each row when (coalesce(new.encrypted_password, '') <> '' and new.encrypted_password is distinct from old.encrypted_password)
execute function app.require_password_permit();
