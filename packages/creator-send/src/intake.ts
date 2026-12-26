import { randomUUID } from "node:crypto";
import { DomainError, fromDbError, isDomainError, log, must, publishEvent } from "@wonder/core";
import { inspectUpload, parseExternalUrl, safeFetch, safeFilename, selectMalwareScanner, type MalwareScanner, type MediaKind } from "@wonder/core/server";
import { indexStaleSubjects, understandMaterial, type CreativeModelProvider } from "@wonder/creator-brain";
import { createMaterial, MATERIAL_BUCKET, type MaterialType } from "@wonder/creator-library";
import type { Db, JsonValue, Tables } from "@wonder/db";
import { extractDocxText } from "./docx";
import { extractPage, MAX_LINKS, parseYouTubeId, splitLinks } from "./links";
import { canTransition, type IntakeState } from "./states";

export type IntakeItem = Tables<"intake_items">;
export type InputKind = IntakeItem["input_kind"];

/**
 * Two clients, deliberately:
 * - `db`: the creator's session (RLS). Creates materials and publishes events as the creator.
 * - `service`: service role, used ONLY for pipeline-owned state (storage objects, intake rows,
 *   scan/processing status) and always scoped by an explicit, server-resolved creatorId.
 */
export interface IntakeDeps {
  db: Db;
  service: Db;
  creatorId: string;
  provider: CreativeModelProvider;
  /** Defaults to the configured scanner (or none). */
  scanner?: MalwareScanner;
}

const KIND_TO_TYPE: Record<MediaKind, MaterialType> = {
  image: "image",
  audio: "audio",
  video: "video",
  pdf: "pdf",
  document: "document",
  text: "note",
};

async function transition(deps: IntakeDeps, item: IntakeItem, to: IntakeState, patch: Partial<IntakeItem> = {}): Promise<IntakeItem> {
  if (!canTransition(item.state, to)) throw new DomainError("internal", `invalid intake transition ${item.state} -> ${to}`);
  const { data, error } = await deps.service
    .from("intake_items")
    .update({ ...patch, state: to })
    .eq("id", item.id)
    .eq("creator_id", deps.creatorId)
    .eq("state", item.state) // optimistic: never clobber a concurrent transition
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  if (item.material_id) {
    await deps.service.from("creative_materials").update({ processing_state: to }).eq("id", item.material_id).eq("creator_id", deps.creatorId);
  }
  return data;
}

async function newIntake(deps: IntakeDeps, row: { batchId: string; kind: InputKind; sourceUrl?: string | null; instruction?: string | null; state?: IntakeState }): Promise<IntakeItem> {
  return must(
    await deps.service
      .from("intake_items")
      .insert({ creator_id: deps.creatorId, batch_id: row.batchId, input_kind: row.kind, source_url: row.sourceUrl ?? null, instruction: row.instruction ?? null, ...(row.state ? { state: row.state } : {}) })
      .select("*")
      .single(),
  );
}

async function enqueue(deps: IntakeDeps, intakeId: string) {
  const res = await deps.service.from("jobs").insert({ creator_id: deps.creatorId, kind: "intake.process", subject_id: intakeId, idempotency_key: `intake:${intakeId}` });
  if (res.error && res.error.code !== "23505") throw fromDbError(res.error);
}

