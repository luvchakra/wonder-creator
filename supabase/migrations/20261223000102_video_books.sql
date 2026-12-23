-- Teasers & videos (owner, 23 Dec 2026: "if someone wants to create a teaser, they can … put their characters and
-- everything in there, and then it gives them a reference book … not just teaser, but maybe a normal video").
-- A video book (docs/video-books.md) holds everything a teaser or video needs a reference for: characters, locations,
-- props, shots, voices and sounds, each with its own pictures or clips, notes and a ready prompt, plus the cuts made so
-- far. Private to its creator. The creator writes the words; files, generated pictures and the writing state are the
-- server's, so provenance and progress can't be forged.

create table public.video_books (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  kind text not null check (kind in ('teaser', 'trailer', 'short_film', 'music_video', 'reel', 'ad', 'explainer', 'video')),
  title text not null check (char_length(title) between 1 and 120),
  -- What happens: a few lines, or a whole script.
  story text not null default '' check (char_length(story) <= 20000),
  look text not null default 'film' check (look in ('film', 'documentary', 'animation_2d', 'animation_3d', 'anime', 'painted')),
  -- Anything the creator adds about the look; rides along in every picture prompt.
  look_notes text not null default '' check (char_length(look_notes) <= 400),
  language text not null default '' check (char_length(language) <= 60),
  duration_s int not null check (duration_s between 5 and 7200),
  aspect text not null check (aspect in ('2.39:1', '16:9', '9:16', '4:5', '1:1')),
  -- CreativeMind filling the book from the story (server-owned).
  write_status text not null default 'idle' check (write_status in ('idle', 'writing', 'done', 'failed')),
  write_error text check (write_error is null or char_length(write_error) <= 60),
  write_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, creator_id)
);
create index video_books_creator_idx on public.video_books(creator_id, updated_at desc);
create trigger video_books_touch before update on public.video_books for each row execute function app.touch_updated_at();

create table public.video_book_items (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  creator_id uuid not null,
  section text not null check (section in ('character', 'location', 'prop', 'shot', 'voice', 'sound')),
  position int not null default 0,
  name text not null check (char_length(name) between 1 and 120),
  -- One line under the name: "38 · lead · Pune", "Night", "0:34, on the drop".
  meta text not null default '' check (char_length(meta) <= 160),
  -- What it is for; on a shot, what happens in it.
  about text not null default '' check (char_length(about) <= 1000),
  -- What it looks or sounds like: the heart of its prompt.
  description text not null default '' check (char_length(description) <= 2000),
  -- Which references would help ("front, profile, night clothes").
  needs text not null default '' check (char_length(needs) <= 400),
  -- The words spoken (voices).
  lines text[] not null default '{}' check (cardinality(lines) <= 20),
  -- Directions to choose between: [{ name, hint }], and the chosen name.
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array' and pg_column_size(options) <= 4000),
  choice text not null default '' check (char_length(choice) <= 120),
  -- A shot's length, and the characters, locations and props in it.
  seconds numeric(6, 2) check (seconds is null or (seconds > 0 and seconds <= 600)),
  uses uuid[] not null default '{}' check (cardinality(uses) <= 20),
  -- A rough placeholder sound the browser can play for a cue.
  sketch text check (sketch is null or sketch in ('boom', 'tick', 'type', 'rain', 'water', 'hit', 'drum', 'horn')),
  notes text not null default '' check (char_length(notes) <= 4000),
  link text not null default '' check (link = '' or (char_length(link) <= 1000 and link ~* '^https?://')),
  -- The master reference. Only ever looked up among the item's own media; the first picture stands in when unset.
  master_media_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, book_id, creator_id),
  -- An item always belongs to its creator's own book.
  foreign key (book_id, creator_id) references public.video_books(id, creator_id) on delete cascade
);
create index video_book_items_book_idx on public.video_book_items(book_id, creator_id, section, position);
create index video_book_items_creator_idx on public.video_book_items(creator_id);
create trigger video_book_items_touch before update on public.video_book_items for each row execute function app.touch_updated_at();

