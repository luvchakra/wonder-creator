import "server-only";
import { log } from "@wonder/core";
import { validateProviderKey } from "@wonder/creator-brain";
import { cache } from "react";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";

/**
 * Platform connections (owner, 10 Dec 2026): the keys behind Trend Kit and the outgoing mailbox, and the app's own Gemini keys, set by a platform administrator in Platform admin ›
 * Platform connections instead of in the hosting dashboard. Values live in Supabase Vault (migration …100) and are read
 * here with the service role. A saved value wins; the matching environment variable is the fallback. Nothing here ever
 * goes to a browser except `display` (a mask for secrets, the value itself for ids and model names).
 */

export const PLATFORM_CONNECTIONS = [
  // The app's own AI (migration …118): writing, transcription and search indexing; then pictures. Read through platform-ai.ts.
  { name: "gemini_api_key", env: "WONDERCREATOR_AI_API_KEY", secret: true, group: "gemini" },
  { name: "gemini_image_api_key", env: "WONDERCREATOR_IMAGE_API_KEY", secret: true, group: "gemini" },
  { name: "youtube_api_key", env: "WONDERCREATOR_YOUTUBE_API_KEY", secret: true, group: "youtube" },
  { name: "instagram_access_token", env: "WONDERCREATOR_INSTAGRAM_ACCESS_TOKEN", secret: true, group: "instagram" },
  { name: "instagram_user_id", env: "WONDERCREATOR_INSTAGRAM_USER_ID", secret: false, group: "instagram" },
  { name: "video_model", env: "WONDERCREATOR_VIDEO_MODEL", secret: false, group: "video" },
  { name: "video_api_key", env: "WONDERCREATOR_VIDEO_API_KEY", secret: true, group: "video" },
  // The outgoing mailbox: Send to Kindle and Contact-page notes (migration …101).
  { name: "smtp_host", env: "SMTP_HOST", secret: false, group: "mail" },
  { name: "smtp_port", env: "SMTP_PORT", secret: false, group: "mail" },
  { name: "smtp_user", env: "SMTP_USER", secret: false, group: "mail" },
  { name: "smtp_pass", env: "SMTP_PASS", secret: true, group: "mail" },
  { name: "kindle_from_email", env: "KINDLE_FROM_EMAIL", secret: false, group: "mail" },
  // Platform admin › Legal details (migration …119): shown on the privacy notice and Contact page through lib/legal.ts.
  { name: "grievance_officer", env: "WONDERCREATOR_GRIEVANCE_OFFICER", secret: false, group: "legal" },
] as const;

export type PlatformConnectionName = (typeof PLATFORM_CONNECTIONS)[number]["name"];
export const isPlatformConnectionName = (n: string): n is PlatformConnectionName => PLATFORM_CONNECTIONS.some((c) => c.name === n);

/** Google's newer Gemini keys have dots in them (AQ.…); the older ones start AIza. */
const GEMINI_KEY = /^[A-Za-z0-9._-]{20,500}$/;
const SHAPES: Record<PlatformConnectionName, RegExp> = {
  gemini_api_key: GEMINI_KEY,
  gemini_image_api_key: GEMINI_KEY,
  youtube_api_key: /^[A-Za-z0-9_-]{20,100}$/,
  instagram_access_token: /^[A-Za-z0-9_|.-]{20,1000}$/,
  instagram_user_id: /^\d{5,30}$/,
  video_model: /^[a-z0-9][a-z0-9._-]{2,99}$/,
  video_api_key: GEMINI_KEY,
  smtp_host: /^(?=.{3,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/,
  smtp_port: /^(25|465|587|2525)$/,
  smtp_user: /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]+$|^[A-Za-z0-9._+-]{1,128}$/,
  smtp_pass: /^\S{1,500}$/,
  kindle_from_email: /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]+$/,
  // One line, at least two letters; `display` holds up to 120 characters.
  grievance_officer: /^(?=.*\p{L}.*\p{L})[^\p{C}\p{Zl}\p{Zp}\t<>]{2,120}$/u,
};
const SHAPE_HELP: Record<PlatformConnectionName, string> = {
  gemini_api_key: "That doesn't look like a Gemini API key.",
  gemini_image_api_key: "That doesn't look like a Gemini API key.",
  youtube_api_key: "That doesn't look like a Google API key.",
  instagram_access_token: "That doesn't look like an Instagram access token.",
  instagram_user_id: "The Instagram account id is a number.",
  video_model: "Use the model id exactly as Google lists it, e.g. veo-3.1-generate-preview.",
  video_api_key: "That doesn't look like a Google API key.",
  smtp_host: "Use the mail server's name, e.g. smtpout.secureserver.net or smtp.gmail.com.",
  smtp_port: "Use 465 (SSL) or 587 (STARTTLS), as your mail provider says.",
  smtp_user: "Use the mailbox's sign-in, usually its full email address.",
  smtp_pass: "A password here can't contain spaces. For a Gmail app password, leave the spaces out.",
  kindle_from_email: "That doesn't look like an email address.",
  grievance_officer: "Use one line of up to 120 characters: a name and, if you like, how to reach them.",
};

