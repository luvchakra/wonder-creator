-- Scheduled publications on time (24 Dec 2026). The hosting plan runs background work once a day, so a scheduled post
-- could go out up to a day late. The database keeps time instead: once a minute it looks for posts that are due and, only
-- when there is one, calls the app's own address, which publishes them. docs/architecture.md › Scheduled publications.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- One row: where the app lives (told by the app itself, from its configuration) and the pass for the latest call.
-- The pass is random, works once and lasts five minutes; only its hash is kept.
create table app.publication_timer (
  id boolean primary key default true check (id),
  origin text check (origin ~ '^https?://[^/\s]+$' and char_length(origin) <= 200),
  pass_hash bytea,
  pass_expires_at timestamptz,
  last_called_at timestamptz
);
alter table app.publication_timer enable row level security;
revoke all on app.publication_timer from public, anon, authenticated;
insert into app.publication_timer(id) values (true);

-- The app's own address, saved when a post is scheduled and by the daily job.
create or replace function public.publication_timer_origin(p_origin text)
returns void language sql security definer set search_path = ''
as $$
  update app.publication_timer set origin = p_origin where id and origin is distinct from p_origin
$$;
revoke execute on function public.publication_timer_origin(text) from public, anon, authenticated;
grant execute on function public.publication_timer_origin(text) to service_role;

-- True once for the pass the timer just sent, then never again.
create or replace function public.publication_timer_redeem(p_pass text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update app.publication_timer set pass_hash = null, pass_expires_at = null
    where id and pass_hash = extensions.digest(p_pass, 'sha256') and pass_expires_at > now();
  return found;
end $$;
revoke execute on function public.publication_timer_redeem(text) from public, anon, authenticated;
grant execute on function public.publication_timer_redeem(text) to service_role;

create or replace function app.publication_tick()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_origin text;
  v_pass text;
begin
  if not exists (select 1 from public.publications p where p.status = 'scheduled' and p.scheduled_for <= now()) then return; end if;
  select t.origin into v_origin from app.publication_timer t where t.id for update;
  if v_origin is null then return; end if;
  v_pass := encode(extensions.gen_random_bytes(32), 'hex');
  update app.publication_timer
    set pass_hash = extensions.digest(v_pass, 'sha256'), pass_expires_at = now() + interval '5 minutes', last_called_at = now()
    where id;
  perform net.http_post(
    url := v_origin || '/api/v1/publications/run',
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || v_pass),
    timeout_milliseconds := 10000
  );
end $$;
revoke execute on function app.publication_tick() from public, anon, authenticated;

select cron.schedule('publication-tick', '* * * * *', 'select app.publication_tick()');
-- The timer's own run history, kept a week.
select cron.schedule('cron-history-trim', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
