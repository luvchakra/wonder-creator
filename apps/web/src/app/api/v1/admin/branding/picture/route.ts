import { DomainError } from "@wonder/core";
import { z } from "zod";
import { readForm, readJson, withApi } from "@/lib/api";
import { BRAND_PICTURES, clearBrandPicture, saveBrandPicture } from "@/lib/branding-admin";
import { requirePlatformAdmin } from "@/lib/platform-admin";

/** The logo and the icon (platform administrators only; docs/branding.md). */
const kind = z.enum(BRAND_PICTURES);

/** POST multipart `kind`, `file` — replaces it for everyone. */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    const form = await readForm(req);
    const file = form.get("file");
    if (!(file instanceof File)) throw new DomainError("validation", "Choose a picture.");
    return { branding: await saveBrandPicture(creatorId, kind.parse(form.get("kind")), file) };
  },
  { rateLimit: 20 },
);

/** DELETE — back to the app's own artwork. */
export const DELETE = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    return { branding: await clearBrandPicture(creatorId, z.object({ kind }).parse(await readJson(req, 1_000)).kind) };
  },
  { rateLimit: 20 },
);
