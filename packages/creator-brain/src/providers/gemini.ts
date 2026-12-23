import { DomainError, log } from "@wonder/core";
import { z } from "zod";
import type {
  ContentPart,
  CreativeModelProvider,
  GenerateChunk,
  GenerateInput,
  GenerateOutput,
  ModelMessage,
  StructuredInput,
  StructuredOutput,
  TaskKind,
  TranscribeInput,
  EmbedInput,
  EmbedOutput,
} from "./types";
import { EMBEDDING_DIMENSIONS } from "./types";

const DEFAULT_MODEL = "gemini-3.8-flash";
/** Fixed (not configurable): stored vectors are only comparable within one embedding model. */
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";
const EMBED_BATCH = 100;
/** ~8k-token input limit; keep well under it. */
const EMBED_MAX_CHARS = 20_000;
const API_ORIGIN = "https://generativelanguage.googleapis.com";
const API_BASE = `${API_ORIGIN}/v1beta`;

/** Requests are capped at 20 MB; base64 inflates by a third, so larger media goes through the File API. */
const INLINE_MEDIA_MAX_BYTES = 14 * 1024 * 1024;
const FILE_READY_TIMEOUT_MS = 120_000;
const FILE_POLL_MS = 2_000;

/**
 * Container MIME types Gemini accepts for media it doesn't list by audio name
 * (browser voice notes are audio/webm; .m4a is audio/mp4).
 */
const MEDIA_MIME: Record<string, string> = { "audio/webm": "video/webm", "audio/mp4": "video/mp4", "audio/x-flac": "audio/flac", "audio/x-wav": "audio/wav" };

const TRANSCRIBE_PROMPT = {
  audio:
    'Transcribe this recording verbatim in its original language(s). Mark speaker changes as "Speaker 1:", "Speaker 2:" when there is more than one voice. ' +
    "Write [inaudible] for unclear parts. Output only the transcript, with no introduction or commentary. If there is no speech, output exactly: [no speech]",
  video:
    'Transcribe the speech in this video verbatim in its original language(s). Mark speaker changes as "Speaker 1:", "Speaker 2:" when there is more than one voice. ' +
    'After the transcript, add a line "Visual notes:" followed by up to five short lines on what is shown (setting, people, on-screen text). ' +
    "Output nothing else. If there is no speech, write [no speech] in place of the transcript.",
};

/** Thinking depth per task: quick classification stays light; creative work gets depth. */
const THINKING: Record<TaskKind, "low" | "medium" | "high"> = {
  intent: "low",
  memory: "low",
  publish_copy: "low",
  task_plan: "low",
  collaborator_query: "low",
  message_draft: "low",
  publish_plan: "low",
  describe_image: "low",
  context_line: "low",
  conversation_summary: "low",
  reply_triage: "low",
  book_search: "low",
  trend_scripts: "medium",
  video_book: "medium",
  understand: "medium",
  discover: "medium",
  plan: "medium",
  critique: "medium",
  generate: "high",
  refine: "high",
  transform: "high",
};

/**
 * Gemini counts thinking against maxOutputTokens, so a small cap is spent before the answer is written (the reply
 * comes back cut off mid-JSON). Whatever a caller asks for, leave at least this much for the thinking level.
 */
const THINKING_FLOOR: Record<"low" | "medium" | "high", number> = { low: 2000, medium: 8000, high: 16000 };

const MAX_TOKENS: Record<TaskKind, number> = {
  intent: 2000,
  memory: 4000,
  publish_copy: 4000,
  task_plan: 4000,
  collaborator_query: 2000,
  message_draft: 2000,
  publish_plan: 4000,
  describe_image: 4000,
  context_line: 2000,
  conversation_summary: 4000,
  reply_triage: 4000,
  book_search: 2000,
  trend_scripts: 24000,
  video_book: 32000,
  understand: 8000,
  discover: 12000,
  plan: 8000,
  critique: 8000,
  generate: 32000,
  refine: 32000,
  transform: 32000,
};

