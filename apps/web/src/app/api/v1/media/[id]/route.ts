import { pictureSize } from "@wonder/core";
import { verifyMediaLink } from "@wonder/core/server";
import { NextResponse, type NextRequest } from "next/server";
import { smallPictureUrl } from "@/lib/small-pictures";
import { serviceClient } from "@/lib/supabase/service";

/**
 * GET /api/v1/media/:id?e&s — a stable media link (see `mediaLink`). The link itself is the permission: it was minted
 * only after the viewer's access was checked, it names one object, and it expires. Checks it, then redirects to the
 * file in storage with cache headers, so the browser keeps the picture instead of downloading it again. The storage
 * URL for an object is reused while it's valid, so repeat visits land on the same address.
 *
 * `&w=240|640|1280` asks for a small version of a picture (`smallPicture`). It shows no more than the link already does,
 * so it isn't signed; only those sizes exist. What can't be made small is served as it is.
 */
const UUID = /^[0-9a-f-]{36}$/i;
const signedCache = new Map<string, { url: string; until: number }>();

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = req.nextUrl.searchParams.get("e");
  const left = UUID.test(id) ? verifyMediaLink(id, e, req.nextUrl.searchParams.get("s")) : null;
  const size = pictureSize(req.nextUrl.searchParams.get("w"));
  if (!left || size === undefined) return new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store" } });

  const key = `${id}:${e}:${size ?? ""}`;
  const now = Date.now();
  let hit = signedCache.get(key);
  if (!hit || hit.until <= now + 60_000) {
    const service = serviceClient();
    const { data: o } = await service.from("storage_objects").select("id, creator_id, bucket, path, mime_type, size_bytes, security_status").eq("id", id).maybeSingle();
    if (!o || o.security_status !== "clean") return new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store" } });
    const small = size ? await smallPictureUrl(service, o, size, left + 3600) : null;
    const url = small ?? (await service.storage.from(o.bucket).createSignedUrl(o.path, left + 3600)).data?.signedUrl;
    if (!url) return new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store" } });
    hit = { url, until: now + left * 1000 };
    signedCache.set(key, hit);
    if (signedCache.size > 5000) for (const k of [...signedCache.keys()].slice(0, 1000)) signedCache.delete(k);
  }
  // Private: never cached by shared caches. Immutable: storage objects don't change (a new file is a new object).
  return NextResponse.redirect(hit.url, { status: 302, headers: { "cache-control": `private, max-age=${Math.max(60, left - 60)}, immutable` } });
}
