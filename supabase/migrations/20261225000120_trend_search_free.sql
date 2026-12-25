-- Trend Kit: finding trends is free and stops there; writing scripts is a separate step the creator asks for (owner,
-- 25 Dec 2026, docs/trend-kit.md). `found` is a run whose trends are in and that waits for that choice.
-- Only the allowed statuses change: the server still writes every row, and creators still read only their own.

alter table public.trend_runs drop constraint trend_runs_status_check;
alter table public.trend_runs add constraint trend_runs_status_check
  check (status in ('discovering', 'found', 'writing', 'first_reel', 'awaiting_confirmation', 'rendering', 'ready', 'failed'));
