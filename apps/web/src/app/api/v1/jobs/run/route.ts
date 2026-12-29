import { isDomainError, log } from "@wonder/core";
import { advanceTrendRenders, expireYouTubeDetails, indexStaleSubjects, runImageGeneration, runImageRevision, sweepTrendMedia } from "@wonder/creator-brain";
import { processIntake } from "@wonder/creator-send";
import { runDuePublications } from "@wonder/creator-studio";
import { NextResponse, type NextRequest } from "next/server";
import { mirrorSoundtrack } from "@wonder/creator-soundtrack/server";
import { imageWorkerDeps } from "@/lib/images";
import { platformProvider } from "@/lib/platform-ai";
import { runSyncJobs } from "@wonder/creator-sources/server";
import { connectors } from "@/lib/sources";
import { alertRecipients } from "@/lib/admin-mail";
import { purgeAppErrors } from "@/lib/app-errors/service";
import { flagsFor } from "@/lib/features";
import { contactRecipients } from "@/lib/contact-mail";
import { catchUpTickets } from "@/lib/feedback/tickets";
import { cronAuthorized } from "@/lib/cron-auth";
import { publishOwnerEmails } from "@/lib/owner-emails";
import { purgeEmailNotices } from "@/lib/people-mail";
import { remindOfDueRequests } from "@/lib/privacy-requests/service";
import { platformEnv } from "@/lib/platform-connections";
import { serviceClient } from "@/lib/supabase/service";
import { isTestSite } from "@/lib/test-site";
import { trendDeps } from "@/lib/trends";

export const maxDuration = 300;

/**
 * Durable background worker (Vercel Cron, once a day): sends scheduled publications that are due, retries pending intake jobs, cleans up stale Huddle
 * presence (dissolving empty Huddles), backfills search embeddings, retries image generations, runs the retention purge and the daily financial reconciliation. Protected by CRON_SECRET.
 */
