-- Platform admin › Legal details (Kunal, 25 Dec 2026: "Keep the option to set this value in the platform admin console").
-- Who the privacy notice and Contact page name as Grievance Officer. Not a secret, but kept, audited and cleared like the
-- other platform values; the environment variable stays a fallback, and nobody is named until one is set.

alter table public.platform_connections drop constraint platform_connections_name_check;
alter table public.platform_connections add constraint platform_connections_name_check check (name in (
  'gemini_api_key', 'gemini_image_api_key',
  'youtube_api_key', 'instagram_access_token', 'instagram_user_id', 'video_model', 'video_api_key',
  'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'kindle_from_email',
  'grievance_officer'
));

-- As in migration …100, except that this one value is a line of words: plain spaces are fine, line breaks and tabs aren't.
create or replace function public.platform_connection_store(p_creator uuid, p_name text, p_value text, p_display text)
returns table (name text, display text, updated_at timestamptz) language plpgsql security definer set search_path = ''
as $$
declare v_existing uuid; v_id uuid;
begin
  if p_value is null or char_length(p_value) not between 1 and 2000
    or (case when p_name = 'grievance_officer' then replace(p_value, ' ', '') else p_value end) ~ '\s'
  then raise exception 'invalid value' using errcode = '22023'; end if;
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
