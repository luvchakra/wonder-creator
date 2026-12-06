-- Trend Kit (docs/trend-kit.md): a creator gives a topic; the server finds what is trending on YouTube and Instagram,
-- learns how those videos are made (pacing, hooks, on-screen text, sound), writes 3 Reels and 1 YouTube video in that
-- style, makes the first Reel at once and the rest only after the creator confirms. A run is kept for the topic:
-- the trends found, the style, every script with its title, caption, description and tags, and the two thumbnails.
-- The rendered videos are not kept: each is removed a day after its first download (or after 7 days unused).
--
-- Rows are pipeline state written by the server (service role, scoped by a server-resolved creator id), so status,
-- provider and media can't be forged. Creators read their own runs (and delete them through the API); nobody else sees them.

create table public.trend_runs (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  topic text not null check (char_length(topic) between 2 and 120),
  status text not null default 'discovering'
    check (status in ('discovering', 'writing', 'first_reel', 'awaiting_confirmation', 'rendering', 'ready', 'failed')),
  -- Which sources answered: { youtube: "ok" | "not_connected" | "failed", instagram: ... }.
  source_status jsonb not null default '{}'::jsonb,
  -- The trending items found (public metadata only: title, link, channel, views, duration, date).
  trends jsonb not null default '[]'::jsonb,
  -- What the trending videos have in common: hook, pacing, visuals, on-screen text, voice, music, sound effects.
  style jsonb,
  error_code text,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trend_runs_creator_idx on public.trend_runs(creator_id, created_at desc);
create trigger trend_runs_touch before update on public.trend_runs for each row execute function app.touch_updated_at();

create table public.trend_outputs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.trend_runs(id) on delete cascade,
  creator_id uuid not null references public.creators(id) on delete cascade,
  kind text not null check (kind in ('reel', 'video')),
  -- 0 is the first Reel (made at once); 1–2 the other Reels; 3 the YouTube video.
  sequence int not null check (sequence between 0 and 3),
  -- The script and everything needed to upload it: title, hook, scenes, caption, description, hashtags, tags.
  script jsonb not null,
  render_status text not null default 'waiting'
    check (render_status in ('waiting', 'queued', 'rendering', 'ready', 'failed', 'not_connected', 'removed')),
  -- Progress through the clips: each scene is one clip; clip 0 is generated, every later clip extends the video.
  render_step int not null default 0 check (render_step >= 0),
  render_steps int not null check (render_steps between 1 and 20),
  -- The provider operation in flight, and the provider's copy of the video so far (the next clip extends it). Worker
  -- state: the API never returns them, and neither holds a secret (the provider's copy needs the server's key).
  operation text,
  provider_uri text,
  -- A worker holds this item until then (two workers never advance the same item).
  lease_until timestamptz,
  media_object_id uuid references public.storage_objects(id) on delete set null,
  duration_s int,
  provider text,
  model text,
  error_code text,
  ready_at timestamptz,
  downloaded_at timestamptz,
  media_removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (run_id, sequence)
);
create index trend_outputs_render_idx on public.trend_outputs(render_status, lease_until) where render_status in ('queued', 'rendering');
create index trend_outputs_media_idx on public.trend_outputs(ready_at) where media_object_id is not null;
create index trend_outputs_media_object_idx on public.trend_outputs(media_object_id) where media_object_id is not null;
create index trend_outputs_creator_idx on public.trend_outputs(creator_id);
create trigger trend_outputs_touch before update on public.trend_outputs for each row execute function app.touch_updated_at();

create table public.trend_thumbnails (
  id uuid primary key default gen_random_uuid(),
  output_id uuid not null references public.trend_outputs(id) on delete cascade,
  creator_id uuid not null references public.creators(id) on delete cascade,
  sequence int not null check (sequence between 0 and 1),
  concept text not null check (char_length(concept) <= 400),
  status text not null default 'queued' check (status in ('queued', 'ready', 'failed', 'not_connected')),
  storage_object_id uuid references public.storage_objects(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (output_id, sequence)
);
create index trend_thumbnails_creator_idx on public.trend_thumbnails(creator_id);
create index trend_thumbnails_object_idx on public.trend_thumbnails(storage_object_id) where storage_object_id is not null;

alter table public.trend_runs enable row level security;
alter table public.trend_outputs enable row level security;
alter table public.trend_thumbnails enable row level security;

create policy trend_runs_read on public.trend_runs for select to authenticated using (creator_id = app.current_creator_id());
create policy trend_outputs_read on public.trend_outputs for select to authenticated using (creator_id = app.current_creator_id());
create policy trend_thumbnails_read on public.trend_thumbnails for select to authenticated using (creator_id = app.current_creator_id());
-- No insert/update/delete policies: the server pipeline writes these rows, and deletes a run (with its stored media and
-- thumbnails) through the API, so no file is left behind.
