-- Trend Kit: fewer YouTube searches (docs/trend-kit.md › Search limits). YouTube allows 100 searches a day for the whole
-- app, so a topic someone already searched in the last day reuses that answer instead of asking again.
-- `youtube_found_at` is when YouTube itself was asked: a reused answer keeps the first time, so its age is always known.

alter table public.trend_runs
  add column topic_key text generated always as (lower(normalize(topic, NFKC))) stored,
  add column youtube_found_at timestamptz;

create index trend_runs_reuse_idx on public.trend_runs(topic_key, youtube_found_at desc) where youtube_found_at is not null;

-- YouTube's rules: its data may be kept for 30 calendar days at most. Topics found before this column existed count from
-- when they were started. Nothing is removed here.
update public.trend_runs set youtube_found_at = created_at where source_status->>'youtube' in ('ok', 'empty');

-- The daily job removes what YouTube told us about its videos, and only that: Instagram's results, the style, scripts,
-- captions, tags, thumbnails and clips all stay with the topic.
create or replace function public.trend_youtube_expire(p_before timestamptz) returns integer
language plpgsql set search_path = '' as $$
declare v_n integer;
begin
  update public.trend_runs r
     set trends = coalesce((select jsonb_agg(t.item order by t.n) from jsonb_array_elements(r.trends) with ordinality t(item, n) where t.item->>'platform' is distinct from 'youtube'), '[]'::jsonb),
         source_status = r.source_status || '{"youtube": "removed"}'::jsonb,
         youtube_found_at = null
   where r.youtube_found_at < p_before;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.trend_youtube_expire(timestamptz) from public, anon, authenticated;
grant execute on function public.trend_youtube_expire(timestamptz) to service_role;
create index trend_runs_youtube_age_idx on public.trend_runs(youtube_found_at) where youtube_found_at is not null;
