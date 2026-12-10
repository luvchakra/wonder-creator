-- Platform connections (owner, 10 Dec 2026: "instead of vercel, can you make it part of platform admin settings").
-- The keys behind Trend Kit (YouTube, Instagram, the video model) are set by a platform administrator in Settings ›
-- Platform connections, with no redeploy. Each value lives in Supabase Vault (encrypted at rest); beside it only what
-- the page may show: the last four characters of a secret, or the whole of a value that isn't secret (a model id, an
-- account id). The server reads them with the service role; environment variables stay a fallback. Browsers never read
-- this table or a secret. Same shape as the WonderJobs key (migration …096).

create table public.platform_connections (
  name text primary key check (name in ('youtube_api_key', 'instagram_access_token', 'instagram_user_id', 'video_model', 'video_api_key')),
  vault_secret_id uuid not null,
  display text not null check (char_length(display) between 1 and 120),
  updated_by uuid references public.creators(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.platform_connections enable row level security;
-- No policies: nobody but the service role reads or writes it.
revoke all on public.platform_connections from anon, authenticated;

-- Every save and clear is evidence: who, when, which connection and what the page shows (never a secret).
create or replace function app.platform_connection_audit(p_creator uuid, p_action text, p_name text, p_display text)
returns void language sql security definer set search_path = ''
as $$
  insert into public.audit_logs(tenant_id, actor_user_id, actor_creator_id, action, object_type, object_id, metadata)
  select c.tenant_id, c.user_id, c.id, p_action, 'platform_connection', null, jsonb_build_object('name', p_name, 'display', p_display)
  from public.creators c where c.id = p_creator
$$;
revoke execute on function app.platform_connection_audit(uuid, text, text, text) from public, anon, authenticated;

-- Save (or replace) one value. The server has checked the caller is a platform administrator and the value's shape.
create or replace function public.platform_connection_store(p_creator uuid, p_name text, p_value text, p_display text)
returns table (name text, display text, updated_at timestamptz) language plpgsql security definer set search_path = ''
as $$
declare v_existing uuid; v_id uuid;
begin
  if p_value is null or char_length(p_value) not between 1 and 2000 or p_value ~ '\s' then raise exception 'invalid value' using errcode = '22023'; end if;
  select c.vault_secret_id into v_existing from public.platform_connections c where c.name = p_name for update;
  if v_existing is not null then
    perform vault.update_secret(v_existing, p_value);
    update public.platform_connections c set display = p_display, updated_by = p_creator, updated_at = now() where c.name = p_name;
  else
    v_id := vault.create_secret(p_value, 'platform:' || p_name, 'Platform connection ' || p_name);
    insert into public.platform_connections(name, vault_secret_id, display, updated_by) values (p_name, v_id, p_display, p_creator);
  end if;
  perform app.platform_connection_audit(p_creator, 'admin.platform_connection_saved', p_name, p_display);
  return query select c.name, c.display, c.updated_at from public.platform_connections c where c.name = p_name;
end $$;
revoke execute on function public.platform_connection_store(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.platform_connection_store(uuid, text, text, text) to service_role;

-- Every saved value, decrypted, for the server's own calls to the providers.
create or replace function public.platform_connection_values()
returns table (name text, value text, display text, updated_at timestamptz) language sql stable security definer set search_path = ''
as $$
  select c.name, s.decrypted_secret, c.display, c.updated_at
  from public.platform_connections c join vault.decrypted_secrets s on s.id = c.vault_secret_id
$$;
revoke execute on function public.platform_connection_values() from public, anon, authenticated;
grant execute on function public.platform_connection_values() to service_role;

-- Clear one value (the secret goes with it).
create or replace function public.platform_connection_clear(p_creator uuid, p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v uuid; v_display text;
begin
  delete from public.platform_connections c where c.name = p_name returning c.vault_secret_id, c.display into v, v_display;
  if v is null then return; end if;
  delete from vault.secrets where id = v;
  perform app.platform_connection_audit(p_creator, 'admin.platform_connection_cleared', p_name, v_display);
end $$;
revoke execute on function public.platform_connection_clear(uuid, text) from public, anon, authenticated;
grant execute on function public.platform_connection_clear(uuid, text) to service_role;
