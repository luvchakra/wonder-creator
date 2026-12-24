import "server-only";
import { log } from "@wonder/core";
import { cache } from "react";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";

/**
 * Platform connections (owner, 10 Dec 2026): the keys behind Trend Kit and the outgoing mailbox, set by a platform administrator in Settings ›
 * Platform connections instead of in the hosting dashboard. Values live in Supabase Vault (migration …100) and are read
 * here with the service role. A saved value wins; the matching environment variable is the fallback. Nothing here ever
 * goes to a browser except `display` (a mask for secrets, the value itself for ids and model names).
 */

export const PLATFORM_CONNECTIONS = [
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
] as const;

export type PlatformConnectionName = (typeof PLATFORM_CONNECTIONS)[number]["name"];
export const isPlatformConnectionName = (n: string): n is PlatformConnectionName => PLATFORM_CONNECTIONS.some((c) => c.name === n);

const SHAPES: Record<PlatformConnectionName, RegExp> = {
  youtube_api_key: /^[A-Za-z0-9_-]{20,100}$/,
  instagram_access_token: /^[A-Za-z0-9_|.-]{20,1000}$/,
  instagram_user_id: /^\d{5,30}$/,
  video_model: /^[a-z0-9][a-z0-9._-]{2,99}$/,
  video_api_key: /^[A-Za-z0-9_-]{20,200}$/,
  smtp_host: /^(?=.{3,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/,
  smtp_port: /^(25|465|587|2525)$/,
  smtp_user: /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]+$|^[A-Za-z0-9._+-]{1,128}$/,
  smtp_pass: /^\S{1,500}$/,
  kindle_from_email: /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]+$/,
};
const SHAPE_HELP: Record<PlatformConnectionName, string> = {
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
let savedCache: { value: Map<string, Saved>; until: number } | null = null;

async function readSaved(): Promise<Map<string, Saved>> {
  if (savedCache && savedCache.until > Date.now()) return savedCache.value;
  const map = new Map<string, Saved>();
  if (serviceConfigured()) {
    const res = await serviceClient().rpc("platform_connection_values");
    if (res.error) log("warn", "platform_connections.unreadable", { code: res.error.code ?? "unknown" });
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

async function readPlatformEnv(): Promise<Record<string, string | undefined>> {
  const saved = await readSaved();
  const env: Record<string, string | undefined> = { ...process.env };
  for (const c of PLATFORM_CONNECTIONS) {
    const v = saved.get(c.name)?.value;
    if (v) env[c.env] = v;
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
    const env = process.env[c.env]?.trim();
    if (env) return { name: c.name, secret: c.secret, source: "environment", display: displayFor(c.name, env), updatedAt: null };
    return { name: c.name, secret: c.secret, source: "none", display: null, updatedAt: null };
  });
}

export async function savePlatformConnection(creatorId: string, name: PlatformConnectionName, raw: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const value = raw.trim();
  const bad = checkShape(name, value);
  if (bad) return { ok: false, message: bad };
  const res = await serviceClient().rpc("platform_connection_store", { p_creator: creatorId, p_name: name, p_value: value, p_display: displayFor(name, value) });
  savedCache = null;
  if (res.error) {
    log("warn", "platform_connections.save_failed", { name, code: res.error.code ?? "unknown" });
    return { ok: false, message: "It couldn't be saved. Please try again." };
  }
  return { ok: true };
}

export async function clearPlatformConnection(creatorId: string, name: PlatformConnectionName): Promise<boolean> {
  const res = await serviceClient().rpc("platform_connection_clear", { p_creator: creatorId, p_name: name });
  savedCache = null;
  if (res.error) log("warn", "platform_connections.clear_failed", { name, code: res.error.code ?? "unknown" });
  return !res.error;
}