/** A secret is shown as its last four characters only; anything else is shown whole. */
export function displayFor(name: PlatformConnectionName, value: string) {
  const def = PLATFORM_CONNECTIONS.find((c) => c.name === name)!;
  return def.secret ? `••••••••${value.slice(-4)}` : value;
}

export function checkShape(name: PlatformConnectionName, value: string): string | null {
  return SHAPES[name].test(value) ? null : SHAPE_HELP[name];
}

type Saved = { value: string; display: string; updatedAt: string };
const TTL_MS = 30_000;
let lastRead: Map<string, Saved> | null = null;
let savedCache: { value: Map<string, Saved>; until: number } | null = null;

async function readSaved(): Promise<Map<string, Saved>> {
  if (savedCache && savedCache.until > Date.now()) return savedCache.value;
  const map = new Map<string, Saved>();
  if (serviceConfigured()) {
    const res = await serviceClient().rpc("platform_connection_values");
    if (res.error) {
      log("warn", "platform_connections.unreadable", { code: res.error.code ?? "unknown" });
      // A failed read isn't "nothing saved": keep what was last read, so work doesn't slip onto the environment's key.
      if (lastRead) {
        savedCache = { value: lastRead, until: Date.now() + TTL_MS };
        return lastRead;
      }
    } else lastRead = map;
    for (const r of res.data ?? []) map.set(r.name, { value: r.value, display: r.display, updatedAt: r.updated_at });
  }
  savedCache = { value: map, until: Date.now() + TTL_MS };
  return map;
}

/**
 * The environment the providers read, with saved values laid over it (saved wins). Asked once per request; the
 * saved values are kept on this instance for half a minute, and forgotten at once after a save or clear here.
 */
export const platformEnv = cache(readPlatformEnv);

/** The same, read again now: a test right after a save must not use what another instance remembered before it. */
export async function freshPlatformEnv() {
  savedCache = null;
  return readPlatformEnv();
}

const envProvider = () => process.env.WONDERCREATOR_AI_PROVIDER?.trim().toLowerCase();

async function readPlatformEnv(): Promise<Record<string, string | undefined>> {
  const saved = await readSaved();
  const env: Record<string, string | undefined> = { ...process.env };
  for (const c of PLATFORM_CONNECTIONS) {
    const v = saved.get(c.name)?.value;
    if (v) env[c.env] = v;
  }
  // A Gemini key saved here means the app runs on Gemini, whatever the environment's key was for (its model name would
  // be another provider's). The offline development model is only ever asked for on purpose, so it stays.
  if (saved.has("gemini_api_key") && envProvider() !== "gemini" && envProvider() !== "offline") {
    env.WONDERCREATOR_AI_PROVIDER = "gemini";
    env.WONDERCREATOR_AI_MODEL = undefined;
  }
  return env;
}

export type PlatformConnectionView = {
  name: PlatformConnectionName;
  secret: boolean;
  source: "settings" | "environment" | "none";
  display: string | null;
  updatedAt: string | null;
};

/** What the admin page shows: where each value comes from, and its mask (never a secret). */
export async function platformConnectionsView(): Promise<PlatformConnectionView[]> {
  const saved = await readSaved();
  return PLATFORM_CONNECTIONS.map((c) => {
    const s = saved.get(c.name);
    if (s) return { name: c.name, secret: c.secret, source: "settings", display: s.display, updatedAt: s.updatedAt };
    // The environment's AI key may be another provider's: then there is no Gemini key to show.
    const env = c.name === "gemini_api_key" && envProvider() !== "gemini" ? undefined : process.env[c.env]?.trim();
    if (env) return { name: c.name, secret: c.secret, source: "environment", display: displayFor(c.name, env), updatedAt: null };
    return { name: c.name, secret: c.secret, source: "none", display: null, updatedAt: null };
  });
}

export async function savePlatformConnection(creatorId: string, name: PlatformConnectionName, raw: string): Promise<{ ok: true; note?: string } | { ok: false; message: string }> {
  const value = raw.trim();
  const bad = checkShape(name, value);
  if (bad) return { ok: false, message: bad };
  // A wrong Gemini key would stop CreativeMind for everyone, so Google is asked first (it lists models; nothing is made).
  let note: string | undefined;
  if (name === "gemini_api_key" || name === "gemini_image_api_key") {
    const check = await validateProviderKey("gemini", value);
    if (check.status === "invalid") return { ok: false, message: "Google didn't accept this key. Nothing was saved." };
    if (check.status === "unreachable") note = "Saved, but Google couldn't be reached to check the key.";
  }
  const res = await serviceClient().rpc("platform_connection_store", { p_creator: creatorId, p_name: name, p_value: value, p_display: displayFor(name, value) });
  savedCache = null;
  if (res.error) {
    log("warn", "platform_connections.save_failed", { name, code: res.error.code ?? "unknown" });
    return { ok: false, message: "It couldn't be saved. Please try again." };
  }
  return { ok: true, note };
}

export async function clearPlatformConnection(creatorId: string, name: PlatformConnectionName): Promise<boolean> {
  const res = await serviceClient().rpc("platform_connection_clear", { p_creator: creatorId, p_name: name });
  savedCache = null;
  if (res.error) log("warn", "platform_connections.clear_failed", { name, code: res.error.code ?? "unknown" });
  return !res.error;
}
