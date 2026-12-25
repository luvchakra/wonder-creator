import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { smtpConfig } from "@/lib/contact-mail";
import { emailPreferences, setEmailPreferences } from "@/lib/people-mail";
import { platformEnv } from "@/lib/platform-connections";

const change = z.object({ messages: z.boolean(), invitations: z.boolean() }).partial().refine((c) => Object.keys(c).length > 0, "Choose what to change.");

/** The caller's switches for emails about messages and invitations, and whether a mailbox is connected to send them. */
export const GET = withApi(async ({ db, creatorId }) => {
  const [preferences, env] = await Promise.all([emailPreferences(db, creatorId), platformEnv()]);
  return { preferences, connected: !!smtpConfig(env) };
});

export const PATCH = withApi(async ({ db, creatorId, req }) => ({ preferences: await setEmailPreferences(db, creatorId, change.parse(await readJson(req, 1_000))) }), { rateLimit: 30 });