create table public.video_book_media (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  -- Null: a cut of the video itself.
  item_id uuid,
  creator_id uuid not null,
  kind text not null check (kind in ('image', 'audio', 'video')),
  status text not null default 'ready' check (status in ('making', 'ready', 'failed')),
  error_code text check (error_code is null or char_length(error_code) <= 60),
  object_id uuid references public.storage_objects(id) on delete cascade,
  thumb_object_id uuid references public.storage_objects(id) on delete set null,
  name text not null default '' check (char_length(name) <= 200),
  notes text not null default '' check (char_length(notes) <= 1000),
  -- Provenance: the creator's own file, or a picture made here (and by what).
  origin text not null default 'upload' check (origin in ('upload', 'generated')),
  provider text,
  model text,
  prompt_version text,
  created_at timestamptz not null default now(),
  check (status <> 'ready' or object_id is not null),
  foreign key (book_id, creator_id) references public.video_books(id, creator_id) on delete cascade,
  foreign key (item_id, book_id, creator_id) references public.video_book_items(id, book_id, creator_id) on delete cascade
);
create index video_book_media_book_idx on public.video_book_media(book_id, creator_id, created_at desc);
create index video_book_media_item_idx on public.video_book_media(item_id, book_id, creator_id) where item_id is not null;
create index video_book_media_creator_idx on public.video_book_media(creator_id);
create index video_book_media_object_idx on public.video_book_media(object_id) where object_id is not null;
create index video_book_media_thumb_idx on public.video_book_media(thumb_object_id) where thumb_object_id is not null;
-- One picture at a time for an item: a double tap never pays twice.
create unique index video_book_media_making_idx on public.video_book_media(item_id) where status = 'making';

alter table public.video_books enable row level security;
alter table public.video_book_items enable row level security;
alter table public.video_book_media enable row level security;

create policy video_books_read on public.video_books for select to authenticated using (creator_id = (select app.current_creator_id()));
create policy video_books_insert on public.video_books for insert to authenticated with check (creator_id = (select app.current_creator_id()));
create policy video_books_update on public.video_books for update to authenticated
  using (creator_id = (select app.current_creator_id())) with check (creator_id = (select app.current_creator_id()));

create policy video_book_items_read on public.video_book_items for select to authenticated using (creator_id = (select app.current_creator_id()));
create policy video_book_items_insert on public.video_book_items for insert to authenticated with check (creator_id = (select app.current_creator_id()));
create policy video_book_items_update on public.video_book_items for update to authenticated
  using (creator_id = (select app.current_creator_id())) with check (creator_id = (select app.current_creator_id()));

-- Files are registered by the server after it has read and checked the bytes. Deletes of a book, an item or a file also
-- go through the server, so no stored file is left behind.
create policy video_book_media_read on public.video_book_media for select to authenticated using (creator_id = (select app.current_creator_id()));

revoke insert, update, delete on public.video_books, public.video_book_items, public.video_book_media from authenticated;
grant insert (creator_id, kind, title, story, look, look_notes, language, duration_s, aspect) on public.video_books to authenticated;
grant update (kind, title, story, look, look_notes, language, duration_s, aspect) on public.video_books to authenticated;
grant insert (book_id, creator_id, section, position, name, meta, about, description, needs, lines, options, choice, seconds, uses, sketch, notes, link) on public.video_book_items to authenticated;
grant update (position, name, meta, about, description, needs, lines, options, choice, seconds, uses, sketch, notes, link, master_media_id) on public.video_book_items to authenticated;

-- Working books, not an archive.
create or replace function app.video_books_limit()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_table_name = 'video_books' then
    if (select count(*) from public.video_books where creator_id = new.creator_id) >= 50 then
      raise exception 'Up to 50 reference books' using errcode = '54000';
    end if;
  elsif tg_table_name = 'video_book_items' then
    if (select count(*) from public.video_book_items where book_id = new.book_id) >= 250 then
      raise exception 'Up to 250 cards in a reference book' using errcode = '54000';
    end if;
  elsif new.item_id is null then
    if (select count(*) from public.video_book_media where book_id = new.book_id and item_id is null) >= 20 then
      raise exception 'Up to 20 cuts in a reference book' using errcode = '54000';
    end if;
  elsif (select count(*) from public.video_book_media where item_id = new.item_id) >= 12 then
    raise exception 'Up to 12 files on a card' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger video_books_limit before insert on public.video_books for each row execute function app.video_books_limit();
create trigger video_book_items_limit before insert on public.video_book_items for each row execute function app.video_books_limit();
create trigger video_book_media_limit before insert on public.video_book_media for each row execute function app.video_books_limit();
