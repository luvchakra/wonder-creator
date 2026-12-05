-- Books (owner, 5 Dec 2026): "create a new section where books can be uploaded easily and synced with kindle by
-- emailing to kindle email automatically … a beautiful catalog of books with beautiful full screen reader like kindle".
-- A creator's own private shelf (docs/books.md). Nobody else ever sees a book. The file is the creator's own checked
-- storage object; the Kindle delivery state is written only by the server (the creator can't forge "sent").

create table public.creator_books (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  object_id uuid not null references public.storage_objects(id) on delete cascade,
  cover_object_id uuid references public.storage_objects(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  author text check (author is null or char_length(author) <= 200),
  format text not null check (format in ('epub', 'pdf', 'docx', 'rtf', 'txt')),
  size_bytes bigint not null check (size_bytes > 0),
  -- Reading: where the creator is (an EPUB location, a PDF page, a scroll fraction) and how far through (0–1).
  reading_position text check (reading_position is null or char_length(reading_position) <= 500),
  reading_progress real not null default 0 check (reading_progress >= 0 and reading_progress <= 1),
  last_read_at timestamptz,
  -- Kindle delivery (server-owned): none → sending → sent | failed. `kindle_error` is a short code, never provider text.
  kindle_status text not null default 'none' check (kindle_status in ('none', 'sending', 'sent', 'failed')),
  kindle_error text check (kindle_error is null or kindle_error in ('too_large', 'not_connected', 'no_address', 'send_failed', 'file_missing')),
  kindle_requested_at timestamptz,
  kindle_sent_at timestamptz,
  kindle_sent_to text check (kindle_sent_to is null or char_length(kindle_sent_to) <= 254),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- The shelf (newest first) and "continue reading" (last opened first).
create index creator_books_creator_idx on public.creator_books(creator_id, created_at desc);
create index creator_books_reading_idx on public.creator_books(creator_id, last_read_at desc) where last_read_at is not null;
create index creator_books_object_idx on public.creator_books(object_id);
create index creator_books_cover_idx on public.creator_books(cover_object_id) where cover_object_id is not null;
create trigger creator_books_touch before update on public.creator_books for each row execute function app.touch_updated_at();
alter table public.creator_books enable row level security;

-- The file must be the creator's own, already checked; a cover must be their own clean image.
create or replace function app.book_objects_ok(p_creator uuid, p_object uuid, p_cover uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.storage_objects o where o.id = p_object and o.creator_id = p_creator and o.security_status = 'clean')
     and (p_cover is null or exists (select 1 from public.storage_objects o where o.id = p_cover and o.creator_id = p_creator and o.security_status = 'clean' and o.mime_type like 'image/%'))
$$;
revoke execute on function app.book_objects_ok(uuid, uuid, uuid) from public, anon;
grant execute on function app.book_objects_ok(uuid, uuid, uuid) to authenticated;

create policy books_read on public.creator_books for select to authenticated
  using (creator_id = (select app.current_creator_id()));
create policy books_insert on public.creator_books for insert to authenticated
  with check (creator_id = (select app.current_creator_id()) and app.book_objects_ok(creator_id, object_id, cover_object_id));
create policy books_update on public.creator_books for update to authenticated
  using (creator_id = (select app.current_creator_id()))
  with check (creator_id = (select app.current_creator_id()));
create policy books_delete on public.creator_books for delete to authenticated
  using (creator_id = (select app.current_creator_id()));

-- The creator names a book and keeps their place. Everything about delivery is the server's to write.
revoke insert, update on public.creator_books from authenticated;
grant insert (creator_id, object_id, cover_object_id, title, author, format, size_bytes) on public.creator_books to authenticated;
grant update (title, author, reading_position, reading_progress, last_read_at) on public.creator_books to authenticated;

-- A shelf, not an archive: at most 500 books.
create or replace function app.books_limit()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if (select count(*) from public.creator_books where creator_id = new.creator_id) >= 500 then
    raise exception 'A shelf holds up to 500 books' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger creator_books_limit before insert on public.creator_books for each row execute function app.books_limit();

-- Where books are sent: the creator's Send to Kindle address, set once in Settings. Private to the creator.
create table public.creator_kindle_settings (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  kindle_email text not null check (char_length(kindle_email) <= 254 and kindle_email ~ '^[a-z0-9._%+-]+@(free\.)?kindle\.(com|cn)$'),
  auto_send boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger creator_kindle_settings_touch before update on public.creator_kindle_settings for each row execute function app.touch_updated_at();
alter table public.creator_kindle_settings enable row level security;
create policy kindle_settings_read on public.creator_kindle_settings for select to authenticated
  using (creator_id = (select app.current_creator_id()));
create policy kindle_settings_insert on public.creator_kindle_settings for insert to authenticated
  with check (creator_id = (select app.current_creator_id()));
create policy kindle_settings_update on public.creator_kindle_settings for update to authenticated
  using (creator_id = (select app.current_creator_id()))
  with check (creator_id = (select app.current_creator_id()));
create policy kindle_settings_delete on public.creator_kindle_settings for delete to authenticated
  using (creator_id = (select app.current_creator_id()));
