import "server-only";
import { randomUUID } from "node:crypto";
import { DomainError, fromDbError, isDomainError, log } from "@wonder/core";
import { inspectUpload, mediaLink, safeFilename, sha256Hex, SIZE_LIMITS } from "@wonder/core/server";
import { claimBookWrite, makeBookPicture, resolveImageModel, runBookWrite, WRITE_STALE_MS, type ImageReference } from "@wonder/creator-brain";
import { MATERIAL_BUCKET } from "@wonder/creator-library";
import { incomingPath, isOwnIncomingPath } from "@wonder/creator-send";
import { createArtifact } from "@wonder/creator-studio";
import { blankShot, MAX_SHOTS, SHOT_SECONDS, storyboardText, type Storyboard } from "@wonder/creator-studio/storyboard";
import { BOOK_SECTIONS, itemPrompt, parseCharacters, SOUND_SKETCHES, usedItems, VIDEO_ASPECTS, VIDEO_BOOK_PROMPT_VERSION, VIDEO_KINDS, VIDEO_LOOKS, videoKind, type BookSection, type DirectionOption } from "@wonder/creator-studio/video-book";
import { MODE_DEFAULT_TYPE } from "@wonder/creator-studio/working-set";
import type { Db } from "@wonder/db";
import sharp from "sharp";
import { z } from "zod";
import { providerFor } from "../brain";
import { removeSmallPictures } from "../small-pictures";
import { serviceClient } from "../supabase/service";
import type { BookCard, BookMedia, BookSummary, VideoBook } from "./types";
import { platformImageProvider } from "@/lib/platform-ai";

/**
 * Teasers & videos (docs/video-books.md): private reference books. The creator's words go through their RLS-scoped
 * client; files, generated pictures and the writing state are server-owned and written with the service client, always
 * after an RLS-checked read and scoped by the server-resolved creator id. Links are minted only for rows the caller read.
 */

const BOOK_COLUMNS = "id, kind, title, story, look, look_notes, language, duration_s, aspect, write_status, write_error, write_started_at, updated_at" as const;
const ITEM_COLUMNS = "id, section, position, name, meta, about, description, needs, lines, options, choice, seconds, uses, sketch, notes, link, master_media_id" as const;
const MEDIA_COLUMNS = "id, item_id, kind, status, error_code, object_id, thumb_object_id, name, notes, origin, created_at" as const;
/** A picture still "being made" after this long was lost (the server stopped); it reads as failed and can be retried. */
const MAKING_STALE_MS = 5 * 60_000;

type MediaRow = { id: string; item_id: string | null; kind: string; status: string; error_code: string | null; object_id: string | null; thumb_object_id: string | null; name: string; notes: string; origin: string; created_at: string };

const toMedia = (m: MediaRow): BookMedia => {
  const stale = m.status === "making" && Date.now() - Date.parse(m.created_at) > MAKING_STALE_MS;
  return {
    id: m.id,
    kind: m.kind as BookMedia["kind"],
    status: stale ? "failed" : (m.status as BookMedia["status"]),
    src: m.object_id ? mediaLink(m.object_id) : null,
    thumb: m.thumb_object_id ? mediaLink(m.thumb_object_id) : m.object_id && m.kind === "image" ? mediaLink(m.object_id) : null,
    name: m.name,
    notes: m.notes,
    generated: m.origin === "generated",
    createdAt: m.created_at,
  };
};

// --- Reading ------------------------------------------------------------------------------------------------------

export async function listVideoBooks(db: Db, limit = 50): Promise<BookSummary[]> {
  const { data, error } = await db
    .from("video_books")
    .select(
      `id, kind, title, duration_s, write_status, updated_at,
       shots:video_book_media(thumb_object_id, object_id, video_book_items!video_book_media_item_id_book_id_creator_id_fkey!inner(section)),
       pictures:video_book_media(thumb_object_id, object_id)`,
    )
    .eq("shots.kind", "image")
    .eq("shots.status", "ready")
    .eq("shots.video_book_items.section", "shot")
    .order("created_at", { referencedTable: "shots" })
    .limit(1, { referencedTable: "shots" })
    .eq("pictures.kind", "image")
    .eq("pictures.status", "ready")
    .order("created_at", { referencedTable: "pictures" })
    .limit(1, { referencedTable: "pictures" })
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw fromDbError(error);
  return (data ?? []).map((b) => {
    // The book's face: its first shot frame, else any picture in it.
    const pic = b.shots[0] ?? b.pictures[0];
    const obj = pic?.thumb_object_id ?? pic?.object_id;
    return { id: b.id, kind: b.kind, title: b.title, durationS: b.duration_s, writing: b.write_status === "writing", cover: obj ? mediaLink(obj) : null, updatedAt: b.updated_at };
  });
}

