import "server-only";
import { log, PICTURE_SIZES, type PictureSize } from "@wonder/core";
import { MATERIAL_BUCKET } from "@wonder/creator-library";
import type { Db } from "@wonder/db";
import sharp from "sharp";

/**
 * Small versions of stored pictures (docs/performance.md › Small pictures), made the first time one is asked for, so
 * pictures brought in before this existed get theirs too. They are copies, not files of their own: no row, a name worked
 * out from the original's id, and deleted with it. They live under `_small/`, where storage policies let nobody but the
 * server read or write (a creator's own folder is writable by that creator, and these are served without a new check).
 */

export interface StoredPicture {
  id: string;
  creator_id: string;
  bucket: string;
  path: string;
  mime_type: string;
  size_bytes: number;
}

/** Still pictures only: a GIF would lose its movement. */
const RESIZABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
/** Already light enough: another copy would save nothing worth a request. */
const LIGHT_BYTES = 40_000;
const MAX_BYTES = 50 * 1024 * 1024;
/** A wall of new pictures asks for all of them at once; each holds its original in memory while it's made. */
const AT_ONCE = 4;

const smallPath = (creatorId: string, objectId: string, size: PictureSize) => `_small/${creatorId}/${objectId}-${size}.webp`;

export const canShrink = (o: Pick<StoredPicture, "mime_type" | "size_bytes">) => RESIZABLE.has(o.mime_type) && o.size_bytes > LIGHT_BYTES && o.size_bytes <= MAX_BYTES;

/** Upright, never enlarged, without metadata (location included). */
export async function shrink(bytes: Uint8Array, size: PictureSize): Promise<Uint8Array> {
  const out = await sharp(bytes, { failOn: "error", limitInputPixels: 120_000_000 })
    .rotate()
    .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  return new Uint8Array(out);
}

let running = 0;
const waiting: Array<() => void> = [];
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next(); // hands its place over
    else running--;
  }
}

async function make(service: Db, o: StoredPicture, size: PictureSize): Promise<string | null> {
  const path = smallPath(o.creator_id, o.id, size);
  try {
    const dl = await service.storage.from(o.bucket).download(o.path);
    if (dl.error || !dl.data) throw new Error("download");
    const small = await shrink(new Uint8Array(await dl.data.arrayBuffer()), size);
    const up = await service.storage.from(MATERIAL_BUCKET).upload(path, small, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
    if (up.error) throw new Error("upload");
    return path;
  } catch (e) {
    // The original is shown instead, so nobody is without their picture.
    log("warn", "small_picture.failed", { size, mime: o.mime_type, reason: e instanceof Error ? e.message.slice(0, 80) : "unknown" });
    return null;
  }
}

const making = new Map<string, Promise<string | null>>();

/** A storage address for the small version, made now if it isn't there yet. Null: show the original. */
export async function smallPictureUrl(service: Db, o: StoredPicture, size: PictureSize, expiresIn: number): Promise<string | null> {
  if (!canShrink(o)) return null;
  const path = smallPath(o.creator_id, o.id, size);
  const sign = async () => (await service.storage.from(MATERIAL_BUCKET).createSignedUrl(path, expiresIn)).data?.signedUrl ?? null;
  const there = await sign();
  if (there) return there;
  let job = making.get(path);
  if (!job) {
    job = inTurn(() => make(service, o, size)).finally(() => making.delete(path));
    making.set(path, job);
  }
  return (await job) ? sign() : null;
}

/** Delete the small versions of files that are being deleted. Never fails the deletion that called it. */
export async function removeSmallPictures(service: Db, creatorId: string, objectIds: string[]): Promise<void> {
  const paths = objectIds.flatMap((id) => PICTURE_SIZES.map((s) => smallPath(creatorId, id, s)));
  for (let i = 0; i < paths.length; i += 300) {
    const { error } = await service.storage.from(MATERIAL_BUCKET).remove(paths.slice(i, i + 300));
    if (error) log("warn", "small_picture.left_behind", { count: Math.min(300, paths.length - i) });
  }
}

/** Every small version of a creator's pictures, when the account goes. */
export async function removeAllSmallPictures(service: Db, creatorId: string): Promise<void> {
  const store = service.storage.from(MATERIAL_BUCKET);
  const folder = `_small/${creatorId}`;
  for (let round = 0; round < 100; round++) {
    const { data } = await store.list(folder, { limit: 1000 });
    if (!data?.length) return;
    const { error } = await store.remove(data.map((f) => `${folder}/${f.name}`));
    if (error) break;
  }
  log("warn", "small_picture.left_behind", { account: true });
}
