-- Platform admin › Feature flags (Kunal, 25 Dec 2026): which optional features are on for everyone. A missing row means
-- the default (off). Only the server reads or writes it, after checking for a platform administrator; every change is
-- audited (docs/feature-flags.md).
create table public.feature_flags (
  name text primary key check (name ~ '^[a-z][a-z_]{2,60}$'),
  enabled boolean not null,
  updated_by uuid references public.creators(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.feature_flags enable row level security;
revoke all on public.feature_flags from public, anon, authenticated;
grant select, insert, update, delete on public.feature_flags to service_role;