/** One book with everything in it. Null when it isn't the caller's (RLS). */
export async function videoBook(db: Db, id: string): Promise<VideoBook | null> {
  const [book, items, media] = await Promise.all([
    db.from("video_books").select(BOOK_COLUMNS).eq("id", id).maybeSingle(),
    db.from("video_book_items").select(ITEM_COLUMNS).eq("book_id", id).order("position").order("created_at").limit(300),
    db.from("video_book_media").select(MEDIA_COLUMNS).eq("book_id", id).order("created_at").limit(1000),
  ]);
  const failed = book.error ?? items.error ?? media.error;
  if (failed) throw fromDbError(failed);
  const b = book.data;
  if (!b) return null;
  const files = new Map<string, BookMedia[]>();
  const cuts: BookMedia[] = [];
  for (const m of (media.data ?? []) as MediaRow[]) {
    if (!m.item_id) cuts.push(toMedia(m));
    else files.set(m.item_id, [...(files.get(m.item_id) ?? []), toMedia(m)]);
  }
  const order = new Map(BOOK_SECTIONS.map((s, i) => [s as string, i]));
  const cards: BookCard[] = (items.data ?? [])
    .map((i) => ({
      id: i.id,
      section: i.section as BookSection,
      name: i.name,
      meta: i.meta,
      about: i.about,
      description: i.description,
      needs: i.needs,
      lines: i.lines,
      options: i.options as unknown as DirectionOption[],
      choice: i.choice,
      seconds: i.seconds === null ? null : Number(i.seconds),
      uses: i.uses,
      sketch: i.sketch as BookCard["sketch"],
      notes: i.notes,
      link: i.link,
      masterId: i.master_media_id,
      media: files.get(i.id) ?? [],
    }))
    .sort((x, y) => order.get(x.section)! - order.get(y.section)!); // stable: position order is kept inside a section
  const stale = b.write_status === "writing" && Date.now() - Date.parse(b.write_started_at ?? b.updated_at) > WRITE_STALE_MS;
  return {
    id: b.id,
    kind: b.kind,
    title: b.title,
    story: b.story,
    look: b.look,
    lookNotes: b.look_notes,
    language: b.language,
    durationS: b.duration_s,
    aspect: b.aspect,
    write: stale ? { status: "failed", error: "write_failed" } : { status: b.write_status as VideoBook["write"]["status"], error: b.write_error },
    items: cards,
    cuts: cuts.reverse(),
  };
}

// --- The book -----------------------------------------------------------------------------------------------------

const keys = <T extends string>(list: ReadonlyArray<{ key: T }>) => list.map((x) => x.key) as [T, ...T[]];
const bookFields = {
  title: z.string().trim().min(1, "Give it a title.").max(120, "Keep the title under 120 characters."),
  story: z.string().trim().max(20_000, "Keep the story under 20,000 characters."),
  look: z.enum(keys(VIDEO_LOOKS)),
  lookNotes: z.string().trim().max(400, "Keep the look under 400 characters."),
  language: z.string().trim().max(60, "Keep the language under 60 characters."),
  durationS: z.number().int().min(5, "Make it at least 5 seconds.").max(7200, "Keep it under two hours."),
  aspect: z.enum(VIDEO_ASPECTS),
};
export const newBookSchema = z.object({
  kind: z.enum(keys(VIDEO_KINDS)),
  title: bookFields.title,
  story: bookFields.story.default(""),
  characters: z.string().max(4000, "Keep the characters under 4,000 characters.").default(""),
  look: bookFields.look.default("film"),
  language: bookFields.language.default(""),
  durationS: bookFields.durationS.optional(),
});
export const bookUpdateSchema = z.object(bookFields).partial().refine((v) => Object.keys(v).length > 0, "Nothing to change.");

