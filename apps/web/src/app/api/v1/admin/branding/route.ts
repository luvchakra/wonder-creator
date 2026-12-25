import { readJson, withApi } from "@/lib/api";
import { brandingNow, saveBranding } from "@/lib/branding-admin";
import { brandInput } from "@/lib/branding-rules";
import { requirePlatformAdmin } from "@/lib/platform-admin";

/**
 * Branding (platform administrators only; anyone else is told there's nothing here): the app's name, words and colours for
 * everyone (docs/branding.md). An empty value puts the built-in one back. Each save is audited.
 */
export const GET = withApi(async ({ db }) => {
  await requirePlatformAdmin(db);
  return { branding: await brandingNow() };
});

export const PUT = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    return { branding: await saveBranding(creatorId, brandInput.parse(await readJson(req, 4_000))) };
  },
  { rateLimit: 30 },
);
