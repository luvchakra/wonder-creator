-- Trend Kit: fewer YouTube searches (docs/trend-kit.md › Search limits). YouTube allows 100 searches a day for the whole
-- app, so a topic someone already searched in the last day reuses that answer instead of asking again.
-- `youtube_found_at` is when YouTube itself was asked: a reused answer keeps the first time, so its age is always known.

alter table public.trend_runs
  add column topic_key text generated always as (lower(normalize(topic, NFKC))) stored,
  add column youtube_found_at timestamptz;

create index trend_runs_reuse_idx on public.trend_runs(topic_key, youtube_found_at desc) where youtube_found_at is not null;