export async function createVideoBook(db: Db, creatorId: string, raw: unknown): Promise<{ id: string; hasStory: boolean }> {
  const b = newBookSchema.parse(raw);
  const kind = videoKind(b.kind);
  const { data, error } = await db
    .from("video_books")
    .insert({ creator_id: creatorId, kind: b.kind, title: b.title, story: b.story, look: b.look, language: b.language, duration_s: b.durationS ?? kind.seconds, aspect: kind.aspect })
    .select("id")
    .single();
  if (error) throw limited(error, "You can keep up to 50 reference books. Delete one to start another.");
  const cast = parseCharacters(b.characters);
  if (cast.length) {
    const ins = await db.from("video_book_items").insert(cast.map((c, i) => ({ book_id: data.id, creator_id: creatorId, section: "character", position: i, name: c.name, meta: c.meta })));
    if (ins.error) throw fromDbError(ins.error);
  }
  return { id: data.id, hasStory: b.story.length > 0 };
}

export async function updateVideoBook(db: Db, id: string, raw: unknown): Promise<void> {
  const { lookNotes, durationS, ...rest } = bookUpdateSchema.parse(raw);
  const { data, error } = await db
    .from("video_books")
    .update({ ...rest, ...(lookNotes !== undefined ? { look_notes: lookNotes } : {}), ...(durationS !== undefined ? { duration_s: durationS } : {}) })
    .eq("id", id)
    .select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw missingBook();
}

export async function deleteVideoBook(db: Db, creatorId: string, id: string): Promise<void> {
  await ownBook(db, id);
  const service = serviceClient();
  const { data: media, error } = await service.from("video_book_media").select("object_id, thumb_object_id").eq("book_id", id).eq("creator_id", creatorId);
  if (error) throw fromDbError(error);
  const del = await service.from("video_books").delete().eq("id", id).eq("creator_id", creatorId);
  if (del.error) throw fromDbError(del.error);
  await removeObjects(service, creatorId, media ?? []);
}

/**
 * Start filling the book from its story. Returns the work to run after the response; the page polls the book meanwhile.
 * Without a live CreativeMind nothing is started and nothing is made up.
 */
export async function startBookWrite(db: Db, creatorId: string, id: string): Promise<() => Promise<void>> {
  const [{ data: book, error }, { provider: model }] = await Promise.all([db.from("video_books").select("id, story").eq("id", id).maybeSingle(), providerFor(creatorId)]);
  if (error) throw fromDbError(error);
  if (!book) throw missingBook();
  if (!book.story.trim()) throw new DomainError("validation", "Add the story first, then the book can be written from it.");
  if (!model.live) throw new DomainError("provider_unavailable", "CreativeMind isn't connected, so the book can't be written from the story. You can add everything by hand.");
  const service = serviceClient();
  if (!(await claimBookWrite(service, creatorId, id))) throw new DomainError("conflict", "The book is already being written.");
  return () => runBookWrite({ service, model }, creatorId, id);
}

/** What's connected, for honest notes on the page. */
export async function videoBookReadiness(creatorId: string) {
  const [writing, pictures] = await Promise.all([providerFor(creatorId), platformImageProvider()]);
  return { writing: writing.provider.live, pictures: pictures.live };
}

// --- Cards --------------------------------------------------------------------------------------------------------

const cardText = {
  name: z.string().trim().min(1, "Give it a name.").max(120, "Keep the name under 120 characters."),
  meta: z.string().trim().max(160, "Keep that line under 160 characters."),
  about: z.string().trim().max(1000, "Keep it under 1,000 characters."),
  description: z.string().trim().max(2000, "Keep the description under 2,000 characters."),
  lines: z.array(z.string().trim().min(1).max(500, "Keep each line under 500 characters.")).max(20, "Up to 20 lines."),
  choice: z.string().trim().max(120),
  seconds: z.number().positive().max(600, "Keep a shot under 10 minutes.").nullable(),
  uses: z.array(z.string().uuid()).max(20),
  notes: z.string().trim().max(4000, "Keep the notes under 4,000 characters."),
  link: z.string().trim().max(1000).refine((v) => !v || /^https?:\/\/\S+$/i.test(v), "Paste a full link, starting with https://"),
  masterId: z.string().uuid().nullable(),
};
export const newCardSchema = z.object({ section: z.enum(BOOK_SECTIONS), name: cardText.name });
export const cardUpdateSchema = z.object(cardText).partial().refine((v) => Object.keys(v).length > 0, "Nothing to change.");
export const moveSchema = z.object({ move: z.enum(["up", "down"]) });

