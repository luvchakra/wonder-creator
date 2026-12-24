import type { Db } from "@wonder/db";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { canShrink, removeAllSmallPictures, removeSmallPictures, shrink, smallPictureUrl, type StoredPicture } from "./small-pictures";

const photo = (width: number, height: number, orientation?: number) => {
  const img = sharp({ create: { width, height, channels: 3, background: "#c98", noise: { type: "gaussian", mean: 128, sigma: 20 } } }).jpeg({ quality: 90 });
  return (orientation ? img.withMetadata({ orientation }).withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "15/1 29/1 0/1" } }) : img).toBuffer().then((b) => new Uint8Array(b));
};

/** Storage in memory, answering as the real one does: a missing file can't be signed. */
function storage(files: Map<string, Uint8Array>) {
  const calls = { download: 0, upload: 0 };
  const from = () => ({
    createSignedUrl: async (p: string) => (files.has(p) ? { data: { signedUrl: `signed:${p}` }, error: null } : { data: null, error: new Error("Object not found") }),
    download: async (p: string) => (calls.download++, files.has(p) ? { data: new Blob([files.get(p)! as BlobPart]), error: null } : { data: null, error: new Error("Object not found") }),
    upload: async (p: string, b: Uint8Array) => (calls.upload++, files.set(p, b), { error: null }),
    remove: async (ps: string[]) => (ps.forEach((p) => files.delete(p)), { error: null }),
    list: async (dir: string) => ({ data: [...files.keys()].filter((k) => k.startsWith(`${dir}/`)).map((k) => ({ name: k.slice(dir.length + 1) })), error: null }),
  });
  return { service: { storage: { from } } as unknown as Db, calls };
}
const pic = (over: Partial<StoredPicture> = {}): StoredPicture => ({ id: "obj", creator_id: "me", bucket: "creator-media", path: "me/original", mime_type: "image/jpeg", size_bytes: 900_000, ...over });

describe("shrink", () => {
  it("fits the size, upright, with nothing about where it was taken", async () => {
    const bytes = await photo(1600, 1000, 6); // stored sideways
    expect((await sharp(bytes).metadata()).exif).toBeTruthy();
    const m = await sharp(await shrink(bytes, 640)).metadata();
    expect([m.format, m.width, m.height, m.exif]).toEqual(["webp", 400, 640, undefined]);
  });
  it("never enlarges", async () => {
    expect((await sharp(await shrink(await photo(300, 200), 640)).metadata()).width).toBe(300);
  });
});

describe("smallPictureUrl", () => {
  it("makes a size once, then serves it", async () => {
    const files = new Map([["me/original", await photo(2000, 1500)]]);
    const { service, calls } = storage(files);
    const urls = await Promise.all([1, 2, 3].map(() => smallPictureUrl(service, pic(), 640, 60)));
    expect(new Set(urls)).toEqual(new Set(["signed:_small/me/obj-640.webp"]));
    await smallPictureUrl(service, pic(), 640, 60);
    expect(calls).toEqual({ download: 1, upload: 1 });
    expect(files.get("_small/me/obj-640.webp")!.byteLength).toBeLessThan(files.get("me/original")!.byteLength / 4);
  });
  it("makes every picture on a full wall", async () => {
    const original = await photo(400, 300);
    const files = new Map(Array.from({ length: 13 }, (_, i) => [`me/${i}`, original] as const));
    const { service } = storage(files);
    const urls = await Promise.all(Array.from({ length: 13 }, (_, i) => smallPictureUrl(service, pic({ id: `o${i}`, path: `me/${i}` }), 240, 60)));
    expect(urls.every(Boolean)).toBe(true);
  });
  it("shows the original when it can't be made", async () => {
    const { service } = storage(new Map([["me/original", new Uint8Array([1, 2, 3])]]));
    expect(await smallPictureUrl(service, pic(), 240, 60)).toBeNull();
  });
  it("leaves light pictures, moving ones and other files as they are", () => {
    expect(canShrink(pic())).toBe(true);
    for (const o of [{ size_bytes: 20_000 }, { mime_type: "image/gif" }, { mime_type: "image/svg+xml" }, { mime_type: "video/mp4" }]) expect(canShrink(pic(o))).toBe(false);
  });
});

describe("deleting", () => {
  it("takes the small versions of the files named, or all of a creator's", async () => {
    const files = new Map(["_small/me/a-240.webp", "_small/me/a-640.webp", "_small/me/b-240.webp", "_small/you/c-240.webp"].map((k) => [k, new Uint8Array()] as const));
    const { service } = storage(files);
    await removeSmallPictures(service, "me", ["a"]);
    expect([...files.keys()]).toEqual(["_small/me/b-240.webp", "_small/you/c-240.webp"]);
    await removeAllSmallPictures(service, "me");
    expect([...files.keys()]).toEqual(["_small/you/c-240.webp"]);
  });
});
