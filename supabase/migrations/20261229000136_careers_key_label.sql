-- WonderJobs is now called WonderWorks (Kunal, 29 December 2026). The label a saved career-site key gets in Vault follows.
-- Otherwise the same function as migration …096. It changes no stored row: no key is saved on live yet, and the key is found by its
-- id, never by this label.
create or replace function public.careers_key_store(p_creator uuid, p_secret text, p_hint text)
returns table (hint text, updated_at timestamptz) language plpgsql security definer set search_path = ''
as $$
declare v_existing uuid; v_id uuid;
begin
  if p_secret is null or p_secret !~ '^wjcs_[A-Za-z0-9_-]{8,200}$' then raise exception 'invalid key' using errcode = '22023'; end if;
  select c.vault_secret_id into v_existing from public.careers_connection c where c.id for update;
  if v_existing is not null then
    perform vault.update_secret(v_existing, p_secret);
    update public.careers_connection c set hint = p_hint, updated_by = p_creator, updated_at = now() where c.id;
  else
    v_id := vault.create_secret(p_secret, 'careers:wonderworks', 'WonderWorks career-site key');
    insert into public.careers_connection(id, vault_secret_id, hint, updated_by) values (true, v_id, p_hint, p_creator);
  end if;
  perform app.careers_audit(p_creator, 'admin.careers_key_saved', p_hint);
  return query select c.hint, c.updated_at from public.careers_connection c where c.id;
end $$;
revoke execute on function public.careers_key_store(uuid, text, text) from public, anon, authenticated;
grant execute on function public.careers_key_store(uuid, text, text) to service_role;
