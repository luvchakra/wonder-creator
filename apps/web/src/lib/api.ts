import "server-only";
import { randomUUID } from "node:crypto";
import { DomainError, isDomainError, log, publishEvent } from "@wonder/core";
import { createSharedRateLimiter } from "@wonder/core/server";
import type { Db } from "@wonder/db";
import { indexStaleSubjects } from "@wonder/creator-brain";
import { after, NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { audienceOf, flagsFor, requireFeature } from "./features";
import { mfaPending } from "./mfa";
import { forgetNotifications } from "./notifications";
import { routePattern } from "./app-errors/describe";
import { noteUserCall } from "./abuse-watch";
import { clientIp } from "./request-ip";
import { apiFeature, type Flag } from "./flags";
import { createClient } from "./supabase/server";
import { serviceClient, serviceConfigured } from "./supabase/service";
import { platformProvider } from "./platform-ai";

export interface ApiContext {
  db: Db;
  userId: string;
  creatorId: string;
  requestId: string;
  req: NextRequest;
}

let rateLimitDb: Db | null | undefined;
/** Shared across instances via Postgres when the service key is configured; per-instance otherwise. */
const limiter = createSharedRateLimiter(() => (rateLimitDb ??= serviceConfigured() ? serviceClient() : null));

const readsSeen = new Map<string, { n: number; resetAt: number }>();
/**
 * Reads (GET) only go to the shared limiter once a key has used a quarter of its budget on this instance: the polls
 * behind the bell, messages and soundtrack were paying a database write each, every time, to count to 120. Writes
 * always go. An abuser spread over many instances gets at most a quarter of the budget from each before it counts.
 */
function readNeedsShared(key: string, limit: number): boolean {
  const t = Date.now();
  const hit = readsSeen.get(key);
  if (!hit || hit.resetAt <= t) {
    readsSeen.set(key, { n: 1, resetAt: t + 60_000 });
    if (readsSeen.size > 10_000) for (const [k, v] of readsSeen) if (v.resetAt <= t) readsSeen.delete(k);
    return false;
  }
  hit.n += 1;
  return hit.n > limit / 4;
}

const creatorIds = new Map<string, { id: string; until: number }>();
const CREATOR_ID_TTL_MS = 5 * 60_000;
/**
 * The creator row id for a signed-in user, remembered on this instance for a few minutes. It never changes for a user,
 * and was looked up (a ~90 ms round trip) on every single API call — more than anything else a poll does. Only a
 * found id is kept; every query that follows still runs as the user under RLS, so a stale entry (an account deleted
 * a moment ago) can't read or change anything. Deleting an account forgets it (`forgetCreatorId`).
 */
async function creatorIdFor(db: Db, userId: string): Promise<string | null> {
  const t = Date.now();
  const hit = creatorIds.get(userId);
  if (hit && hit.until > t) return hit.id;
  const { data } = await db.from("creators").select("id").eq("user_id", userId).maybeSingle();
  if (!data) {
    creatorIds.delete(userId);
    return null;
  }
  if (creatorIds.size > 5_000) for (const [k, v] of creatorIds) if (v.until <= t) creatorIds.delete(k);
  creatorIds.set(userId, { id: data.id, until: t + CREATOR_ID_TTL_MS });
  return data.id;
}

/** Drop a user's remembered creator id (their account was deleted). */
export function forgetCreatorId(userId: string) {
  creatorIds.delete(userId);
}

/** An extra, named budget inside a handler — e.g. cost-bearing image generation starts vs cheap lookups. */
export async function checkBudget(key: string, limit: number, windowMs = 60 * 60_000) {
  await limiter.check(key, limit, windowMs);
}

export interface ApiOptions {
  /** Requests per minute per user for this route (defaults: 120 reads, 60 writes). */
  rateLimit?: number;
  /** Allow signed-out callers (ctx.creatorId will be ""). */
  public?: boolean;
  /** After a successful response, refresh semantic-search embeddings for the caller's changed content. */
  reindex?: boolean;
  /** A feature flag: while it's off, the route answers as if it didn't exist. Some are found by address (`apiFeature`). */
  feature?: Flag;
  /** Allow a session that still owes two-step verification (only for recording the sign-in itself). */
  allowPendingMfa?: boolean;
}

/** Why, for the server log: an error's message, or a database error's code (its message can quote what was written). */
const causeOf = (cause: unknown): string => (cause instanceof Error ? cause.message.slice(0, 200) : String((cause as { code?: unknown } | null | undefined)?.code ?? ""));

/** The route with its ids and names taken out ("/api/v1/books/[id]"), for counting failures. */
async function patternOf(req: NextRequest, params: Promise<unknown> | undefined): Promise<string> {
  // A route with no parameters may be given none at all.
  const values = await Promise.resolve(params).catch(() => null);
  return routePattern(req.nextUrl.pathname, (values ?? {}) as Record<string, unknown>);
}

function problem(status: number, code: string, message: string, requestId: string, details?: unknown, retryAfterS?: number) {
  const headers: Record<string, string> = { "x-request-id": requestId, "cache-control": "no-store" };
  if (status === 429) headers["retry-after"] = String(retryAfterS ?? 60);
  return NextResponse.json({ error: { code, message, details, requestId } }, { status, headers });
}

/**
 * Every API route follows: authentication → creator resolution → rate limit → validation
 * → business operation (domain service, RLS-scoped) → audit/event → response.
 * Route handlers are public endpoints; authorization never relies on the UI.
 */
export function withApi<P = Record<string, string>>(
  handler: (ctx: ApiContext, params: P) => Promise<Response | unknown>,
  opts: ApiOptions = {},
) {
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    const requestId = req.headers.get("x-request-id")?.slice(0, 64) || randomUUID();
    const started = Date.now();
    try {
      // Cross-site request protection for cookie-authenticated mutations: a foreign Origin, or a browser saying the
      // request came from another site (Fetch Metadata), is refused. Server-to-server callers (webhooks) send neither.
      if (req.method !== "GET" && req.method !== "HEAD") {
        const origin = req.headers.get("origin");
        // `Origin: null` (a sandboxed frame, a privacy redirect) and a garbled one don't parse: they aren't this site either.
        if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))) {
          throw new DomainError("forbidden", "Cross-site requests are not allowed.");
        }
        const site = req.headers.get("sec-fetch-site");
        if (site && site !== "same-origin" && site !== "none" && !opts.public) {
          throw new DomainError("forbidden", "Cross-site requests are not allowed.");
        }
      }
      const db = await createClient();
      const { data: claims } = await db.auth.getClaims();
      const userId = (claims?.claims?.sub as string | undefined) ?? "";
      // A switched-off feature answers as if it weren't there, unless it is on for this caller (docs/feature-flags.md).
      const feature = opts.feature ?? apiFeature(req.nextUrl.pathname, req.method);
      if (feature) requireFeature((await flagsFor(audienceOf(claims?.claims?.email as string | undefined)))[feature]);
      if (!userId && !opts.public) throw new DomainError("unauthenticated", "Please sign in to continue.");
      if (userId) {
        const wait = noteUserCall(userId, req.nextUrl.pathname);
        if (wait !== null) return problem(429, "rate_limited", "You're going a little fast. Please try again in a while.", requestId, undefined, wait);
      }
      let creatorId = "";
      const limit = opts.rateLimit ?? (req.method === "GET" ? 120 : 60);
      // The creator lookup and the rate limit don't depend on each other: each is a round trip, so they go together.
      const [creator] = await Promise.all([
        userId ? creatorIdFor(db, userId) : null,
        (async () => {
          const key = `${userId || clientIp(req)}:${req.nextUrl.pathname}:${req.method}`;
          if ((req.method === "GET" || req.method === "HEAD") && !readNeedsShared(key, limit)) return;
          await limiter.check(key, limit, 60_000);
        })(),
      ]);
      if (userId) {
        if (!creator && !opts.public) throw new DomainError("unauthenticated", "Please sign in to continue.");
        creatorId = creator ?? "";
        // Two-step verification set up but not yet passed in this session: nothing proceeds until it is.
        if (!opts.allowPendingMfa && (await mfaPending(db))) throw new DomainError("unauthenticated", "Finish two-step verification to continue.");
      }

      const params = (await route.params) ?? ({} as P);
      const result = await handler({ db, userId, creatorId, requestId, req }, params);
      log("info", "api.ok", { requestId, route: req.nextUrl.pathname, method: req.method, ms: Date.now() - started });
      // Something changed, so the short-lived notifications list for this creator is out of date.
      if (creatorId && req.method !== "GET" && req.method !== "HEAD") forgetNotifications(creatorId);
      if (opts.reindex && creatorId && serviceConfigured()) {
        after(async () =>
          indexStaleSubjects(serviceClient(), await platformProvider(), { creatorId, limit: 10 }).catch((e) =>
            log("warn", "semantic.reindex_failed", { requestId, error: e instanceof Error ? e.message.slice(0, 200) : "unknown" }),
          ),
        );
      }
      if (result instanceof Response) {
        result.headers.set("x-request-id", requestId);
        return result;
      }
      return NextResponse.json(result ?? { ok: true }, { headers: { "x-request-id": requestId, "cache-control": "no-store" } });
    } catch (e) {
      const ms = Date.now() - started;
      if (e instanceof ZodError) {
        const first = e.issues[0];
        return problem(422, "validation", first?.message && !first.message.startsWith("Invalid") ? first.message : "Some details weren't valid.", requestId, e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      }
      if (isDomainError(e)) {
        // "Not connected" is an answer, not a failure: nobody needs telling.
        if (e.status >= 500) log(e.code === "provider_unavailable" ? "warn" : "error", "api.error", { requestId, route: req.nextUrl.pathname, pattern: await patternOf(req, route.params), code: e.code, ms, cause: causeOf(e.cause) });
        // Which proof to ask for is the only detail a caller needs; the rest stay in the log.
        return problem(e.status, e.code, e.message, requestId, e.code === "step_up_required" ? e.details : undefined);
      }
      log("error", "api.unhandled", { requestId, route: req.nextUrl.pathname, pattern: await patternOf(req, route.params), ms, error: e instanceof Error ? e.message : String(e) });
      return problem(500, "internal", "Something went wrong on our side. Nothing you shared was lost.", requestId);
    }
  };
}

export async function readJson(req: NextRequest, maxBytes = 1_000_000): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new DomainError("payload_too_large", "That request is too large.");
  const text = await req.text();
  if (text.length > maxBytes) throw new DomainError("payload_too_large", "That request is too large.");
  if (!text) return {};
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new DomainError("validation", "The request body wasn't valid JSON.");
  }
  // Handlers read fields off the body before validating them; `null` has none.
  if (body === null) throw new DomainError("validation", "The request body was empty.");
  return body;
}

/** The request's form fields and files. Anything that isn't a form is the caller's mistake, not a server error. */
export async function readForm(req: NextRequest): Promise<FormData> {
  try {
    return await req.formData();
  } catch (e) {
    throw new DomainError("validation", "That upload didn't arrive in one piece. Please try again.", { cause: e });
  }
}

export function requireUuid(v: string | undefined, what = "item"): string {
  if (!v || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v)) throw new DomainError("not_found", `We couldn't find that ${what}.`);
  return v;
}

export { publishEvent };