export async function addCard(db: Db, creatorId: string, bookId: string, raw: unknown): Promise<string> {
  const { section, name } = newCardSchema.parse(raw);
  const { data: last } = await db.from("video_book_items").select("position").eq("book_id", bookId).eq("section", section).order("position", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await db
    .from("video_book_items")
    .insert({ book_id: bookId, creator_id: creatorId, section, name, position: (last?.position ?? -1) + 1 })
    .select("id")
    .single();
  if (error?.code === "23503") throw missingBook(); // not the caller's book: the key pairs the book with its creator
  if (error) throw limited(error, "A reference book holds up to 250 cards.");
  return data.id;
}

export async function updateCard(db: Db, id: string, raw: unknown): Promise<void> {
  const { masterId, ...rest } = cardUpdateSchema.parse(raw);
  const { data, error } = await db
    .from("video_book_items")
    .update({ ...rest, ...(masterId !== undefined ? { master_media_id: masterId } : {}) })
    .eq("id", id)
    .select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw missingCard();
}

/** Move a card one place earlier or later in its section. */
export async function moveCard(db: Db, id: string, raw: unknown): Promise<void> {
  const { move } = moveSchema.parse(raw);
  const { data: card } = await db.from("video_book_items").select("id, book_id, section").eq("id", id).maybeSingle();
  if (!card) throw missingCard();
  const { data: row, error } = await db.from("video_book_items").select("id, position").eq("book_id", card.book_id).eq("section", card.section).order("position").order("created_at").limit(300);
  if (error) throw fromDbError(error);
  const list = row ?? [];
  const from = list.findIndex((x) => x.id === id);
  const to = move === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= list.length) return;
  const next = [...list];
  [next[from], next[to]] = [next[to]!, next[from]!];
  // Usually two rows; more only when positions had gaps or repeats (a card removed or added at the same time).
  const changed = next.map((x, i) => ({ id: x.id, position: i, was: x.position })).filter((x) => x.position !== x.was);
  const results = await Promise.all(changed.map((x) => db.from("video_book_items").update({ position: x.position }).eq("id", x.id)));
  const bad = results.find((r) => r.error);
  if (bad?.error) throw fromDbError(bad.error);
}

export async function deleteCard(db: Db, creatorId: string, id: string): Promise<void> {
  const [{ data: card }, { data: media }] = await Promise.all([db.from("video_book_items").select("id").eq("id", id).maybeSingle(), db.from("video_book_media").select("object_id, thumb_object_id").eq("item_id", id).limit(100)]);
  if (!card) throw missingCard();
  const service = serviceClient();
  const del = await service.from("video_book_items").delete().eq("id", id).eq("creator_id", creatorId);
  if (del.error) throw fromDbError(del.error);
  await removeObjects(service, creatorId, media ?? []);
}

// --- Saved books --------------------------------------------------------------------------------------------------

const savedCardSchema = z.object({
  section: z.enum(BOOK_SECTIONS),
  name: cardText.name,
  meta: cardText.meta.default(""),
  about: cardText.about.default(""),
  description: cardText.description.default(""),
  needs: z.string().trim().max(400).default(""),
  lines: cardText.lines.default([]),
  options: z.array(z.object({ name: z.string().trim().min(1).max(120), hint: z.string().trim().max(200).default("") })).max(6).default([]),
  choice: cardText.choice.default(""),
  seconds: cardText.seconds.default(null),
  /** Places in the list of cards. */
  uses: z.array(z.number().int().min(0)).max(20).default([]),
  sketch: z.enum(SOUND_SKETCHES).nullable().default(null),
  notes: cardText.notes.default(""),
  link: cardText.link.default(""),
});
export const savedBookSchema = z.object({
  book: z.object({ ...bookFields, kind: z.enum(keys(VIDEO_KINDS)), story: bookFields.story.default(""), lookNotes: bookFields.lookNotes.default(""), language: bookFields.language.default("") }),
  cards: z.array(savedCardSchema).max(250, "A reference book holds up to 250 cards."),
});

