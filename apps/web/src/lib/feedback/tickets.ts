import "server-only";
import { log } from "@wonder/core";
import type { Db } from "@wonder/db";
import { z } from "zod";
import { appOrigin } from "@/lib/contact-mail";
import { isTestSite } from "@/lib/test-site";
import type { FeedbackKind } from "./options";

/**
 * Hands Feedback / complaints over to the WonderApps portal, where each piece becomes a customer ticket (docs/feedback.md ›
 * Customer tickets). It is saved here first; the person never waits for this and never sees it fail. What isn't handed over
 * is tried again by the daily job, always under the same `ref`, for which the portal makes one ticket however often it's sent.
 *
 * Off until `WONDERCREATOR_CUSTOMER_TICKETS_FROM` holds the moment to start from: only what is sent after it goes. The live
 * site alone has the key.
 */
type Env = Record<string, string | undefined>;

const PORTAL = "https://wonderapps.biz/api/customer-tickets";
const WAIT_MS = 8_000;
const GIVE_UP_MS = 7 * 86_400_000;
/** The portal takes 40 an hour from one app. */
const PER_RUN = 40;

const PORTAL_KIND: Record<FeedbackKind, "feedback" | "complaint" | "problem" | "idea"> = {
  feature: "feedback",
  how_it_works: "feedback",
  idea: "idea",
  issue: "problem",
  complaint: "complaint",
  comment: "feedback",
};

export interface TicketRow {
  id: string;
  kind: string;
  message: string;
  created_at: string;
}
const COLUMNS = "id, kind, message, created_at";

interface Connection {
  from: string;
  key: string;
  /** The live address, for the link; never the one a job happened to be called on. */
  origin: string;
}

/** When handing over starts and the key for it, or null while it's off. */
function connection(env: Env): Connection | null {
  const from = Date.parse(env.WONDERCREATOR_CUSTOMER_TICKETS_FROM?.trim() || "");
  const key = env.PORTAL_EMAIL_KEY?.trim();
  return Number.isNaN(from) || !key || isTestSite(env) ? null : { from: new Date(from).toISOString(), key, origin: appOrigin(env) };
}

/** Exactly what leaves the app: the words and where an administrator reads them. Never who wrote them. */
export function ticketBody(row: TicketRow, origin: string) {
  return {
    ref: row.id,
    kind: PORTAL_KIND[row.kind as FeedbackKind] ?? "other",
    text: row.message,
    at: new Date(row.created_at).toISOString(),
    ...(origin ? { link: `${origin}/admin/feedback?id=${row.id}` } : {}),
  };
}

/** `refused`: this message will never be taken. `later`: nothing more now; the portal is away, busy or doesn't know our key. */
type Answer = { said: "yes"; body: unknown } | { said: "refused" | "later"; status: number };