async function run(req: NextRequest) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: { code: "forbidden" } }, { status: 403 });
  const service = serviceClient();
  // Scheduled publications first (each already approved by its creator): this run is the only one today, so slower
  // work below must never use up their time.
  const published = await runDuePublications({ service, appOrigin: req.nextUrl.origin }).catch((e) => {
    log("error", "jobs.publications_failed", { error: isDomainError(e) ? e.code : "internal" });
    return { results: [], left: -1 };
  });
  // YouTube's 30-day limit is a rule, not housekeeping, so it runs before anything slow (docs/trend-kit.md › What is kept).
  const youtubeExpired = await expireYouTubeDetails(service).catch(() => {
    log("error", "jobs.youtube_expiry_failed", {});
    return 0;
  });
  const cleaned = await service.rpc("huddle_cleanup_stale", { p_timeout_seconds: 90 });
  // A job still "running" long after any worker's time limit was cut off partway: it goes back in the queue, or to the
  // dead ones if it has had all its tries.
  const cutOff = new Date(Date.now() - 15 * 60_000).toISOString();
  const [stuck] = await Promise.all([
    service.from("jobs").update({ status: "failed", last_error: "cut_off" }).eq("status", "running").lt("updated_at", cutOff).lt("attempts", 3).select("id"),
    service.from("jobs").update({ status: "dead", last_error: "cut_off" }).eq("status", "running").lt("updated_at", cutOff).gte("attempts", 3),
  ]);
  if (stuck.data?.length) log("warn", "jobs.cut_off_requeued", { count: stuck.data.length });
  const { data: jobs } = await service
    .from("jobs")
    .select("*")
    .in("status", ["pending", "failed"])
    .lte("run_after", new Date().toISOString())
    .lt("attempts", 3)
    .order("created_at")
    .limit(10);
  const results: Array<{ id: string; ok: boolean }> = [];
  for (const job of jobs ?? []) {
    // Claim the job (optimistic lock on status).
    const claim = await service.from("jobs").update({ status: "running", attempts: job.attempts + 1 }).eq("id", job.id).eq("status", job.status).select("id");
    if (!claim.data?.length) continue;
    try {
      if (job.kind === "intake.process" && job.subject_id) {
        // Worker context has no creator session: pipeline writes use the service client scoped by
        // job.creator_id, and no creator-profile context is ever assembled here.
        await processIntake({ db: service, service, creatorId: job.creator_id, provider: await platformProvider() }, job.subject_id);
      }
      if (job.kind === "image.generate" && job.subject_id) {
        await runImageGeneration(await imageWorkerDeps(), job.subject_id);
      }
      if (job.kind === "image.revise" && job.subject_id) {
        await runImageRevision(await imageWorkerDeps(), job.subject_id);
      }
      await service.from("jobs").update({ status: "succeeded", last_error: null }).eq("id", job.id);
      results.push({ id: job.id, ok: true });
    } catch (e) {
      const dead = job.attempts + 1 >= job.max_attempts;
      await service
        .from("jobs")
        .update({ status: dead ? "dead" : "failed", last_error: isDomainError(e) ? e.code : "internal", run_after: new Date(Date.now() + 60_000 * 2 ** job.attempts).toISOString() })
        .eq("id", job.id);
      log(dead ? "error" : "warn", "jobs.failed", { jobId: job.id, code: job.kind, dead, error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
      results.push({ id: job.id, ok: false });
    }
  }
  // Backfill semantic-search embeddings (missing or stale after edits) across creators.
  const indexed = await indexStaleSubjects(service, await platformProvider(), { limit: 100 }).catch((e) => {
    log("error", "jobs.index_failed", { error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    return 0;
  });
  // Personal Sources: sync slices left over (a yield, a crash, a rate-limit pause), within the global caps.
  // Nothing is read from anyone's sources while the feature is switched off for users; an administrator trying it syncs when they ask.
  const sources = !(await flagsFor("users")).personal_sources_enabled
    ? { ran: 0 }
    : await runSyncJobs({ service, connectors: connectors() }, { deadlineMs: 60_000 }).catch((e) => {
        log("error", "jobs.sources_failed", { error: e instanceof Error ? e.name : "unknown" });
        return { ran: 0 };
      });
  // Trend Kit: clips whose hand-over between passes broke, then rendered videos past their keep time (docs/trend-kit.md).
  const trends = await advanceTrendRenders(await trendDeps(), { deadlineAt: Date.now() + 60_000 }).catch(() => ({ pending: -1 }));
  const trendMediaRemoved = await sweepTrendMedia(service).catch((e) => {
    log("error", "jobs.trend_sweep_failed", { error: e instanceof Error ? e.name : "unknown" });
    return 0;
  });
  // Storage limitation (GDPR Art. 5(1)(e); DPDP §8(7)): purge what has outlived its purpose — docs/compliance/privacy.md.
  await purgeAppErrors(service);
  await purgeEmailNotices(service);
  const retention = await service.rpc("run_retention");
  if (retention.error) log("error", "jobs.retention_failed", { error: retention.error.message.slice(0, 200) });
  // The promised 30 days: administrators hear of privacy requests due within a week or late.
  await remindOfDueRequests(service).catch((e) => log("error", "jobs.privacy_reminder_failed", { error: e instanceof Error ? e.name : "unknown" }));
  // The owner's emails, for the list in the WonderApps portal (docs/emails.md › Emails to the owner).
  const env = await platformEnv();
  await publishOwnerEmails({ admins: alertRecipients(env), contact: contactRecipients(env) }, env);
  // Feedback and complaints the WonderApps portal has no ticket for yet, and deleted ones it must forget (docs/feedback.md).
  await catchUpTickets(service).catch((e) => log("error", "jobs.tickets_failed", { error: e instanceof Error ? e.name : "unknown" }));
  // Financial controls: reconcile ledger, orders, refunds, business records and provider events — docs/compliance/financial-controls.md.
  const reconciliation = await service.rpc("run_reconciliation");
  if (reconciliation.error) log("error", "jobs.reconciliation_failed", { error: reconciliation.error.message.slice(0, 200) });
  else if (Number((reconciliation.data as { exceptions?: number } | null)?.exceptions) > 0) log("warn", "finance.reconciliation_exceptions", { result: reconciliation.data });
  // Mirror licensed Soundtrack files into storage, a few per run (hash-checked; see @wonder/creator-soundtrack). Last,
  // because a slow source once used up the whole run (27 Dec 2026). The test site copies a song only when it's played.
  const soundtrack = isTestSite() ? { mirrored: [] } : await mirrorSoundtrack(service, { limit: 3 }).catch(() => ({ mirrored: [] }));
  return NextResponse.json({ staleParticipants: cleaned.data ?? 0, jobs: results, indexed, publications: published.results, publicationsLeft: published.left, soundtrack: soundtrack.mirrored.length, sources: sources.ran, trendsPending: trends.pending, trendMediaRemoved, youtubeExpired, retention: retention.data ?? null, reconciliation: reconciliation.data ?? null });
}

export const GET = run;
export const POST = run;