/** A new book from a saved one: its words now, its files after. Returns the cards' ids in the order they came. */
export async function importVideoBook(db: Db, creatorId: string, raw: unknown): Promise<{ book: { id: string }; cardIds: string[] }> {
  const { book: b, cards } = savedBookSchema.parse(raw);
  const { data: book, error } = await db
    .from("video_books")
    .insert({ creator_id: creatorId, kind: b.kind, title: b.title, story: b.story, look: b.look, look_notes: b.lookNotes, language: b.language, duration_s: b.durationS, aspect: b.aspect })
    .select("id")
    .single();
  if (error) throw limited(error, "You can keep up to 50 reference books. Delete one to bring another in.");
  const cardIds: string[] = new Array(cards.length).fill("");
  const count = new Map<BookSection, number>();
  const placed = cards.map((card, at) => {
    const position = count.get(card.section) ?? 0;
    count.set(card.section, position + 1);
    return { card, at, position };
  });
  try {
    // Shots last: they point at the cards used in them.
    for (const part of [placed.filter((x) => x.card.section !== "shot"), placed.filter((x) => x.card.section === "shot")]) {
      if (!part.length) continue;
      const rows = part.map(({ card, position }) => ({ ...card, uses: card.section === "shot" ? card.uses.map((u) => cardIds[u]).filter((u): u is string => !!u) : [], position, book_id: book.id, creator_id: creatorId }));
      const ins = await db.from("video_book_items").insert(rows).select("id, section, position");
      if (ins.error) throw fromDbError(ins.error);
      const ids = new Map(ins.data.map((r) => [`${r.section}:${r.position}`, r.id]));
      for (const x of part) cardIds[x.at] = ids.get(`${x.card.section}:${x.position}`)!;
    }
  } catch (e) {
    await deleteVideoBook(db, creatorId, book.id).catch(() => undefined); // no half-made book is left behind
    throw e;
  }
  return { book: { id: book.id }, cardIds };
}

// --- Files --------------------------------------------------------------------------------------------------------

export const uploadSchema = z.object({ name: z.string().max(300), size: z.number().int().positive() });

