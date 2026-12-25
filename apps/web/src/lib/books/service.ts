import "server-only";
import { DomainError, fromDbError, log } from "@wonder/core";
import { mediaLink, safeFilename, sha256Hex } from "@wonder/core/server";
import type { Db } from "@wonder/db";
import { MATERIAL_BUCKET } from "@wonder/creator-library";
import { incomingPath, isOwnIncomingPath } from "@wonder/creator-send";
import sharp from "sharp";
import { z } from "zod";
import { removeSmallPictures } from "../small-pictures";
import { serviceClient } from "../supabase/service";
import { attachmentName, BOOK_MAX_BYTES, BOOKS_PER_UPLOAD, FORMAT_MIME, effectiveKindleStatus, kindleAddress, kindleMaxBytes, SENDING_STALE_MS, type BookFormat, type KindleError, type KindleStatus } from "./formats";
import { inspectBook } from "./inspect";
import { kindleSender, sendToKindle } from "./kindle-mail";
import { platformEnv } from "../platform-connections";

/**
 * Books (docs/books.md): a creator's private shelf. The browser uploads straight to the creator's own incoming folder
 * (request bodies are capped); nothing is a book until the server has read the bytes and checked what they are. The
 * row goes in through the creator's RLS-scoped client. Kindle delivery state is pipeline-owned: only the server writes
 * it, through the service client, always scoped by the server-resolved creator id.
 */

export const BOOK_COLUMNS = "id, title, author, format, size_bytes, cover_object_id, reading_position, reading_progress, last_read_at, kindle_status, kindle_error, kindle_requested_at, kindle_sent_at, kindle_sent_to, created_at" as const;
export const BOOKS_PAGE = 60;

export interface Book {
  id: string;
  title: string;
  author: string | null;
  format: BookFormat;
  sizeBytes: number;
  cover: string | null;
  progress: number;
  position: string | null;
  lastReadAt: string | null;
  kindle: { status: KindleStatus; error: KindleError | null; sentAt: string | null; sentTo: string | null };
  createdAt: string;
}

type Row = {
  id: string;
  title: string;
  author: string | null;
  format: string;
  size_bytes: number;
  cover_object_id: string | null;
  reading_position: string | null;
  reading_progress: number;
  last_read_at: string | null;
  kindle_status: string;
  kindle_error: string | null;
  kindle_requested_at: string | null;
  kindle_sent_at: string | null;
  kindle_sent_to: string | null;
  created_at: string;
};

const toBook = (r: Row): Book => {
  const status = effectiveKindleStatus(r.kindle_status as KindleStatus, r.kindle_requested_at);
  return {
    id: r.id,
    title: r.title,
    author: r.author,
    format: r.format as BookFormat,
    sizeBytes: Number(r.size_bytes),
    // Covers are the creator's own clean images; the link is signed and only handed out after this RLS-checked read.
    cover: r.cover_object_id ? mediaLink(r.cover_object_id) : null,
    progress: r.reading_progress,
    position: r.reading_position,
    lastReadAt: r.last_read_at,
    kindle: { status, error: status === "failed" ? ((r.kindle_error as KindleError | null) ?? "send_failed") : null, sentAt: r.kindle_sent_at, sentTo: r.kindle_sent_to },
    createdAt: r.created_at,
  };
};

/** The shelf, newest first, one page at a time (`before` is the last book's `createdAt`). */
export async function listBooks(db: Db, creatorId: string, before?: string | null): Promise<{ books: Book[]; next: string | null }> {
  let q = db.from("creator_books").select(BOOK_COLUMNS).eq("creator_id", creatorId).order("created_at", { ascending: false }).limit(BOOKS_PAGE + 1);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw fromDbError(error);
  const rows = (data ?? []) as Row[];
  const page = rows.slice(0, BOOKS_PAGE);
  return { books: page.map(toBook), next: rows.length > BOOKS_PAGE ? page[page.length - 1]!.created_at : null };
}