/** Finish reasons that mean the model declined or was stopped by a content policy. */
const BLOCKED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "LANGUAGE"]);

/** JSON Schema keywords Gemini's responseJsonSchema accepts; others are dropped (zod still validates them). */
const SCHEMA_KEYS = new Set([
  "type",
  "title",
  "description",
  "properties",
  "required",
  "additionalProperties",
  "enum",
  "format",
  "minimum",
  "maximum",
  "items",
  "prefixItems",
  "minItems",
  "maxItems",
  "anyOf",
  "nullable",
]);

type GeminiPart = { text?: string; thought?: boolean; inlineData?: { mimeType: string; data: string } };
type GeminiFile = { name: string; uri?: string; state?: "PROCESSING" | "ACTIVE" | "FAILED"; mimeType?: string };
type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: GeminiPart[] }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
};

function toParts(content: string | ContentPart[]): GeminiPart[] {
  if (typeof content === "string") return [{ text: content }];
  return content.map((p) => (p.type === "text" ? { text: p.text } : { inlineData: { mimeType: p.mediaType, data: p.dataBase64 } }));
}

function toContents(messages: ModelMessage[]) {
  return messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: toParts(m.content) }));
}

function sanitizeSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitizeSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (!SCHEMA_KEYS.has(k)) continue;
    if (k === "properties" && v && typeof v === "object") {
      out[k] = Object.fromEntries(Object.entries(v).map(([name, s]) => [name, sanitizeSchema(s)]));
    } else {
      out[k] = sanitizeSchema(v);
    }
  }
  return out;
}

const unexpected = (cause?: unknown) => new DomainError("provider_failed", "CreativeMind returned something unexpected. Please try again.", { cause });
const noResponse = (cause?: unknown) => new DomainError("provider_failed", "CreativeMind didn't respond. Nothing was changed; please try again.", { cause });
const declined = () => new DomainError("provider_failed", "CreativeMind can't help with that particular request. Try rephrasing or choosing different material.");

/** Temporary on Google's side (or the network's): worth one or two more tries before telling the creator. */
const RETRYABLE = new Set([500, 502, 503, 504]);
const RETRY_DELAYS_MS = [400, 1200];