// ---------------------------------------------------------------------------
// Receive (fast, in the request): validate, store the original, create the material.
// ---------------------------------------------------------------------------
export async function receiveText(deps: IntakeDeps, input: { batchId: string; text: string; title?: string | null; voice?: boolean }) {
  const text = input.text.trim();
  if (!text) throw new DomainError("validation", "Write something first.");
  if (text.length > 200000) throw new DomainError("payload_too_large", "That's a lot of text — try splitting it into a few notes.");
  const { urls, hasWords } = splitLinks(text);
  const links = urls.filter(canOpen).slice(0, MAX_LINKS);
  const results: IntakeItem[] = [];
  // The words are kept as written, links in place. Only a paste of nothing but links the app can open, all of which
  // become Materials below, needs no note of its own. A link it can't open never stops the note from being saved.
  if (hasWords || links.length < urls.length || !links.length) {
    const item = await newIntake(deps, { batchId: input.batchId, kind: input.voice ? "voice" : "text", instruction: null });
    const material = await createMaterial(deps.db, deps.creatorId, {
      type: text.length < 280 && !input.voice ? "idea" : "note",
      title: input.title || firstLine(text),
      textContent: text,
      sourceType: input.voice ? "voice_transcript" : "typed",
      provenance: { origin: input.voice ? "voice_recording" : "typed" },
    });
    // Plain text: nothing to scan or extract, so the item goes straight to "normalizing" (the state the earlier four
    // one-step moves ended in) with its Material attached — two writes side by side instead of ten in a row.
    const [cur] = await Promise.all([
      deps.service.from("intake_items").update({ material_id: material.id, state: "normalizing" }).eq("id", item.id).eq("creator_id", deps.creatorId).select("*").single().then((r) => must(r)),
      deps.service.from("creative_materials").update({ processing_state: "normalizing" }).eq("id", material.id).eq("creator_id", deps.creatorId),
    ]);
    await enqueue(deps, cur.id); // understanding runs in the background
    results.push(cur);
  }
  for (const url of links) results.push(await receiveUrl(deps, { batchId: input.batchId, url, instruction: hasWords ? text : null }));
  return results;
}

function canOpen(url: string): boolean {
  try {
    parseExternalUrl(url);
    return true;
  } catch {
    return false;
  }
}