/** The book the creator had open last, if they have started one and not finished it. */
export async function continueReading(db: Db, creatorId: string): Promise<Book | null> {
  const { data, error } = await db.from("creator_books").select(BOOK_COLUMNS).eq("creator_id", creatorId).not("last_read_at", "is", null).lt("reading_progress", 0.995).order("last_read_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw fromDbError(error);
  return data ? toBook(data as Row) : null;
}

/** One book with a short-lived link to its file, for the reader. Null when it isn't the caller's (RLS). */
export async function bookForReading(db: Db, id: string): Promise<{ book: Book; fileUrl: string | null } | null> {
  const { data, error } = await db.from("creator_books").select(`${BOOK_COLUMNS}, creator_id, object_id`).eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) return null;
  const service = serviceClient();
  const { data: obj } = await service.from("storage_objects").select("bucket, path").eq("id", data.object_id).eq("creator_id", data.creator_id).maybeSingle();
  const signed = obj ? await service.storage.from(obj.bucket).createSignedUrl(obj.path, 3600) : null;
  return { book: toBook(data as unknown as Row), fileUrl: signed?.data?.signedUrl ?? null };
}

/**
 * A short-lived link that downloads one of the caller's books under its title, for Send to Kindle by the creator's own
 * Amazon account (the phone's share menu → Kindle app, or Amazon's Send to Kindle page). Null when it isn't theirs.
 */
export async function bookDownload(db: Db, id: string): Promise<{ url: string; name: string; mime: string; format: BookFormat } | null> {
  const { data, error } = await db.from("creator_books").select("title, format, creator_id, object_id").eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) return null;
  const service = serviceClient();
  const { data: obj } = await service.from("storage_objects").select("bucket, path").eq("id", data.object_id).eq("creator_id", data.creator_id).maybeSingle();
  if (!obj) return null;
  const format = data.format as BookFormat;
  const name = attachmentName(data.title, format);
  const signed = await service.storage.from(obj.bucket).createSignedUrl(obj.path, 600, { download: name });
  return signed.data?.signedUrl ? { url: signed.data.signedUrl, name, mime: FORMAT_MIME[format], format } : null;
}

export const uploadsSchema = z.object({ files: z.array(z.object({ name: z.string().max(300), size: z.number().int().positive() })).min(1).max(BOOKS_PER_UPLOAD) });

/** Signed, single-use upload URLs into the creator's own incoming folder. Nothing is registered until `addBook`. */
export async function prepareBookUploads(creatorId: string, raw: unknown): Promise<Array<{ name: string; path: string; token: string }>> {
  const { files } = uploadsSchema.parse(raw);
  const big = files.find((f) => f.size > BOOK_MAX_BYTES);
  if (big) throw new DomainError("payload_too_large", `“${big.name.slice(0, 80)}” is over ${Math.round(BOOK_MAX_BYTES / 1024 / 1024)} MB, the most a Kindle address accepts.`);
  const service = serviceClient();
  return Promise.all(
    files.map(async (f) => {
      const path = incomingPath(creatorId);
      const { data, error } = await service.storage.from(MATERIAL_BUCKET).createSignedUploadUrl(path);
      if (error || !data) throw new DomainError("provider_failed", "We couldn't prepare the upload. Please try again.");
      return { name: f.name, path, token: data.token };
    }),
  );
}

