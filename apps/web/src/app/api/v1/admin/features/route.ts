import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { isSwitchable } from "@/lib/feature-switches";
import { switchableFeatures, switchFeature } from "@/lib/features";
import { requirePlatformAdmin } from "@/lib/platform-admin";

/**
 * Feature flags (platform administrators only; anyone else is told there's nothing here): which optional features are on
 * for administrators and for everyone else (docs/feature-flags.md). Each switch is audited.
 */
export const GET = withApi(async ({ db }) => {
  await requirePlatformAdmin(db);
  return { features: await switchableFeatures() };
});

const body = z.object({ name: z.string().max(80).refine(isSwitchable, "Unknown feature."), audience: z.enum(["admins", "users"]), enabled: z.boolean() });

export const POST = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    const { name, audience, enabled } = body.parse(await readJson(req, 2_000));
    await switchFeature(creatorId, name, audience, enabled);
    // The landing page names the extras that are on, and is otherwise kept for an hour.
    revalidatePath("/welcome");
    return { features: await switchableFeatures() };
  },
  { rateLimit: 60 },
);
