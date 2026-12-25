import { DomainError } from "@wonder/core";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { clearPlatformConnection, isPlatformConnectionName, platformConnectionsView, savePlatformConnection } from "@/lib/platform-connections";

/**
 * Platform connections (platform administrators only; anyone else is told there's nothing here): the app's own
 * Gemini keys, the keys behind Trend Kit and the mailbox. A value goes in and is never sent back: reads return a mask for secrets. Saves and clears are audited in the
 * database without the secret.
 */
export const GET = withApi(async ({ db }) => {
  await requirePlatformAdmin(db);
  return { connections: await platformConnectionsView() };
});

const name = z.string().refine(isPlatformConnectionName, "Unknown connection.");
const saveBody = z.object({ name, value: z.string().trim().min(1, "Paste a value.").max(2000) });

export const POST = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    const body = saveBody.parse(await readJson(req, 4_000));
    if (!isPlatformConnectionName(body.name)) throw new DomainError("validation", "Unknown connection.");
    const r = await savePlatformConnection(creatorId, body.name, body.value);
    if (!r.ok) throw new DomainError("validation", r.message);
    return { connections: await platformConnectionsView(), note: r.note };
  },
  { rateLimit: 20 },
);

const clearBody = z.object({ name });

export const DELETE = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    const body = clearBody.parse(await readJson(req, 1_000));
    if (!isPlatformConnectionName(body.name)) throw new DomainError("validation", "Unknown connection.");
    if (!(await clearPlatformConnection(creatorId, body.name))) throw new DomainError("provider_unavailable", "It couldn't be cleared. Please try again.");
    return { connections: await platformConnectionsView() };
  },
  { rateLimit: 20 },
);