/** A signed, single-use upload URL into the creator's own incoming folder. Nothing is kept until `addMedia`. */
export async function prepareMediaUpload(creatorId: string, raw: unknown): Promise<{ path: string; token: string }> {
  const { name, size } = uploadSchema.parse(raw);
  if (size > SIZE_LIMITS.video) throw new DomainError("payload_too_large", `“${name.slice(0, 80)}” is over ${SIZE_LIMITS.video / 1024 / 1024} MB. Try a smaller copy.`);
  const path = incomingPath(creatorId);
  const { data, error } = await serviceClient().storage.from(MATERIAL_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new DomainError("provider_failed", "We couldn't prepare the upload. Please try again.");
  return { path, token: data.token };
}

export const addMediaSchema = z.object({ path: z.string().max(300), name: z.string().max(300).default(""), itemId: z.string().uuid().nullable().default(null), notes: z.string().trim().max(1000, "Keep the note under 1,000 characters.").default(""), /** Follow this picture. */ master: z.boolean().default(false) });

/**
 * Keep an uploaded file: on a card (pictures for what is seen, sound or video for what is heard) or, without a card, as
 * a cut of the video. What it is comes from its bytes. Pictures are re-drawn, which drops their metadata and location.
 */
export async function addMedia(db: Db, creatorId: string, bookId: string, raw: unknown): Promise<string> {
  const input = addMediaSchema.parse(raw);
  if (!isOwnIncomingPath(creatorId, input.path)) throw new DomainError("forbidden", "That upload doesn't belong to you.");
  const service = serviceClient();
  const storage = service.storage.from(MATERIAL_BUCKET);
  try {
    const [book, item] = await Promise.all([db.from("video_books").select("id").eq("id", bookId).maybeSingle(), input.itemId ? db.from("video_book_items").select("section").eq("id", input.itemId).eq("book_id", bookId).maybeSingle() : null]);
    if (!book.data) throw missingBook();
    if (item && !item.data) throw missingCard();
    const dl = await storage.download(input.path);
    if (dl.error || !dl.data) throw new DomainError("validation", "We couldn't find that upload. Please try again.");
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    const name = safeFilename(input.name) ?? "";
    const info = await inspectUpload(bytes, name);
    const heard = item?.data?.section === "voice" || item?.data?.section === "sound";
    if (!item && info.kind !== "video") throw new DomainError("unsupported_media", "A cut is a video file. Try an MP4, MOV or WebM.");
    if (item && heard && info.kind !== "audio" && info.kind !== "video") throw new DomainError("unsupported_media", "This card takes sound: an MP3, M4A, WAV or a short video.");
    if (item && !heard && info.kind !== "image") throw new DomainError("unsupported_media", "This card takes pictures: a JPEG, PNG, WebP or HEIC.");
    if (info.kind === "image") {
      const id = await keepPicture(service, creatorId, { bookId, itemId: input.itemId, bytes, name, origin: "upload", notes: input.notes });
      await storage.remove([input.path]);
      if (input.master && input.itemId) await updateCard(db, input.itemId, { masterId: id });
      return id;
    }
    const objectId = await register(service, creatorId, { path: input.path, mime: info.mime, size: info.size, sha256: info.sha256, name });
    const { data, error } = await service.from("video_book_media").insert({ book_id: bookId, item_id: input.itemId, creator_id: creatorId, kind: info.kind, object_id: objectId, name: name.replace(/\.[a-z0-9]{2,5}$/i, ""), notes: input.notes }).select("id").single();
    if (error) {
      await service.from("storage_objects").delete().eq("id", objectId).eq("creator_id", creatorId);
      throw limited(error, input.itemId ? "A card holds up to 12 files. Remove one to add another." : "A book keeps up to 20 cuts. Remove one to add another.");
    }
    return data.id;
  } catch (e) {
    await storage.remove([input.path]).catch(() => undefined); // nothing is left behind when it wasn't kept
    throw e;
  }
}

export const mediaUpdateSchema = z.object({ name: z.string().trim().max(200, "Keep the name under 200 characters."), notes: z.string().trim().max(1000, "Keep the note under 1,000 characters.") }).partial().refine((v) => Object.keys(v).length > 0, "Nothing to change.");

export async function updateMedia(db: Db, creatorId: string, id: string, raw: unknown): Promise<void> {
  const patch = mediaUpdateSchema.parse(raw);
  await ownMedia(db, id);
  const { error } = await serviceClient().from("video_book_media").update(patch).eq("id", id).eq("creator_id", creatorId);
  if (error) throw fromDbError(error);
}

export async function deleteMedia(db: Db, creatorId: string, id: string): Promise<void> {
  const media = await ownMedia(db, id);
  const service = serviceClient();
  const { error } = await service.from("video_book_media").delete().eq("id", id).eq("creator_id", creatorId);
  if (error) throw fromDbError(error);
  await removeObjects(service, creatorId, [media]);
}

// --- Pictures made here -------------------------------------------------------------------------------------------

/** Queue a picture for a card, from its prompt. Returns the work to run after the response. */
export async function startPicture(db: Db, creatorId: string, itemId: string): Promise<{ mediaId: string; run: () => Promise<void> }> {
  if (!(await platformImageProvider()).live) throw new DomainError("provider_unavailable", "Image generation isn't connected.");
  const { data: item, error } = await db.from("video_book_items").select("id, book_id, section, description, about").eq("id", itemId).maybeSingle();
  if (error) throw fromDbError(error);
  if (!item) throw missingCard();
  if (item.section === "voice" || item.section === "sound") throw new DomainError("validation", "Pictures are for what is seen.");
  if (!item.description.trim() && !item.about.trim()) throw new DomainError("validation", "Say how it looks first, then a picture can be made.");
  const service = serviceClient();
  // Earlier tries that failed or were lost make room for this one.
  await service.from("video_book_media").delete().eq("item_id", itemId).eq("creator_id", creatorId).or(`status.eq.failed,and(status.eq.making,created_at.lt."${new Date(Date.now() - MAKING_STALE_MS).toISOString()}")`);
  const ins = await service
    .from("video_book_media")
    .insert({ book_id: item.book_id, item_id: itemId, creator_id: creatorId, kind: "image", status: "making", origin: "generated", prompt_version: VIDEO_BOOK_PROMPT_VERSION })
    .select("id")
    .single();
  if (ins.error?.code === "23505") throw new DomainError("conflict", "A picture is already being made for this card.");
  if (ins.error) throw limited(ins.error, "A card holds up to 12 files. Remove one to make another.");
  const mediaId = ins.data.id;
  return { mediaId, run: () => runPicture(creatorId, item.book_id, itemId, mediaId) };
}

async function runPicture(creatorId: string, bookId: string, itemId: string, mediaId: string): Promise<void> {
  const service = serviceClient();
  try {
    const [{ data: book }, { data: rows }, { data: media }] = await Promise.all([
      service.from("video_books").select("kind, title, look, look_notes, language, aspect").eq("id", bookId).eq("creator_id", creatorId).single(),
      service.from("video_book_items").select("id, section, name, meta, about, description, lines, choice, seconds, uses, master_media_id").eq("book_id", bookId).eq("creator_id", creatorId).order("position").limit(300),
      service.from("video_book_media").select("id, item_id, object_id").eq("book_id", bookId).eq("creator_id", creatorId).eq("kind", "image").eq("status", "ready").order("created_at").limit(1000),
    ]);
    const items = (rows ?? []).map((r) => ({ ...r, section: r.section as BookSection, seconds: r.seconds === null ? null : Number(r.seconds) }));
    const item = items.find((i) => i.id === itemId);
    if (!book || !item) return;
    const master = (i: (typeof items)[number]) => {
      const own = (media ?? []).filter((m) => m.item_id === i.id);
      return (own.find((m) => m.id === i.master_media_id) ?? own[0])?.object_id ?? null;
    };
    // The master pictures of who and what is in the shot keep faces and places the same; a card's own master does for itself.
    const wanted = [item, ...(item.section === "shot" ? usedItems(item.uses, items) : [])].map((i) => ({ label: i.name, object: master(i) })).filter((r): r is { label: string; object: string } => !!r.object).slice(0, 5);
    const references = (await Promise.all(wanted.map(async (r) => ({ label: r.label, image: await referenceImage(service, creatorId, r.object) })))).filter((r): r is { label: string; image: ImageReference } => !!r.image);
    const provider = await platformImageProvider();
    const words = { kind: book.kind, title: book.title, look: book.look, lookNotes: book.look_notes, language: book.language, aspect: book.aspect };
    const out = await makeBookPicture(provider, { model: resolveImageModel({ qualityIntent: "standard", purpose: "creation" }), section: item.section, aspect: book.aspect, prompt: itemPrompt(words, item, items), references });
    await keepPicture(service, creatorId, { bookId, itemId, bytes: out.image.bytes, name: item.name, origin: "generated", mediaId, provider: provider.name, model: out.model });
  } catch (e) {
    const code = isDomainError(e) ? e.code : "internal";
    log("warn", "video_books.picture_failed", { mediaId, code });
    await service.from("video_book_media").update({ status: "failed", error_code: code }).eq("id", mediaId).eq("creator_id", creatorId);
  }
}

async function referenceImage(service: Db, creatorId: string, objectId: string): Promise<ImageReference | null> {
  const { data: o } = await service.from("storage_objects").select("bucket, path").eq("id", objectId).eq("creator_id", creatorId).eq("security_status", "clean").maybeSingle();
  const dl = o ? await service.storage.from(o.bucket).download(o.path) : null;
  if (!dl?.data) return null;
  const small = await sharp(new Uint8Array(await dl.data.arrayBuffer())).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return { mimeType: "image/jpeg", dataBase64: small.toString("base64") };
}

// --- On to a Creation ---------------------------------------------------------------------------------------------

/** Start a Video Creation from the book's shots: each becomes a shot of its storyboard, with its line, camera and length. */
export async function creationFromBook(db: Db, creatorId: string, bookId: string): Promise<{ id: string; artifactType: string }> {
  const book = await videoBook(db, bookId);
  if (!book) throw missingBook();
  const shots = book.items.filter((i) => i.section === "shot").slice(0, MAX_SHOTS);
  if (!shots.length) throw new DomainError("validation", "Add a shot first: the storyboard is made from your shots.");
  const storyboard: Storyboard = {
    kind: "storyboard",
    shots: shots.map((s) => ({
      ...blankShot((s.about || s.description || s.name).slice(0, 1000)),
      direction: [s.name, s.meta].filter(Boolean).join(". ").slice(0, 500),
      seconds: Math.min(SHOT_SECONDS.max, Math.max(SHOT_SECONDS.min, Math.round(s.seconds ?? SHOT_SECONDS.default))),
    })),
  };
  const artifact = await createArtifact(db, creatorId, {
    artifactType: MODE_DEFAULT_TYPE.video,
    title: book.title,
    content: storyboardText(storyboard),
    structuredContent: storyboard as unknown as Record<string, unknown>,
    label: "From the reference book",
    authorKind: "creator",
    provenance: { origin: "typed" },
    generationMetadata: { videoBookId: bookId },
  });
  return { id: artifact.id, artifactType: artifact.artifact_type };
}

// --- Helpers ------------------------------------------------------------------------------------------------------

const missingBook = () => new DomainError("not_found", "We couldn't find that reference book.");
const missingCard = () => new DomainError("not_found", "We couldn't find that card.");
type DbError = Parameters<typeof fromDbError>[0];
const limited = (error: DbError & { code?: string }, message: string) => (error.code === "54000" ? new DomainError("validation", message) : fromDbError(error));

async function ownBook(db: Db, id: string) {
  const { data, error } = await db.from("video_books").select("id").eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw missingBook();
}

async function ownMedia(db: Db, id: string) {
  const { data, error } = await db.from("video_book_media").select("object_id, thumb_object_id").eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new DomainError("not_found", "We couldn't find that file.");
  return data;
}

async function register(service: Db, creatorId: string, f: { path: string; mime: string; size: number; sha256: string; name: string }): Promise<string> {
  const { data, error } = await service
    .from("storage_objects")
    .insert({ creator_id: creatorId, bucket: MATERIAL_BUCKET, path: f.path, mime_type: f.mime, size_bytes: f.size, sha256: f.sha256, original_filename: f.name || null, security_status: "clean", privacy: "creator_private" })
    .select("id")
    .single();
  if (error || !data) throw new DomainError("provider_failed", "We couldn't save that file. Please try again.");
  return data.id;
}

/** Store a picture as a master (2048 px) and a thumbnail, upright and without metadata, and add or finish its row. */
async function keepPicture(service: Db, creatorId: string, p: { bookId: string; itemId: string | null; bytes: Uint8Array; name: string; origin: "upload" | "generated"; notes?: string; mediaId?: string; provider?: string; model?: string }): Promise<string> {
  let files: Array<{ path: string; bytes: Uint8Array }>;
  try {
    const base = sharp(p.bytes, { failOn: "error", limitInputPixels: 80_000_000 }).rotate();
    const size = (edge: number, quality: number) => base.clone().resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer();
    const [master, thumb] = await Promise.all([size(2048, 86), size(640, 78)]);
    const key = `${creatorId}/video-books/${randomUUID()}`;
    files = [
      { path: `${key}.webp`, bytes: new Uint8Array(master) },
      { path: `${key}-thumb.webp`, bytes: new Uint8Array(thumb) },
    ];
  } catch {
    throw new DomainError("unsupported_media", "We couldn't read that picture. Try a JPEG, PNG, WebP or HEIC photo.");
  }
  const stored: string[] = [];
  const ids: string[] = [];
  try {
    for (const f of files) {
      const up = await service.storage.from(MATERIAL_BUCKET).upload(f.path, f.bytes, { contentType: "image/webp" });
      if (up.error) throw new DomainError("provider_failed", "We couldn't save that picture. Please try again.");
      stored.push(f.path);
      ids.push(await register(service, creatorId, { path: f.path, mime: "image/webp", size: f.bytes.byteLength, sha256: sha256Hex(f.bytes), name: p.name }));
    }
    const row = { status: "ready", object_id: ids[0]!, thumb_object_id: ids[1]!, name: p.name.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 200), origin: p.origin, provider: p.provider ?? null, model: p.model ?? null };
    const q = p.mediaId
      ? service.from("video_book_media").update(row).eq("id", p.mediaId).eq("creator_id", creatorId)
      : service.from("video_book_media").insert({ ...row, notes: p.notes ?? "", book_id: p.bookId, item_id: p.itemId, creator_id: creatorId, kind: "image" });
    const { data, error } = await q.select("id").maybeSingle();
    if (error) throw limited(error, "A card holds up to 12 files. Remove one to add another.");
    if (!data) throw missingCard(); // removed while its picture was being made
    return data.id;
  } catch (e) {
    if (ids.length) await service.from("storage_objects").delete().in("id", ids).eq("creator_id", creatorId);
    if (stored.length) await service.storage.from(MATERIAL_BUCKET).remove(stored);
    throw e;
  }
}

async function removeObjects(service: Db, creatorId: string, media: Array<{ object_id: string | null; thumb_object_id: string | null }>): Promise<void> {
  const ids = media.flatMap((m) => [m.object_id, m.thumb_object_id]).filter((x): x is string => !!x);
  // In parts: a full book can hold thousands of files, and ids travel in the address.
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const { data: objs } = await service.from("storage_objects").select("id, path").in("id", part).eq("creator_id", creatorId);
    if (!objs?.length) continue;
    const gone = await service.storage.from(MATERIAL_BUCKET).remove(objs.map((o) => o.path));
    await removeSmallPictures(service, creatorId, objs.map((o) => o.id));
    if (gone.error) log("warn", "video_books.files_left", { count: objs.length });
    else await service.from("storage_objects").delete().in("id", objs.map((o) => o.id)).eq("creator_id", creatorId);
  }
}
