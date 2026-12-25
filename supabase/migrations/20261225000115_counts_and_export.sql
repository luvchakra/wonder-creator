-- How many Materials of each kind, counted in the database. The app counted rows it had read, and one read returns at
-- most 1,000, so the numbers on Materials stopped there. Runs as the caller: RLS shows a creator only their own.
create or replace function public.material_counts()
returns table (type public.material_type, status text, n integer)
language sql stable security invoker set search_path = ''
as $$
  select m.type, m.status, count(*)::integer
  from public.creative_materials m
  where m.creator_id = app.current_creator_id()
  group by m.type, m.status
$$;
revoke execute on function public.material_counts() from public, anon;
grant execute on function public.material_counts() to authenticated;

-- Export my data (docs/data-export.md) lists huddle_events, but no policy let anyone read it, so it was always empty.
-- A creator can read the rows about themself and nobody else's.
create index huddle_events_creator_idx on public.huddle_events(creator_id, id);
create policy huddle_events_own_read on public.huddle_events for select to authenticated
  using (creator_id = (select app.current_creator_id()));
