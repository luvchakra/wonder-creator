-- Deleting an account left files behind (CREATOR-38): the app listed them from `storage_objects` through the API, which
-- answers at most 1,000 rows, and files with no row there (an upload never finished) were not looked for at all.
-- This asks storage itself for whatever is still in the creator's folders, a batch at a time. docs/security.md.
create or replace function public.account_files(p_creator uuid, p_limit integer default 500)
returns table (bucket text, path text) language sql stable security definer set search_path = ''
as $$
  -- '0' is the character after '/', so each range is exactly one folder and the (bucket_id, name) index answers it.
  select f.bucket_id, f.name
  from storage.buckets b
  cross join (values (p_creator::text), ('_small/' || p_creator::text)) as folder(name)
  cross join lateral (
    select o.bucket_id, o.name from storage.objects o
    where o.bucket_id = b.id and o.name collate "C" >= folder.name || '/' and o.name collate "C" < folder.name || '0'
    limit least(greatest(p_limit, 1), 1000)
  ) f
  where p_creator is not null
  limit least(greatest(p_limit, 1), 1000)
$$;
revoke execute on function public.account_files(uuid, integer) from public, anon, authenticated;
grant execute on function public.account_files(uuid, integer) to service_role;