async function ask(key: string, body: unknown): Promise<Answer> {
  try {
    const res = await fetch(PORTAL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (res.ok) return { said: "yes", body: await res.json() };
    // An error reaches the platform administrators, once for the same failure; the rest is expected and tried again.
    if (res.status === 401) log("error", "feedback.ticket_key_refused", { error: "The WonderApps portal doesn't accept this app's key." });
    else log("warn", "feedback.ticket_not_taken", { status: res.status });
    return { said: res.status === 400 || res.status === 413 ? "refused" : "later", status: res.status };
  } catch (e) {
    log("warn", "feedback.ticket_portal_unreachable", { error: e instanceof Error ? e.name : "unknown" });
    return { said: "later", status: 0 };
  }
}

const ticketAnswer = z.object({ ok: z.literal(true), ticket: z.string().regex(/^[A-Z][A-Z0-9]{0,15}-\d{1,10}$/) });

/** One message. False when the portal can't take anything now, so the rest waits too. */
async function handOver(service: Db, row: TicketRow, to: Connection): Promise<boolean> {
  // First, so that deleting the account from here on also asks the portal to forget it.
  const claimed = await service.from("app_feedback").update({ ticket_tried_at: new Date().toISOString() }).eq("id", row.id).select("id");
  if (claimed.error) return false;
  if (!claimed.data.length) return true; // deleted meanwhile
  const answer = await ask(to.key, ticketBody(row, to.origin));
  if (answer.said === "yes") {
    const ticket = ticketAnswer.safeParse(answer.body);
    if (!ticket.success) {
      log("warn", "feedback.ticket_answer_unclear", {});
      return false;
    }
    const kept = await service.from("app_feedback").update({ ticket: ticket.data.ticket }).eq("id", row.id);
    if (kept.error) log("warn", "feedback.ticket_not_kept", {}); // sent again tomorrow; the portal answers with the same ticket
    return true;
  }
  if (answer.said === "refused") {
    await service.from("app_feedback").update({ ticket_stopped_at: new Date().toISOString() }).eq("id", row.id);
    log("error", "feedback.ticket_refused", { error: `The WonderApps portal refused a message (${answer.status}). It stays in the inbox without a ticket.`, requestId: row.id });
    return true;
  }
  return false;
}

/** Right after someone sent one (behind the response). */
export async function ticketFor(service: Db, id: string, env: Env = process.env): Promise<void> {
  const to = connection(env);
  if (!to) return;
  const { data } = await service.from("app_feedback").select(COLUMNS).eq("id", id).gte("created_at", to.from).maybeSingle();
  if (data) await handOver(service, data, to);
}

/** While handing over is off: does the portal know this app's key? Creates nothing there. Says so in the log. */
async function checkConnection(env: Env): Promise<void> {
  const key = env.PORTAL_EMAIL_KEY?.trim();
  if (!key || isTestSite(env)) return;
  const answer = await ask(key, { ping: true });
  const app = answer.said === "yes" ? z.object({ ok: z.literal(true), app: z.string().max(40) }).safeParse(answer.body) : null;
  if (app) log(app.success ? "info" : "warn", "feedback.ticket_portal_checked", app.success ? { app: app.data.app } : { error: "unclear answer" });
}

/** Once a day (the job worker): what the portal must forget, then what it doesn't have yet. Stops as soon as the portal can't take more. */
export async function catchUpTickets(service: Db, env: Env = process.env): Promise<{ forgotten: number; handedOver: number }> {
  const done = { forgotten: 0, handedOver: 0 };
  const to = connection(env);
  if (!to) {
    await checkConnection(env);
    return done;
  }

  const forgets = await service.from("feedback_ticket_forgets").select("ref, created_at").order("created_at").limit(PER_RUN);
  for (const { ref, created_at } of forgets.data ?? []) {
    const answer = await ask(to.key, { forget: ref });
    if (answer.said !== "yes" || !z.object({ ok: z.literal(true) }).safeParse(answer.body).success) {
      // Never given up: we promised it would be deleted.
      if (Date.now() - Date.parse(created_at) > GIVE_UP_MS) log("error", "feedback.ticket_not_forgotten", { error: "The WonderApps portal hasn't deleted the words of a deleted message for a week." });
      return done;
    }
    await service.from("feedback_ticket_forgets").delete().eq("ref", ref);
    done.forgotten++;
  }

  const waiting = await service
    .from("app_feedback")
    .select(COLUMNS)
    .is("ticket", null)
    .is("ticket_stopped_at", null)
    .gte("created_at", to.from)
    .order("created_at")
    .limit(PER_RUN - done.forgotten);
  for (const row of waiting.data ?? []) {
    if (!(await handOver(service, row, to))) break;
    done.handedOver++;
  }

  const stopped = await service
    .from("app_feedback")
    .update({ ticket_stopped_at: new Date().toISOString() })
    .is("ticket", null)
    .is("ticket_stopped_at", null)
    .gte("created_at", to.from)
    .lt("created_at", new Date(Date.now() - GIVE_UP_MS).toISOString())
    .select("id");
  if (stopped.data?.length) log("error", "feedback.ticket_given_up", { error: "Messages waited a week for a ticket in the WonderApps portal. They stay in the inbox without one." });
  return done;
}