function firstLine(s: string): string {
  const line = s.split("\n").find((l) => l.trim()) ?? s;
  return line.trim().replace(/^#+\s*/, "").slice(0, 80);
}

export const INCOMING_PREFIX = "incoming";

/** Where a browser may upload directly (signed upload URL). Only the owner's own incoming folder. */
export function incomingPath(creatorId: string): string {
  return `${creatorId}/${INCOMING_PREFIX}/${randomUUID()}`;
}

export function isOwnIncomingPath(creatorId: string, path: string): boolean {
  return new RegExp(`^${creatorId}/${INCOMING_PREFIX}/[0-9a-f-]{36}$`).test(path);
}

/** Remove a direct upload that turned out not to be needed. A file something already uses is left alone. */
export async function dropIncoming(deps: Pick<IntakeDeps, "service" | "creatorId">, path: string): Promise<void> {
  if (!isOwnIncomingPath(deps.creatorId, path)) return;
  const used = await deps.service.from("storage_objects").select("id").eq("bucket", MATERIAL_BUCKET).eq("path", path).limit(1);
  if (used.error || used.data.length) return;
  await deps.service.storage.from(MATERIAL_BUCKET).remove([path]).catch(() => undefined);
}

/**
 * A file the browser uploaded directly to storage. It is downloaded and validated exactly like a
 * posted file; rejected bytes are deleted, never registered.
 */
export async function receiveUploadedObject(
  deps: IntakeDeps,
  input: { batchId: string; path: string; filename?: string | null; kind?: "camera" | "voice" | null; instruction?: string | null },
) {
  if (!isOwnIncomingPath(deps.creatorId, input.path)) throw new DomainError("forbidden", "That upload doesn't belong to you.");
  const dl = await deps.service.storage.from(MATERIAL_BUCKET).download(input.path);
  if (dl.error || !dl.data) throw new DomainError("validation", "We couldn't find that upload. Please try again.");
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  try {
    return await receiveFile(deps, { ...input, bytes, existingPath: input.path });
  } catch (e) {
    await deps.service.storage.from(MATERIAL_BUCKET).remove([input.path]).catch(() => undefined);
    throw e;
  }
}

export async function receiveFile(
  deps: IntakeDeps,
  input: {
    batchId: string;
    bytes: Uint8Array;
    filename?: string | null;
    kind?: "camera" | "voice" | null;
    instruction?: string | null;
    existingPath?: string;
    /** A royalty-free picture brought in from outside: where it came from, who made it, under which licence. */
    external?: { provider: string; sourceUrl: string; title: string; creator: string | null; license: string; licenseUrl: string | null } | null;
  },
) {
  const name = safeFilename(input.filename);
  // Each step here is a database round trip (~90 ms live), so the independent ones go together (Quick Pic was slow,
  // owner, 21 Oct 2026): the intake row is written already checking while the bytes are inspected, the kind is set with
  // the move to the security check, and the hash lookup runs alongside that.
  const inspecting = inspectUpload(input.bytes, name ?? undefined).then(
    (v) => ({ ok: true as const, v }),
    (e: unknown) => ({ ok: false as const, e }),
  );
  let item = await newIntake(deps, { batchId: input.batchId, kind: input.kind === "camera" ? "camera" : input.kind === "voice" ? "voice" : "document", instruction: input.instruction, state: "validating" });

  const result = await inspecting;
  if (!result.ok) {
    const e = result.e;
    const code = isDomainError(e) ? e.code : "internal";
    const message = isDomainError(e) ? e.message : "We couldn't check that file.";
    // Unsafe or unsupported bytes are not stored; the attempt is recorded.
    await transition(deps, item, code === "unsupported_media" || code === "security_rejected" ? "quarantined" : "failed", { error_code: code, error_message: message });
    await publishEvent(deps.db, { type: "CreativeMaterialSecurityRejected", aggregate: "material", aggregateId: null, payload: { reason: code, intakeId: item.id } });
    throw e;
  }
  const inspected = result.v;
  const kindForInput: InputKind =
    input.kind === "camera" ? "camera" : input.kind === "voice" ? "voice" : inspected.kind === "text" ? "document" : inspected.kind === "pdf" ? "pdf" : inspected.kind;

  // Hash reputation check before anything is stored. Known malware is never kept.
  const [moved, scan] = await Promise.all([
    transition(deps, item, "security_review", { input_kind: kindForInput }),
    (deps.scanner ?? selectMalwareScanner()).scan({ sha256: inspected.sha256, size: inspected.size, mime: inspected.mime }),
  ]);
  item = moved;
  if (scan.verdict === "malicious") {
    const message = "This file matches known malware, so we didn't keep it.";
    await transition(deps, item, "quarantined", { error_code: "security_rejected", error_message: message });
    await publishEvent(deps.db, { type: "CreativeMaterialSecurityRejected", aggregate: "material", aggregateId: null, payload: { reason: "malware", intakeId: item.id, provider: scan.provider } });
    throw new DomainError("security_rejected", message);
  }

  // Store the original privately. Path is opaque and never shown to clients.
  const path = input.existingPath ?? `${deps.creatorId}/${randomUUID()}`;
  const up = input.existingPath ? { error: null } : await deps.service.storage.from(MATERIAL_BUCKET).upload(path, input.bytes, { contentType: inspected.mime, upsert: false });
  if (up.error) {
    await transition(deps, item, "failed", { error_code: "storage", error_message: "We couldn't store the file. Please try again." });
    throw new DomainError("provider_failed", "We couldn't store the file. Please try again.", { cause: up.error });
  }
  const obj = must(
    await deps.service
      .from("storage_objects")
      .insert({
        creator_id: deps.creatorId,
        bucket: MATERIAL_BUCKET,
        path,
        mime_type: inspected.mime,
        size_bytes: inspected.size,
        sha256: inspected.sha256,
        original_filename: name,
        // Allow-list, size limits and (when configured) hash reputation passed; see docs/security.md.
        security_status: "clean",
      })
      .select("id")
      .single(),
  );

  const type: MaterialType = input.kind === "voice" ? "voice" : KIND_TO_TYPE[inspected.kind];
  const ext = input.external ?? null;
  const material = await createMaterial(deps.db, deps.creatorId, {
    type,
    title: ext ? ext.title.slice(0, 200) : name ? name.replace(/\.[a-z0-9]{1,5}$/i, "") : input.kind === "camera" ? "Photo" : input.kind === "voice" ? "Voice note" : "Untitled",
    storageObjectId: obj.id,
    sourceType: ext ? "external" : (input.kind ?? "upload"),
    ...(ext ? { sourceUrl: ext.sourceUrl } : {}),
    metadata: {
      mime: inspected.mime,
      size: inspected.size,
      malwareScan: { provider: scan.provider, verdict: scan.verdict },
      ...(ext ? { license: { name: ext.license, url: ext.licenseUrl, creator: ext.creator, provider: ext.provider } } : {}),
    },
    provenance: ext
      ? { origin: "import", sourceUrl: ext.sourceUrl, originalFilename: name, sha256: inspected.sha256, details: { provider: ext.provider, license: ext.license, licenseUrl: ext.licenseUrl, creator: ext.creator } }
      : { origin: input.kind === "camera" ? "camera" : input.kind === "voice" ? "voice_recording" : "upload", originalFilename: name, sha256: inspected.sha256 },
  });
  // A session can't set a material's scan or processing state (migration …008's guard resets them on insert), so the
  // server marks it clean and extracting. That write, the intake taking its Material, and queueing the job don't depend
  // on each other: they go together.
  const [extracting] = await Promise.all([
    transition(deps, item, "extracting", { material_id: material.id, storage_object_id: obj.id }),
    deps.service.from("creative_materials").update({ security_status: "clean", processing_state: "extracting" }).eq("id", material.id).eq("creator_id", deps.creatorId).then(({ error }) => {
      if (error) throw fromDbError(error);
    }),
    enqueue(deps, item.id),
  ]);
  return extracting;
}

export async function receiveUrl(deps: IntakeDeps, input: { batchId: string; url: string; instruction?: string | null }) {
  const url = parseExternalUrl(input.url); // syntactic SSRF guard before anything is stored
  const yt = parseYouTubeId(url.toString());
  const item0 = await newIntake(deps, { batchId: input.batchId, kind: yt ? "youtube" : "url", sourceUrl: url.toString(), instruction: input.instruction });
  const material = await createMaterial(deps.db, deps.creatorId, {
    type: "url",
    title: yt ? "YouTube video" : url.hostname.replace(/^www\./, ""),
    sourceUrl: url.toString(),
    sourceType: yt ? "youtube" : "web",
    metadata: yt ? { youtubeId: yt } : {},
    provenance: { origin: yt ? "youtube" : "url", sourceUrl: url.toString() },
  });
  const item = must(await deps.service.from("intake_items").update({ material_id: material.id }).eq("id", item0.id).select("*").single());
  await enqueue(deps, item.id);
  return item;
}

// ---------------------------------------------------------------------------
// Process (background, durable): extract, normalize, understand.
// ---------------------------------------------------------------------------
async function loadBytes(service: Db, storageObjectId: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const obj = await service.from("storage_objects").select("bucket, path, mime_type").eq("id", storageObjectId).maybeSingle();
  if (!obj.data) return null;
  const dl = await service.storage.from(obj.data.bucket).download(obj.data.path);
  if (dl.error || !dl.data) return null;
  return { bytes: new Uint8Array(await dl.data.arrayBuffer()), mime: obj.data.mime_type };
}

type Extracted = { text: string | null; note?: string; pages?: number; transcription?: { provider: string; model: string } };

async function extractText(bytes: Uint8Array, mime: string, provider?: CreativeModelProvider): Promise<Extracted> {
  if (mime.startsWith("text/")) return { text: new TextDecoder().decode(bytes).slice(0, 200000) };
  if (mime === "application/pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text, totalPages } = await pdfText(pdf, { mergePages: true });
    return { text: (text as string).slice(0, 200000), pages: totalPages };
  }
  if (mime.startsWith("audio/") || mime.startsWith("video/")) return transcribe(bytes, mime, provider);
  if (mime.includes("wordprocessingml")) {
    const text = extractDocxText(bytes);
    if (text === null) return { text: null, note: "We couldn't read the text in this Word document. The original is saved." };
    return text ? { text } : { text: null, note: "This Word document has no text to read. The original is saved." };
  }
  return { text: null };
}

/** Transcription is best-effort: a failure leaves the original saved and playable, never a failed intake. */
async function transcribe(bytes: Uint8Array, mime: string, provider?: CreativeModelProvider): Promise<Extracted> {
  const kind = mime.startsWith("video/") ? "video" : "audio";
  if (!provider?.transcribe) {
    return { text: null, note: "Transcription isn't available with the current AI setup. The original is saved and playable." };
  }
  try {
    const out = await provider.transcribe({ kind, mimeType: mime, bytes });
    const text = out.text.trim();
    if (!text || /^\[no speech\]$/i.test(text)) return { text: null, note: `No speech was found in this ${kind}. The original is saved and playable.` };
    return { text: text.slice(0, 200000), transcription: { provider: out.provider, model: out.model } };
  } catch (e) {
    log("warn", "intake.transcribe_failed", { code: isDomainError(e) ? e.code : "internal" });
    return { text: null, note: `We couldn't transcribe this ${kind} right now. The original is saved and playable.` };
  }
}

export async function processIntake(deps: IntakeDeps, intakeId: string): Promise<IntakeItem> {
  let item = must(await deps.service.from("intake_items").select("*").eq("id", intakeId).eq("creator_id", deps.creatorId).maybeSingle(), "Intake not found.");
  if (item.state === "ready" || item.state === "quarantined") return item;
  if (!item.material_id) throw new DomainError("internal", "Intake has no material.");
  const material = must(await deps.service.from("creative_materials").select("*").eq("id", item.material_id).eq("creator_id", deps.creatorId).maybeSingle());

  try {
    if (item.state === "received" || item.state === "failed") item = await transition(deps, item, item.state === "failed" ? "extracting" : "validating");
    if (item.state === "validating") item = await transition(deps, item, "security_review");
    if (item.state === "security_review") item = await transition(deps, item, "extracting");

    let extracted: string | null = material.extracted_text;
    const meta: Record<string, unknown> = { ...(material.metadata as Record<string, unknown>) };
    let title = material.title;
    let image: { mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; dataBase64: string } | null = null;

    if (item.state === "extracting") {
      if (material.storage_object_id) {
        const file = await loadBytes(deps.service, material.storage_object_id);
        if (!file) throw new DomainError("provider_failed", "We couldn't read the stored file.");
        const ex = await extractText(file.bytes, file.mime, deps.provider);
        extracted = ex.text;
        if (ex.pages) meta.pages = ex.pages;
        if (ex.transcription) meta.transcription = ex.transcription;
        if (ex.note) meta.processingNote = ex.note;
        else delete meta.processingNote;
        if (["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.mime) && file.bytes.byteLength <= 5 * 1024 * 1024) {
          image = { mediaType: file.mime as "image/png", dataBase64: Buffer.from(file.bytes).toString("base64") };
        }
      } else if (material.source_url) {
        const yt = parseYouTubeId(material.source_url);
        if (yt) {
          const res = await safeFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${yt}`)}`, { maxBytes: 100_000, accept: "application/json" });
          if (res.status === 200) {
            const o = JSON.parse(new TextDecoder().decode(res.body)) as { title?: string; author_name?: string; thumbnail_url?: string };
            title = o.title?.slice(0, 200) ?? title;
            Object.assign(meta, { author: o.author_name ?? null, thumbnailUrl: o.thumbnail_url ?? null, youtubeId: yt });
            extracted = [o.title, o.author_name ? `by ${o.author_name}` : null].filter(Boolean).join(" ");
          } else {
            meta.processingNote = "YouTube didn't share details for this video; the link is saved.";
          }
        } else {
          const res = await safeFetch(material.source_url, { maxBytes: 2_000_000 });
          if (res.status >= 400) throw new DomainError("provider_failed", `That page answered with an error (${res.status}). The link is saved; try again later.`);
          if (res.contentType.includes("application/pdf")) {
            const ex = await extractText(res.body, "application/pdf");
            extracted = ex.text;
          } else if (res.contentType.includes("html") || res.contentType.startsWith("text/")) {
            const page = extractPage(new TextDecoder().decode(res.body), res.finalUrl);
            title = page.title?.slice(0, 200) ?? title;
            extracted = [page.description, page.text].filter(Boolean).join("\n\n").slice(0, 50000);
            Object.assign(meta, { description: page.description, siteName: page.siteName, previewImageUrl: page.image, finalUrl: res.finalUrl });
          } else {
            meta.processingNote = "This link isn't a web page we can read; it's saved as a reference.";
          }
        }
      }
      // Reading a file or a page takes a while, and the creator may have renamed it or trimmed the recording meanwhile:
      // only what this step found out is written, over the row as it is now.
      const before = (material.metadata ?? {}) as Record<string, unknown>;
      const now = must(await deps.service.from("creative_materials").select("title, metadata").eq("id", material.id).eq("creator_id", deps.creatorId).single());
      const merged: Record<string, unknown> = { ...((now.metadata ?? {}) as Record<string, unknown>) };
      for (const [k, v] of Object.entries(meta)) if (v !== before[k]) merged[k] = v;
      if (!("processingNote" in meta)) delete merged.processingNote;
      if (now.title !== material.title) title = now.title;
      const write = deps.service
        .from("creative_materials")
        .update({ extracted_text: extracted, metadata: merged as JsonValue, ...(title !== now.title ? { title } : {}) })
        .eq("id", material.id)
        .eq("creator_id", deps.creatorId);
      must(await write.select("id").single());
      item = await transition(deps, item, "normalizing");
    }

    if (item.state === "normalizing") {
      const text = [material.text_content, extracted].filter(Boolean).join("\n\n");
      const understood = await understandMaterial(deps.provider, { title, type: material.type, text: text || null, image }).catch((e) => {
        log("warn", "intake.understand_failed", { intakeId, code: isDomainError(e) ? e.code : "internal" });
        return null;
      });
      if (understood) {
        await deps.db.from("creative_materials").update({ understanding: understood.value as unknown as JsonValue }).eq("id", material.id);
        if (understood.value.themes.length) {
          await deps.db
            .from("creative_material_tags")
            .upsert(understood.value.themes.slice(0, 5).map((tag) => ({ material_id: material.id, creator_id: deps.creatorId, tag: tag.slice(0, 40) })), { ignoreDuplicates: true });
        }
        item = await transition(deps, item, "understood");
      }
      item = await transition(deps, item, "ready");
    }
    if (item.state === "understood") item = await transition(deps, item, "ready");
    // Semantic search index: best effort, never fails the intake.
    await indexStaleSubjects(deps.service, deps.provider, { creatorId: deps.creatorId, limit: 5 }).catch((e) =>
      log("warn", "intake.index_failed", { intakeId, code: isDomainError(e) ? e.code : "internal" }),
    );
    await publishEvent(deps.db, { type: "CreativeMaterialUpdated", aggregate: "material", aggregateId: material.id, payload: { state: item.state } }).catch(() => undefined);
    return item;
  } catch (e) {
    const message = isDomainError(e) && e.status < 500 ? e.message : isDomainError(e) ? e.message : "Something went wrong while processing.";
    const latest = must(await deps.service.from("intake_items").select("*").eq("id", intakeId).single());
    if (latest.state !== "failed" && canTransition(latest.state, "failed")) {
      await transition(deps, latest, "failed", { error_code: isDomainError(e) ? e.code : "internal", error_message: `${message} Your original is safe.`, attempts: latest.attempts + 1 });
    }
    throw e;
  }
}

export async function listIntake(db: Db, opts: { limit?: number; batchId?: string } = {}) {
  let q = db
    .from("intake_items")
    .select("*, creative_materials(id, title, type, storage_object_id, source_url, metadata, text_content, extracted_text)")
    .order("created_at", { ascending: false })
    .limit(Math.min(opts.limit ?? 30, 100));
  if (opts.batchId) q = q.eq("batch_id", opts.batchId);
  const { data, error } = await q;
  if (error) throw fromDbError(error);
  return data ?? [];
}
