import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { setDoor } from "@/lib/doors-server";
import { requirePlatformAdmin } from "@/lib/platform-admin";

const body = z.object({ door: z.enum(["sign_in", "sign_up"]), open: z.boolean() });

/** Opens or closes sign-in or sign-up for everyone but platform administrators (docs/coming-soon.md). Audited. */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    const { door, open } = body.parse(await readJson(req, 2_000));
    await setDoor(creatorId, door, open);
    // Every public page has Sign in in its header and footer, and some are built ahead.
    revalidatePath("/", "layout");
    return { door, open };
  },
  { rateLimit: 30 },
);
