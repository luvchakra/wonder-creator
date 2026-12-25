import { readBrandFile } from "@/lib/branding";

/**
 * GET /brand-files/<name>.png — the logo or icon uploaded in Platform admin › Branding (docs/branding.md). Public, like the
 * app's own artwork. A name holds its picture's hash, so it never changes and may be kept forever.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const bytes = await readBrandFile((await params).file);
  if (!bytes) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable", "x-content-type-options": "nosniff" } });
}
