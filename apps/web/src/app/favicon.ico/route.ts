import { KIT } from "@wonder/ui";
import { getBranding } from "@/lib/branding";
import { brandFile } from "@/lib/branding-rules";

/**
 * Browsers still ask for /favicon.ico directly (the metadata icons cover modern tabs). Point them at the supplied Vector
 * Kit app icon, or the one uploaded in Platform admin › Branding, instead of a 404. Not a permanent redirect: browsers keep
 * those, and the icon can change. Our host keeps the answer for an hour too.
 */
export async function GET(req: Request) {
  const { icon } = await getBranding();
  const to = new URL(icon ? brandFile(`icon-${icon.version}-192`) : KIT.appIconPng.s192.src, req.url);
  return new Response(null, { status: 307, headers: { location: to.href, "cache-control": "public, max-age=3600, s-maxage=3600" } });
}
