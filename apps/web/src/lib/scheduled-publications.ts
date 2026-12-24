import "server-only";
import { isDomainError, log } from "@wonder/core";
import { attemptPublication, duePublications } from "@wonder/creator-studio";
import { ownOrigin } from "./own-origin";
import { serviceClient } from "./supabase/service";

/**
 * Scheduled publications (docs/architecture.md › Scheduled publications). The database's timer calls this app within a
 * minute of a post falling due; the daily job is the fallback. Each post was already approved by its creator, and is
 * claimed before it's sent, so two passes never send the same one.
 */
export async function sendDuePublications(appOrigin: string) {
  const service = serviceClient();
  const sent: Array<{ id: string; status: string }> = [];
  const due = await duePublications(service).catch((e) => {
    log("error", "publications.due_unreadable", { error: e instanceof Error ? e.name : "unknown" });
    return [];
  });
  for (const d of due) {
    try {
      const p = await attemptPublication({ service, creatorId: d.creator_id, appOrigin }, d.id);
      sent.push({ id: p.id, status: p.status });
    } catch (e) {
      // "conflict": another pass got there first.
      const code = isDomainError(e) ? e.code : "internal";
      log(code === "conflict" ? "warn" : "error", "jobs.publication_failed", { publicationId: d.id, error: code });
    }
  }
  return sent;
}

/** Tells the database's timer where this app lives, from configuration only. Unknown: the daily job still sends. */
export async function tellPublicationTimer() {
  const origin = ownOrigin();
  if (!origin) return;
  const { error } = await serviceClient().rpc("publication_timer_origin", { p_origin: origin });
  if (error) log("error", "publications.timer_origin_failed", { code: error.code ?? "unknown" });
}

/** Whether a call carries the pass the timer just sent. A pass works once. */
export async function publicationTimerAuthorized(req: { headers: Headers }): Promise<boolean> {
  const pass = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!pass) return false;
  const { data, error } = await serviceClient().rpc("publication_timer_redeem", { p_pass: pass });
  if (error) log("error", "publications.timer_redeem_failed", { code: error.code ?? "unknown" });
  return data === true;
}
