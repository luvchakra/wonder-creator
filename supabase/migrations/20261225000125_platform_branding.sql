-- Platform admin › Branding (Kunal, 25 Dec 2026): the app's name, words, logo, icon and colours, set in one place
-- (docs/branding.md). One row at most; an empty column means the built-in value, so no row means the app as it always
-- looked. Only the server reads or writes it, after checking for a platform administrator; every change is audited.
create table public.platform_branding (
  id boolean primary key default true check (id),
  name text check (char_length(name) between 2 and 40),
  short_name text check (char_length(short_name) between 2 and 12),
  tagline text check (char_length(tagline) between 2 and 60),
  description text check (char_length(description) between 10 and 200),
  main_color text check (main_color ~ '^#[0-9a-f]{6}$'),
  highlight_color text check (highlight_color ~ '^#[0-9a-f]{6}$'),
  background_color text check (background_color ~ '^#[0-9a-f]{6}$'),
  text_color text check (text_color ~ '^#[0-9a-f]{6}$'),
  -- { version, width, height }; { version, maskable }. The version is the uploaded picture's hash, part of its file names.
  logo jsonb check (jsonb_typeof(logo) = 'object'),
  icon jsonb check (jsonb_typeof(icon) = 'object'),
  updated_by uuid references public.creators(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.platform_branding enable row level security;
revoke all on public.platform_branding from public, anon, authenticated;
grant select, insert, update, delete on public.platform_branding to service_role;

-- The uploaded pictures. No storage.objects policies: only the server writes, and the app serves them at /brand-files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand', 'brand', false, 5242880, array['image/png'])
on conflict (id) do nothing;
