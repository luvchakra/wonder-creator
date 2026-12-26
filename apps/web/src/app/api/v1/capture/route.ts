import { DomainError, isDomainError, log } from "@wonder/core";
import { MAX_UPLOAD_BYTES } from "@wonder/core/server";
import { suggestDejaVusFromText, suggestNewDejaVu } from "@wonder/creator-moments";
import type { Db } from "@wonder/db";
import { dropIncoming, processIntake, receiveFile, receiveText, receiveUploadedObject, type IntakeDeps } from "@wonder/creator-send";
import { after } from "next/server";
import { z } from "zod";
import { readForm, withApi } from "@/lib/api";
import { providerFor } from "@/lib/brain";
import { platformProvider } from "@/lib/platform-ai";
import { serviceClient } from "@/lib/supabase/service";
import { track } from "@/lib/telemetry";
import { flagOn } from "@/lib/features";

export const maxDuration = 120;

const MAX_VOICE_SECONDS = 20 * 60;
const seconds = (v: unknown) => Math.min(MAX_VOICE_SECONDS, Math.max(0, Number(v) || 0));
/** The recording device's own time zone, so "Voice note 26 Dec, 11:43" is the time it was there; UTC if it isn't one. */
function knownZone(tz: string | undefined): string {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: tz || "UTC" }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}
/** Past this, a voice receipt with no Material belongs to a request that died before saving (it can't run longer). */
const CLAIM_STALE_MS = (maxDuration + 30) * 1000;

const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("note"), clientId: z.string().uuid(), text: z.string().max(200000) }),
  z.object({ kind: z.literal("voice"), clientId: z.string().uuid(), path: z.string().max(200), seconds: z.number(), type: z.string().max(100), tz: z.string().max(64).optional() }),
]);
type Input =
  | { kind: "note"; clientId: string; text: string }
  | { kind: "voice"; clientId: string; type: string; seconds: number; file: File | null; path: string | null; tz?: string };