async function errorFor(res: Response, at: string): Promise<DomainError> {
  let detail = "";
  let reason = "";
  let message = "";
  try {
    const j = (await res.json()) as { error?: { status?: string; message?: string } };
    detail = JSON.stringify(j);
    reason = j.error?.status ?? "";
    message = j.error?.message ?? "";
  } catch {
    /* body is not JSON */
  }
  // Why it failed, for operators: Google's HTTP and error status. The message only for non-400s, which describe the
  // service (model not found, internal error) rather than echoing any part of the request; never creative content.
  log("warn", "provider.http_error", { provider: "gemini", where: at, status: res.status, reason, ...(res.status !== 400 ? { message: message.slice(0, 160) } : {}) });
  const cause = new Error(`Gemini API ${res.status}: ${detail.slice(0, 500)}`);
  // Out of credit (402, or RESOURCE_EXHAUSTED about credits/billing rather than a rate limit): only a top-up fixes it.
  if (res.status === 402 || (reason === "RESOURCE_EXHAUSTED" && /credit|billing|prepay/i.test(message))) {
    return new DomainError("provider_unavailable", "CreativeMind is paused: the AI provider's credit has run out. Top it up in Google AI Studio to continue.", { cause });
  }
  if (res.status === 429) return new DomainError("provider_unavailable", "CreativeMind is busy right now. Please try again in a moment.", { cause });
  if (res.status === 401 || res.status === 403 || detail.includes("API_KEY_INVALID")) {
    return new DomainError("provider_unavailable", "CreativeMind isn't available right now.", { cause });
  }
  // The configured model or method doesn't exist (renamed or retired): not something a retry fixes.
  if (res.status === 404) return new DomainError("provider_unavailable", "CreativeMind isn't available right now.", { cause });
  if (res.status === 400) return new DomainError("provider_failed", "CreativeMind couldn't work with that request.", { cause });
  return noResponse(cause);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const where = (path: string) => path.replace(/^models\//, "").split("?", 1)[0];

/** Google Gemini via the Generative Language REST API (server-side only; the key never reaches the browser). */
export class GeminiProvider implements CreativeModelProvider {
  readonly name = "gemini";
  readonly live = true;
  private apiKey: string;
  private model: string;
  private fetch: typeof fetch;
  private retryDelays: number[];

  constructor(opts: { apiKey: string; model?: string; fetch?: typeof fetch; retryDelays?: number[] }) {
    this.apiKey = opts.apiKey;
    this.model = opts.model || DEFAULT_MODEL;
    this.fetch = opts.fetch ?? fetch;
    this.retryDelays = opts.retryDelays ?? RETRY_DELAYS_MS;
  }

  modelFor(): string {
    return this.model;
  }

  private body(input: GenerateInput, extra: Record<string, unknown> = {}) {
    return {
      contents: toContents(input.messages),
      ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
      generationConfig: {
        maxOutputTokens: Math.max(input.maxTokens ?? MAX_TOKENS[input.task], THINKING_FLOOR[THINKING[input.task]]),
        thinkingConfig: { thinkingLevel: THINKING[input.task] },
        ...extra,
      },
    };
  }

  private post(method: "generateContent" | "streamGenerateContent", body: unknown): Promise<Response> {
    const query = method === "streamGenerateContent" ? "?alt=sse" : "";
    return this.postTo(`models/${encodeURIComponent(this.model)}:${method}${query}`, body);
  }

  /** One request, retried on temporary failures (5xx, no connection) — nothing has been written yet, so it's safe. */
  private async postTo(path: string, body: unknown): Promise<Response> {
    const payload = JSON.stringify(body);
    for (let attempt = 0; ; attempt++) {
      const last = attempt >= this.retryDelays.length;
      let res: Response;
      try {
        // Key in a header, not the URL, so it never lands in request logs.
        res = await this.fetch(`${API_BASE}/${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
          body: payload,
        });
      } catch (e) {
        const cause = e as { name?: string; cause?: { code?: string } };
        log("warn", "provider.network_error", { provider: "gemini", where: where(path), attempt, error: cause?.name ?? "unknown", code: cause?.cause?.code ?? null });
        if (last) throw noResponse(e);
        await sleep(this.retryDelays[attempt]!);
        continue;
      }
      if (res.ok) return res;
      if (!last && RETRYABLE.has(res.status)) {
        log("warn", "provider.retry", { provider: "gemini", where: where(path), attempt, status: res.status });
        await res.body?.cancel().catch(() => undefined);
        await sleep(this.retryDelays[attempt]!);
        continue;
      }
      throw await errorFor(res, where(path));
    }
  }

  /** Visible text of a response chunk; throws when the prompt or answer was blocked. */
  private textOf(r: GeminiResponse): string {
    if (r.promptFeedback?.blockReason) throw declined();
    const c = r.candidates?.[0];
    if (c?.finishReason && BLOCKED.has(c.finishReason)) throw declined();
    return (c?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("");
  }

  private output(text: string, r: GeminiResponse): GenerateOutput {
    const u = r.usageMetadata ?? {};
    return {
      text,
      usage: { inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) },
      model: r.modelVersion || this.model,
      provider: this.name,
    };
  }

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    return this.complete(this.body(input));
  }

  private async complete(body: unknown): Promise<GenerateOutput> {
    const res = await this.post("generateContent", body);
    let r: GeminiResponse;
    try {
      r = (await res.json()) as GeminiResponse;
    } catch (e) {
      throw unexpected(e);
    }
    const text = this.textOf(r);
    const finish = r.candidates?.[0]?.finishReason;
    // A reply cut off at the token cap fails to parse; say so for operators (never the content).
    if (finish && finish !== "STOP") log("warn", "provider.finish_reason", { provider: "gemini", finishReason: finish, outputTokens: r.usageMetadata?.candidatesTokenCount ?? null });
    return this.output(text, r);
  }

  async *stream(input: GenerateInput): AsyncIterable<GenerateChunk> {
    const res = await this.post("streamGenerateContent", this.body(input));
    if (!res.body) throw noResponse();
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let text = "";
    let last: GeminiResponse = {};
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (value) buffer += value;
        // SSE events are separated by a blank line; each carries one JSON response chunk.
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = done ? "" : (events.pop() ?? "");
        for (const event of events) {
          const data = event
            .split(/\r?\n/)
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("");
          if (!data) continue;
          let chunk: GeminiResponse;
          try {
            chunk = JSON.parse(data) as GeminiResponse;
          } catch (e) {
            throw unexpected(e);
          }
          const piece = this.textOf(chunk);
          if (chunk.usageMetadata || chunk.modelVersion) last = { ...last, ...chunk };
          if (piece) {
            text += piece;
            yield { type: "text", text: piece };
          }
        }
        if (done) break;
      }
    } catch (e) {
      throw e instanceof DomainError ? e : noResponse(e);
    } finally {
      reader.releaseLock();
    }
    yield { type: "done", output: this.output(text, last) };
  }

  async structured<T>(input: StructuredInput<T>): Promise<StructuredOutput<T>> {
    const schema = sanitizeSchema(z.toJSONSchema(input.schema, { target: "draft-7" }));
    const out = await this.complete(this.body(input, { responseMimeType: "application/json", responseJsonSchema: schema }));
    let parsed: unknown;
    try {
      parsed = JSON.parse(out.text);
    } catch (e) {
      log("warn", "provider.structured_invalid", { provider: "gemini", task: input.task, reason: "not_json", length: out.text.length });
      throw unexpected(e);
    }
    const result = input.schema.safeParse(parsed);
    if (!result.success) {
      // Which fields broke the schema and how (paths and zod codes only, never the content).
      const issues = result.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}:${i.code}`);
      log("warn", "provider.structured_invalid", { provider: "gemini", task: input.task, reason: "schema", issues });
      throw unexpected(result.error);
    }
    return { value: result.data, usage: out.usage, model: out.model, provider: out.provider };
  }

  /** Speech-to-text via Gemini's audio/video understanding. Uploaded File API copies are deleted after use. */
  async transcribe(input: TranscribeInput): Promise<GenerateOutput> {
    const mimeType = MEDIA_MIME[input.mimeType] ?? input.mimeType;
    let uploaded: { name: string; uri: string } | null = null;
    try {
      let media: Record<string, unknown>;
      if (input.bytes.byteLength <= INLINE_MEDIA_MAX_BYTES) {
        media = { inlineData: { mimeType, data: Buffer.from(input.bytes).toString("base64") } };
      } else {
        uploaded = await this.uploadFile(input.bytes, mimeType);
        media = { fileData: { mimeType, fileUri: uploaded.uri } };
      }
      return await this.complete({
        contents: [{ role: "user", parts: [media, { text: TRANSCRIBE_PROMPT[input.kind] }] }],
        generationConfig: { maxOutputTokens: 32000, thinkingConfig: { thinkingLevel: "low" } },
      });
    } finally {
      if (uploaded) await this.deleteFile(uploaded.name);
    }
  }

  private async uploadFile(bytes: Uint8Array, mimeType: string): Promise<{ name: string; uri: string }> {
    const headers = { "x-goog-api-key": this.apiKey };
    let start: Response;
    try {
      start = await this.fetch(`${API_ORIGIN}/upload/v1beta/files`, {
        method: "POST",
        headers: {
          ...headers,
          "content-type": "application/json",
          "x-goog-upload-protocol": "resumable",
          "x-goog-upload-command": "start",
          "x-goog-upload-header-content-length": String(bytes.byteLength),
          "x-goog-upload-header-content-type": mimeType,
        },
        body: JSON.stringify({ file: { display_name: "wonder-creator-media" } }),
      });
    } catch (e) {
      throw noResponse(e);
    }
    if (!start.ok) throw await errorFor(start, "files.upload");
    const uploadUrl = start.headers.get("x-goog-upload-url");
    if (!uploadUrl?.startsWith(`${API_ORIGIN}/`)) throw unexpected(new Error("missing or foreign upload URL"));

    let done: Response;
    try {
      done = await this.fetch(uploadUrl, {
        method: "POST",
        headers: { ...headers, "x-goog-upload-offset": "0", "x-goog-upload-command": "upload, finalize" },
        body: bytes as unknown as BodyInit,
      });
    } catch (e) {
      throw noResponse(e);
    }
    if (!done.ok) throw await errorFor(done, "files.upload");
    let file = ((await done.json()) as { file?: GeminiFile }).file;
    if (!file?.name || !file.uri) throw unexpected(new Error("upload returned no file"));

    // Video (and some audio) is processed server-side before it can be referenced.
    const deadline = Date.now() + FILE_READY_TIMEOUT_MS;
    while (file.state === "PROCESSING") {
      if (Date.now() > deadline) {
        await this.deleteFile(file.name);
        throw noResponse(new Error("file processing timed out"));
      }
      await new Promise((r) => setTimeout(r, FILE_POLL_MS));
      const res = await this.fetch(`${API_BASE}/${file.name}`, { headers });
      if (!res.ok) throw await errorFor(res, "files.get");
      file = (await res.json()) as GeminiFile;
    }
    if (file.state === "FAILED") {
      await this.deleteFile(file.name);
      throw new DomainError("provider_failed", "CreativeMind couldn't read this recording. The original is saved.");
    }
    return { name: file.name, uri: file.uri! };
  }

  /** Best effort: Gemini also expires uploaded files on its own after 48 hours. */
  private async deleteFile(name: string): Promise<void> {
    try {
      await this.fetch(`${API_BASE}/${name}`, { method: "DELETE", headers: { "x-goog-api-key": this.apiKey } });
    } catch {
      /* expiry covers it */
    }
  }

  /** Retrieval embeddings (gemini-embedding-2 uses prompt prefixes instead of task types). */
  async embed(input: EmbedInput): Promise<EmbedOutput> {
    const texts = input.items.map((it) => {
      const text = it.text.replace(/\s+/g, " ").trim().slice(0, EMBED_MAX_CHARS);
      return input.purpose === "query" ? `task: search result | query: ${text}` : `title: ${it.title?.trim() || "none"} | text: ${text}`;
    });
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += EMBED_BATCH) {
      const batch = texts.slice(i, i + EMBED_BATCH);
      const res = await this.postTo(`models/${GEMINI_EMBEDDING_MODEL}:batchEmbedContents`, {
        requests: batch.map((text) => ({
          model: `models/${GEMINI_EMBEDDING_MODEL}`,
          content: { parts: [{ text }] },
          output_dimensionality: EMBEDDING_DIMENSIONS,
        })),
      });
      let body: { embeddings?: Array<{ values?: number[] }> };
      try {
        body = (await res.json()) as typeof body;
      } catch (e) {
        throw unexpected(e);
      }
      const got = body.embeddings ?? [];
      if (got.length !== batch.length || got.some((e) => e.values?.length !== EMBEDDING_DIMENSIONS)) {
        throw unexpected(new Error("embedding count or width mismatch"));
      }
      for (const e of got) vectors.push(e.values!);
    }
    return { vectors, model: GEMINI_EMBEDDING_MODEL, dimensions: EMBEDDING_DIMENSIONS };
  }
}
