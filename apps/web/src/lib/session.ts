import "server-only";
import { log } from "@wonder/core";
import { consentNeeded } from "@wonder/creator-identity/privacy-options";
import type { Db, Tables } from "@wonder/db";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ASKED_PATH_HEADER, withWayBack } from "./asked-path";
import { consentsFor } from "./consents";
import { mfaPending } from "./mfa";
import { isPlatformAdminEmail } from "./platform-admin";
import { createClient } from "./supabase/server";

export interface Session {
  db: Db;
  userId: string;
  creator: Tables<"creators">;
  /** The sign-in email of a platform administrator; null for everyone else (platform-admin.ts). */
  adminEmail: string | null;
}

/** Resolve the signed-in creator for a Server Component (deduplicated per request). */
export const getSession = cache(async (): Promise<Session | null> => {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) return null;
  // The consent check (`needsConsent`, next in `requireSession`) needs only the client, so it starts now, alongside the
  // creator lookup, instead of after it: one round trip to the database fewer before any page can begin its own work.
  void consentsFor(db).catch(() => undefined);
  const creator = await db.from("creators").select("*").eq("user_id", userId).maybeSingle();
  if (!creator.data) return null;
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  return { db, userId, creator: creator.data, adminEmail: isPlatformAdminEmail(email) ? email : null };
});

/**
 * True when the Terms, Privacy notice or age declaration haven't been accepted for the current notice version. A
 * failed lookup doesn't lock the creator out (it's logged); the next request asks again.
 */
export const needsConsent = cache(async (db: Db): Promise<boolean> => {
  try {
    return consentNeeded(await consentsFor(db));
  } catch (e) {
    log("warn", "consent.lookup_failed", { error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    return false;
  }
});

/**
 * For studio pages: signed in, verified, agreed to the current notice, and onboarded (onboarding is progressive, not a
 * gate on creating).
 */
export async function requireSession(opts: { allowOnboarding?: boolean; allowConsent?: boolean } = {}): Promise<Session> {
  const s = await getSession();
  // Signed out: sign in, then come back to the page that was asked for (sign-in checks the path again).
  if (!s) redirect(withWayBack("/sign-in", (await headers()).get(ASKED_PATH_HEADER)));
  // Two-step verification set up but not passed in this session (password only so far).
  if (await mfaPending(s.db)) redirect(withWayBack("/sign-in/verify", (await headers()).get(ASKED_PATH_HEADER)));
  // GDPR Art. 7 / DPDP §6: proof of notice and consent before the service is used; asked again when the notice changes.
  if (!opts.allowConsent && (await needsConsent(s.db))) redirect("/consent");
  if (!opts.allowOnboarding && s.creator.onboarding_step !== "complete" && !s.creator.handle) redirect("/onboarding");
  return s;
}

/**
 * For every page under /admin: a full session that belongs to a platform administrator. Anyone else gets the same answer as
 * a page that doesn't exist. Each page asks for itself, because a layout isn't run again when moving between its pages.
 */
export async function requireAdminSession(): Promise<Session & { adminEmail: string }> {
  const s = await requireSession();
  if (!s.adminEmail) notFound();
  return { ...s, adminEmail: s.adminEmail };
}