/**
 * POST /api/v1/capture — Quick Capture from Home (docs/phases/02-home-quick-capture.md §6).
 *   JSON `{kind: "note", clientId, text}`, multipart `clientId, file, seconds` for a short recording, or JSON
 *   `{kind: "voice", clientId, path, seconds, type}` for one already uploaded to storage (/api/v1/send/uploads): the
 *   host refuses request bodies over ~4.5 MB.
 * Capture first, organise later: the original is saved now (a Material, whose Moment the database makes), and the
 * rest — understanding, transcription, DejaVu suggestions — continues after the response. `clientId` is made on the
 * device when Save is tapped, so a retry (slow upload, a note saved offline and synced later) lands exactly once.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    const multipart = (req.headers.get("content-type") ?? "").includes("multipart/form-data");
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MAX_UPLOAD_BYTES + 64_000) throw new DomainError("payload_too_large", "That recording is too long to save in one go.");
    let input: Input;
    if (multipart) {
      const form = await readForm(req);
      const file = form.get("file");
      if (!(file instanceof File) || !file.size) throw new DomainError("validation", "There's no recording to save.");
      input = {
        kind: "voice",
        clientId: z.string().uuid().parse(form.get("clientId")),
        file,
        path: null,
        type: file.type,
        seconds: seconds(form.get("seconds")),
        tz: String(form.get("tz") ?? "").slice(0, 64),
      };
    } else {
      const b = bodySchema.parse(await req.json().catch(() => ({})));
      if (b.kind === "note" && !b.text.trim()) throw new DomainError("validation", "Write something first.");
      input = b.kind === "note" ? b : { ...b, file: null, seconds: seconds(b.seconds) };
    }

    const service = serviceClient();
    // Exactly once: the receipt is claimed before anything is saved; a retry finds it.
    const claim = await service.from("capture_receipts").insert({ creator_id: creatorId, client_id: input.clientId, kind: input.kind });
    if (claim.error?.code === "23505") {
      const { data } = await db.from("capture_receipts").select("material_id, created_at").eq("client_id", input.clientId).maybeSingle();
      // A recording is only "already saved" once there's a Material: the device lets go of its copy on that answer.
      const unsaved = input.kind === "voice" && !data?.material_id;
      const takeOver =
        unsaved && data && Date.now() - Date.parse(data.created_at) > CLAIM_STALE_MS
          ? await service.from("capture_receipts").update({ created_at: new Date().toISOString() }).eq("creator_id", creatorId).eq("client_id", input.clientId).eq("created_at", data.created_at).is("material_id", null).select("client_id")
          : null;
      if (!takeOver?.data?.length) {
        if (input.kind === "voice" && input.path) await dropIncoming({ service, creatorId }, input.path);
        if (unsaved) throw new DomainError("conflict", "It's still being saved from an earlier try. Give it a couple of minutes.");
        return { materialId: data?.material_id ?? null, momentId: data?.material_id ? await momentFor(db, data.material_id) : null, duplicate: true };
      }
    } else if (claim.error) throw new DomainError("internal", "We couldn't save that. Try again.", { cause: claim.error });

    // Saving the original needs no model, so the creator's own key isn't looked up (1-2 round trips) before it: the
    // background work below resolves it once it's needed.
    const deps: IntakeDeps = { db, service, creatorId, provider: await platformProvider() };
    let intakeIds: string[] = [];
    let materialId: string | null = null;
    try {
      if (input.kind === "note") {
        const items = await receiveText(deps, { batchId: input.clientId, text: input.text });
        intakeIds = items.map((i) => i.id);
        materialId = items.find((i) => i.material_id)?.material_id ?? null;
      } else {
        const when = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: knownZone(input.tz) });
        const ext = input.type.includes("mp4") ? "m4a" : input.type.includes("ogg") ? "ogg" : "webm";
        const about = { batchId: input.clientId, filename: `Voice note ${when}.${ext}`, kind: "voice" as const };
        const item = input.file
          ? await receiveFile(deps, { ...about, bytes: new Uint8Array(await input.file.arrayBuffer()) })
          : await receiveUploadedObject(deps, { ...about, path: input.path! });
        intakeIds = [item.id];
        materialId = item.material_id;
        if (materialId && input.seconds) {
          const { data: m } = await service.from("creative_materials").select("metadata").eq("id", materialId).eq("creator_id", creatorId).single();
          await service
            .from("creative_materials")
            .update({ metadata: { ...((m?.metadata as Record<string, unknown>) ?? {}), durationSeconds: input.seconds } })
            .eq("id", materialId)
            .eq("creator_id", creatorId);
        }
      }
    } catch (e) {
      // Nothing was kept: free the receipt so the same capture can be tried again.
      await service.from("capture_receipts").delete().eq("creator_id", creatorId).eq("client_id", input.clientId);
      throw e;
    }
    // The receipt and the Moment's id don't depend on each other.
    const [, momentId] = await Promise.all([
      service.from("capture_receipts").update({ material_id: materialId }).eq("creator_id", creatorId).eq("client_id", input.clientId),
      materialId ? momentFor(db, materialId) : null,
    ]);
    track(db, input.kind === "note" ? "quick_note_saved" : "voice_note_saved", creatorId, input.kind === "voice" ? { seconds: input.seconds } : {});

    // Understanding and transcription continue in the background (durable through the jobs table); then the words are
    // matched against the creator's DejaVus as *suggestions* only.
    after(async () => {
      const working: IntakeDeps = { ...deps, provider: (await providerFor(creatorId).catch(() => null))?.provider ?? deps.provider };
      for (const id of intakeIds) {
        try {
          await processIntake(working, id);
          await service.from("jobs").update({ status: "succeeded" }).eq("idempotency_key", `intake:${id}`);
        } catch (e) {
          log("warn", "capture.process_failed", { intakeId: id, code: isDomainError(e) ? e.code : "internal" });
        }
      }
      if (!materialId) return;
      try {
        const { data: m } = await service.from("creative_materials").select("text_content, extracted_text, metadata").eq("id", materialId).eq("creator_id", creatorId).single();
        if (input.kind === "voice" && (m?.metadata as { transcription?: unknown } | null)?.transcription) track(db, "voice_note_transcribed", creatorId, { ok: true });
        const { data: moment } = await service.from("moment_references").select("id").eq("creator_id", creatorId).eq("entity_type", "material").eq("entity_id", materialId).maybeSingle();
        const text = [m?.text_content, m?.extracted_text].filter(Boolean).join("\n");
        if (moment && text) await suggestDejaVusFromText(service, creatorId, moment.id, text);
        // A recurring human theme that isn't a DejaVu yet (Phase 05 §6) — suggested, never created on its own.
        if (moment && (await flagOn("dejavu_ai_suggestions_enabled"))) await suggestNewDejaVu(service, creatorId, moment.id, materialId);
      } catch (e) {
        log("warn", "capture.suggest_failed", { code: isDomainError(e) ? e.code : "internal" });
      }
    });
    return { materialId, momentId: momentId ?? null, duplicate: false };
  },
  { rateLimit: 30 },
);

async function momentFor(db: Db, materialId: string): Promise<string | null> {
  const { data } = await db.from("moment_references").select("id").eq("entity_type", "material").eq("entity_id", materialId).maybeSingle();
  return data?.id ?? null;
}
