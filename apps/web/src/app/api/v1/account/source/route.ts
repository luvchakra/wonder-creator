import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { SOURCES } from "@/lib/member-source";

const text = z.string().max(100);

/**
 * Where a new member came from, sent once after a first Google sign-in (docs/member-sources.md). The database checks every
 * value again, and writes only for an account made in the last day that has no record yet.
 */
export const POST = withApi(async ({ db, req }) => {
  const v = z.object({ source: z.enum(SOURCES), medium: text, campaign: text, landing: text }).parse(await readJson(req));
  const { error } = await db.rpc("record_member_source", { p_source: v.source, p_medium: v.medium, p_campaign: v.campaign, p_landing: v.landing });
  if (error) throw error;
  return { ok: true };
}, { rateLimit: 10 });