/** A cover as stored: upright, at most 600×900, metadata stripped. Null when the picture can't be read. */
async function coverImage(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const out = await sharp(bytes, { failOn: "error", limitInputPixels: 40_000_000 }).rotate().resize({ width: 600, height: 900, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

const COVER_UPLOAD_MAX = 3 * 1024 * 1024;

/**
 * Turn an uploaded file into a book on the shelf. `cover` is an optional picture of the first page that the browser
 * drew (a PDF carries no cover of its own); it is treated like any upload and re-encoded.
 */
export async function addBook(db: Db, creatorId: string, input: { path: string; name?: string | null; cover?: Uint8Array | null; meta?: { title: string; author: string | null } | null }): Promise<Book> {
  if (!isOwnIncomingPath(creatorId, input.path)) throw new DomainError("forbidden", "That upload doesn't belong to you.");
  const service = serviceClient();
  const storage = service.storage.from(MATERIAL_BUCKET);
  const dl = await storage.download(input.path);
  if (dl.error || !dl.data) throw new DomainError("validation", "We couldn't find that upload. Please try again.");
  const stored: string[] = [input.path];
  const objectIds: string[] = [];
  try {
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    const name = safeFilename(input.name);
    const info = await inspectBook(bytes, name);
    const given = input.cover && input.cover.byteLength <= COVER_UPLOAD_MAX ? input.cover : null;
    const cover = info.cover || given ? await coverImage((info.cover ?? given)!) : null;

    const register = async (path: string, mime: string, size: number, sha256: string, filename: string | null) => {
      const { data, error } = await service
        .from("storage_objects")
        .insert({ creator_id: creatorId, bucket: MATERIAL_BUCKET, path, mime_type: mime, size_bytes: size, sha256, original_filename: filename, security_status: "clean", privacy: "creator_private" })
        .select("id")
        .single();
      if (error || !data) throw new DomainError("provider_failed", "We couldn't save that book. Please try again.");
      objectIds.push(data.id);
      return data.id;
    };
    const objectId = await register(input.path, info.mime, info.size, info.sha256, name);
    let coverId: string | null = null;
    if (cover) {
      const coverPath = `${input.path}-cover.webp`;
      const up = await storage.upload(coverPath, cover, { contentType: "image/webp" });
      if (!up.error) {
        stored.push(coverPath);
        coverId = await register(coverPath, "image/webp", cover.byteLength, sha256Hex(cover), "cover");
      }
    }
    const { data, error } = await db
      .from("creator_books")
      .insert({
        creator_id: creatorId,
        object_id: objectId,
        cover_object_id: coverId,
        // A found book's catalogue title and author (already plain strings) win over what a scan says about itself.
        title: (input.meta?.title || info.title).slice(0, 200),
        author: (input.meta ? input.meta.author : info.author)?.slice(0, 200) || null,
        format: info.format,
        size_bytes: info.size,
      })
      .select(BOOK_COLUMNS)
      .single();
    if (error) throw error.code === "54000" ? new DomainError("validation", "Your shelf holds up to 500 books. Remove one to add another.") : fromDbError(error);
    return toBook(data as Row);
  } catch (e) {
    // Leave nothing behind when the book didn't make it onto the shelf.
    if (objectIds.length) await service.from("storage_objects").delete().in("id", objectIds).eq("creator_id", creatorId);
    await storage.remove(stored);
    throw e;
  }
}

export const bookUpdateSchema = z
  .object({
    title: z.string().trim().min(1, "Give the book a title.").max(200, "Keep the title under 200 characters."),
    author: z.string().trim().max(200, "Keep the author under 200 characters.").nullable(),
    position: z.string().max(500),
    progress: z.number().min(0).max(1),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change.");

/** Rename a book, or keep the creator's place in it. */
export async function updateBook(db: Db, id: string, raw: unknown): Promise<void> {
  const input = bookUpdateSchema.parse(raw);
  const reading = input.position !== undefined || input.progress !== undefined;
  const { data, error } = await db
    .from("creator_books")
    .update({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.author !== undefined ? { author: input.author || null } : {}),
      ...(input.position !== undefined ? { reading_position: input.position } : {}),
      ...(input.progress !== undefined ? { reading_progress: input.progress } : {}),
      ...(reading ? { last_read_at: new Date().toISOString() } : {}),
    })
    .eq("id", id)
    .select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw new DomainError("not_found", "We couldn't find that book.");
}

/** Take a book off the shelf and delete its files. */
export async function removeBook(db: Db, creatorId: string, id: string): Promise<void> {
  const { data, error } = await db.from("creator_books").delete().eq("id", id).eq("creator_id", creatorId).select("object_id, cover_object_id");
  if (error) throw fromDbError(error);
  const row = data?.[0];
  if (!row) throw new DomainError("not_found", "We couldn't find that book.");
  const service = serviceClient();
  const ids = [row.object_id, row.cover_object_id].filter((x): x is string => !!x);
  const { data: objs } = await service.from("storage_objects").select("id, bucket, path").in("id", ids).eq("creator_id", creatorId);
  if (objs?.length) {
    await service.storage.from(MATERIAL_BUCKET).remove(objs.map((o) => o.path));
    await removeSmallPictures(service, creatorId, objs.map((o) => o.id));
    await service.from("storage_objects").delete().in("id", objs.map((o) => o.id)).eq("creator_id", creatorId);
  }
}

// --- Kindle -------------------------------------------------------------------------------------------------------

export interface KindleSettings {
  email: string | null;
  autoSend: boolean;
  /** The address books are sent from, which the creator approves in their Amazon account. Null: not connected. */
  sender: string | null;
  maxBytes: number;
}

export async function getKindleSettings(db: Db, creatorId: string): Promise<KindleSettings> {
  const { data, error } = await db.from("creator_kindle_settings").select("kindle_email, auto_send").eq("creator_id", creatorId).maybeSingle();
  if (error) throw fromDbError(error);
  // The mailbox may be set in Platform admin › Platform connections (saved wins) or in the environment.
  const env = await platformEnv();
  return { email: data?.kindle_email ?? null, autoSend: data?.auto_send ?? true, sender: kindleSender(env), maxBytes: kindleMaxBytes(env) };
}

export const kindleSettingsSchema = z.object({ email: z.string().max(254).nullable(), autoSend: z.boolean().optional() });

/** Save the creator's Kindle address (or forget it, with `email: null`). */
export async function saveKindleSettings(db: Db, creatorId: string, raw: unknown): Promise<KindleSettings> {
  const input = kindleSettingsSchema.parse(raw);
  if (input.email === null || !input.email.trim()) {
    const { error } = await db.from("creator_kindle_settings").delete().eq("creator_id", creatorId);
    if (error) throw fromDbError(error);
    return getKindleSettings(db, creatorId);
  }
  const email = kindleAddress(input.email);
  if (!email) throw new DomainError("validation", "That doesn't look like a Kindle address. It ends in @kindle.com; you'll find it in your Amazon account under Devices.");
  const { error } = await db.from("creator_kindle_settings").upsert({ creator_id: creatorId, kindle_email: email, ...(input.autoSend !== undefined ? { auto_send: input.autoSend } : {}) }, { onConflict: "creator_id" });
  if (error) throw fromDbError(error);
  return getKindleSettings(db, creatorId);
}

const setKindleState = async (creatorId: string, id: string, patch: { kindle_status: KindleStatus; kindle_error?: KindleError | null; kindle_requested_at?: string; kindle_sent_at?: string; kindle_sent_to?: string }) => {
  const { error } = await serviceClient().from("creator_books").update(patch).eq("id", id).eq("creator_id", creatorId);
  if (error) log("error", "books.kindle_state_failed", { code: error.code });
};

/**
 * Mark one of the creator's books as on its way, once: a second ask while a send is under way is refused, so a double
 * tap never sends twice. Returns what `deliverToKindle` needs. What can be known up front (no address, not connected,
 * too large) is recorded as a failure the shelf shows, not thrown, when `quiet` (the automatic send after an upload).
 */
export async function claimKindleSend(db: Db, creatorId: string, id: string, opts: { quiet?: boolean } = {}): Promise<{ to: string } | null> {
  const [{ data: book, error }, settings] = await Promise.all([db.from("creator_books").select("id, size_bytes, kindle_status, kindle_requested_at").eq("id", id).eq("creator_id", creatorId).maybeSingle(), getKindleSettings(db, creatorId)]);
  if (error) throw fromDbError(error);
  if (!book) throw new DomainError("not_found", "We couldn't find that book.");
  const refuse = async (code: KindleError, message: string) => {
    await setKindleState(creatorId, id, { kindle_status: "failed", kindle_error: code });
    if (!opts.quiet) throw new DomainError(code === "not_connected" ? "provider_unavailable" : "validation", message);
    return null;
  };
  if (!settings.email) {
    // Nothing to report after an upload when no Kindle is set up: the book simply stays on the shelf.
    if (opts.quiet) return null;
    throw new DomainError("validation", "Add your Kindle address in Settings first.");
  }
  if (!settings.sender) return refuse("not_connected", "Sending to Kindle isn't connected.");
  if (Number(book.size_bytes) > settings.maxBytes) return refuse("too_large", `This book is too large to email to a Kindle (limit ${Math.round(settings.maxBytes / 1024 / 1024)} MB).`);

  const now = new Date();
  const stale = new Date(now.getTime() - SENDING_STALE_MS).toISOString();
  const { data: claimed, error: claimError } = await serviceClient()
    .from("creator_books")
    .update({ kindle_status: "sending", kindle_error: null, kindle_requested_at: now.toISOString() })
    .eq("id", id)
    .eq("creator_id", creatorId)
    .or(`kindle_status.neq.sending,kindle_requested_at.is.null,kindle_requested_at.lt.${stale}`)
    .select("id");
  if (claimError) throw fromDbError(claimError);
  if (!claimed?.length) {
    if (opts.quiet) return null;
    throw new DomainError("conflict", "This book is already on its way to your Kindle.");
  }
  return { to: settings.email };
}

/**
 * After a book lands on the shelf: when the creator has a Kindle address and automatic sending on, claim the send now
 * (so the shelf shows "sending") and hand back the delivery to run after the response.
 */
export async function kindleAfterAdd(db: Db, creatorId: string, book: Book): Promise<{ book: Book; deliver: (() => Promise<boolean>) | null }> {
  const settings = await getKindleSettings(db, creatorId);
  const claim = settings.email && settings.autoSend ? await claimKindleSend(db, creatorId, book.id, { quiet: true }) : null;
  if (!claim) return { book, deliver: null };
  return { book: { ...book, kindle: { ...book.kindle, status: "sending" } }, deliver: () => deliverToKindle(creatorId, book.id, claim.to) };
}

/** Email a claimed book to the Kindle address and record how it went. Runs after the response; never throws. */
export async function deliverToKindle(creatorId: string, id: string, to: string): Promise<boolean> {
  try {
    const service = serviceClient();
    const { data: book } = await service.from("creator_books").select("title, format, object_id").eq("id", id).eq("creator_id", creatorId).maybeSingle();
    const { data: obj } = book ? await service.from("storage_objects").select("bucket, path").eq("id", book.object_id).eq("creator_id", creatorId).maybeSingle() : { data: null };
    const dl = obj ? await service.storage.from(obj.bucket).download(obj.path) : null;
    if (!book || !dl?.data) {
      await setKindleState(creatorId, id, { kindle_status: "failed", kindle_error: "file_missing" });
      return false;
    }
    const result = await sendToKindle({ to, title: book.title, format: book.format as BookFormat, bytes: new Uint8Array(await dl.data.arrayBuffer()) }, await platformEnv());
    if (result.sent) await setKindleState(creatorId, id, { kindle_status: "sent", kindle_error: null, kindle_sent_at: new Date().toISOString(), kindle_sent_to: to });
    else await setKindleState(creatorId, id, { kindle_status: "failed", kindle_error: result.error });
    return result.sent;
  } catch (e) {
    log("error", "books.kindle_delivery_failed", { error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    await setKindleState(creatorId, id, { kindle_status: "failed", kindle_error: "send_failed" }).catch(() => undefined);
    return false;
  }
}
