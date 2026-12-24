import "server-only";
import { createHash } from "node:crypto";
import { isDomainError, log } from "@wonder/core";
import { after } from "next/server";
import { contactRecipients, parseEmailList, smtpConfig, smtpTransport } from "../contact-mail";
import { platformEnv } from "../platform-connections";
import { serviceClient, serviceConfigured } from "../supabase/service";
import { failureOf, failureTitle, pageRoute, type AppFailure } from "./describe";

/**
 * Hears every error the server logs (`setErrorSink`, instrumentation.ts), counts it in `app_errors` and emails the platform
 * administrators when it's new (docs/app-errors.md). Nothing here throws, and nothing here logs an `error`: a failure to
 * report is a warning, or it would report itself.
 */
type Env = Record<string, string | undefined>;

/** Who is told: the platform administrators, else whoever gets Contact messages. */
export function alertRecipients(env: Env): string[] {
  const admins = parseEmailList(env.WONDERCREATOR_PLATFORM_ADMIN_EMAILS);
  return admins.length ? admins : contactRecipients(env);
}

/** Whether an alert would be emailed: a mailbox is connected and there is someone to tell. */
export function alertsByEmail(env: Env): boolean {
  return !!smtpConfig(env) && alertRecipients(env).length > 0;
}

export async function mailAlert(f: AppFailure, seen: number, env: Env): Promise<boolean> {
  const smtp = smtpConfig(env);
  const to = alertRecipients(env);
  if (!smtp || !to.length) return false;
  const origin = env.WONDERCREATOR_APP_ORIGIN || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  const title = failureTitle(f.event, f.detail);
  const transport = smtpTransport(smtp);
  try {
    await transport.sendMail({
      from: smtp.from,
      to,
      subject: `[Wonder Creator] ${title}${f.route ? `: ${f.route}` : ""}`.slice(0, 200),
      text: [
        `${title}.`,
        "",
        f.route ? `Where: ${f.route}` : null,
        f.detail ? `What it said: ${f.detail}` : null,
        `Times seen: ${seen}`,
        f.ref ? `Reference for the server log: ${f.ref}` : null,
        "",
        `See it and mark it fixed in Settings › App errors${origin ? `: ${origin}/settings/errors` : "."}`,
        "You get one email when something new breaks, then at most one a day while it goes on.",
      ]
        .filter((l) => l !== null)
        .join("\n"),
    });
    return true;
  } catch (e) {
    log("warn", "app_errors.mail_failed", { error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    return false;
  } finally {
    transport.close();
  }
}

const HOLD_MS = 10_000;
const recent = new Map<string, { at: number; held: number }>();
/**
 * How many times to count now; 0 holds it for the next report. A failure repeating on this instance is written at most
 * every ten seconds, so an outage doesn't become a flood of writes.
 */
export function timesToCount(fingerprint: string, now = Date.now()): number {
  const hit = recent.get(fingerprint);
  if (hit && now - hit.at < HOLD_MS) {
    hit.held += 1;
    return 0;
  }
  if (recent.size > 500) recent.clear();
  recent.set(fingerprint, { at: now, held: 0 });
  return 1 + (hit?.held ?? 0);
}

async function record(f: AppFailure): Promise<void> {
  try {
    if (!serviceConfigured()) return;
    const times = timesToCount(f.fingerprint);
    if (!times) return;
    const { data, error } = await serviceClient().rpc("app_error_record", { p_fingerprint: f.fingerprint, p_event: f.event, p_route: f.route!, p_detail: f.detail!, p_ref: f.ref!, p_times: times });
    if (error) return log("warn", "app_errors.record_failed", { code: error.code });
    const row = data?.[0];
    if (row?.tell) await mailAlert(f, Number(row.seen), await platformEnv());
  } catch (e) {
    log("warn", "app_errors.record_failed", { error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
  }
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);

/** The sink for `log("error", …)`. The work happens after the response, so nobody waits for it. */
export function reportLogged(event: string, fields: Record<string, unknown>): void {
  const work = () => record(failureOf(event, fields, hash));
  try {
    after(work);
  } catch {
    // Outside a request there is no "after": just do it.
    void work();
  }
}

/** Next's `onRequestError`: a page, action or route that threw past everything else. */
export async function reportRequestError(error: unknown, context: { routePath: string; routeType: string }): Promise<void> {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;
  // Redirects and "not found" are how Next steers, and someone closing the tab isn't a failure.
  if (digest?.startsWith("NEXT_")) return;
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "ResponseAborted") return;
  if (isDomainError(error) && (error.status < 500 || error.code === "provider_unavailable")) return;
  const cause = isDomainError(error) ? (error.cause as { code?: unknown; message?: unknown } | undefined) : undefined;
  await record(
    failureOf(
      context.routeType === "render" ? "page.failed" : "request.failed",
      {
        pattern: pageRoute(context.routePath),
        // A database error's code only: its message can quote what was written.
        code: isDomainError(error) ? error.code : name && name !== "Error" ? name : undefined,
        error: isDomainError(error) ? String(cause?.code ?? "") : error instanceof Error ? error.message : String(error),
        requestId: digest,
      },
      hash,
    ),
  );
}
