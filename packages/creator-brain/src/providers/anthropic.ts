import Anthropic from "@anthropic-ai/sdk";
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
} from "./types";

const DEFAULT_MODEL = "claude-opus-5";

/** Effort per task: quick classification stays light; creative work gets depth. */
const EFFORT: Record<TaskKind, "low" | "medium" | "high"> = {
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

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;

function toBlocks(content: string | ContentPart[]): string | BetaContentBlockParam[] {
  if (typeof content === "string") return content;
  return content.map((p): BetaContentBlockParam =>
    p.type === "text"
      ? { type: "text", text: p.text }
      : { type: "image", source: { type: "base64", media_type: p.mediaType, data: p.dataBase64 } },
  );
}

function toMessages(messages: ModelMessage[]): BetaMessageParam[] {
  return messages.map((m) => ({ role: m.role, content: toBlocks(m.content) }));
}

type JsonNode = Record<string, unknown>;

/** Limits Anthropic's structured outputs refuse with a 400, in words the model can follow; zod still enforces them. */
const LIMIT_WORDS: Record<string, (v: unknown) => string> = {
  minItems: (v) => `At least ${v} entries.`,
  maxItems: (v) => `At most ${v} entries.`,
  minimum: (v) => `At least ${v}.`,
  maximum: (v) => `At most ${v}.`,
  exclusiveMinimum: (v) => `More than ${v}.`,
  exclusiveMaximum: (v) => `Less than ${v}.`,
  multipleOf: (v) => `A multiple of ${v}.`,
  uniqueItems: () => "No repeats.",
};

/**
 * A JSON Schema the API accepts. It refuses the whole request over a list or number limit (only `minItems` 0 or 1 is
 * allowed) or `oneOf`, so limits move into the description. The SDK's own `transformJSONSchema` isn't used because it
 * also turns `enum` and `const`, which the API does enforce, into prose.
 */
export function anthropicSchema(node: JsonNode): JsonNode {
  const out: JsonNode = {};
  const words: string[] = [];
  const each = (v: unknown) => Object.fromEntries(Object.entries(v as Record<string, JsonNode>).map(([k, s]) => [k, anthropicSchema(s)]));
  for (const [k, v] of Object.entries(node)) {
    if (k === "$schema") continue;
    if (k === "properties" || k === "$defs" || k === "definitions") out[k] = each(v);
    else if (k === "items") out[k] = anthropicSchema(v as JsonNode);
    else if (k === "anyOf" || k === "oneOf") out.anyOf = (v as JsonNode[]).map(anthropicSchema);
    else if (k === "allOf") out[k] = (v as JsonNode[]).map(anthropicSchema);
    else if (k in LIMIT_WORDS) {
      if (k === "minItems" && typeof v === "number") out[k] = Math.min(v, 1);
      const implied = (k === "minItems" && (v as number) <= 1) || Math.abs(Number(v)) === Number.MAX_SAFE_INTEGER; // zod's .int() adds the latter
      if (!implied) words.push(LIMIT_WORDS[k]!(v));
    } else out[k] = v;
  }
  if (out.type === "object") out.additionalProperties = false;
  if (words.length) out.description = [out.description, ...words].filter(Boolean).join(" ");
  return out;
}

/** Why a call failed, for operators. A 400's message is logged only when it is about our own schema, never content. */
function logApiError(e: unknown): void {
  if (!(e instanceof Anthropic.APIError)) return;
  const inner = (e.error as { error?: { type?: string; message?: string } } | undefined)?.error;
  const message = inner?.message ?? "";
  const safe = e.status !== 400 || message.startsWith("output_config");
  log("warn", "provider.http_error", { provider: "anthropic", status: e.status ?? null, reason: inner?.type ?? "", ...(safe ? { message: message.slice(0, 240) } : {}) });
}

function mapError(e: unknown): DomainError {
  if (e instanceof DomainError) return e;
  logApiError(e);
  if (e instanceof Anthropic.RateLimitError) {
    return new DomainError("provider_unavailable", "CreativeMind is busy right now. Please try again in a moment.", { cause: e });
  }
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new DomainError("provider_unavailable", "CreativeMind isn't available right now.", { cause: e });
  }
  if (e instanceof Anthropic.BadRequestError) {
    // Anthropic answers an empty credit balance with a 400 that says so; only a top-up fixes it.
    if (/credit balance|billing/i.test(e.message)) {
      return new DomainError("provider_unavailable", "CreativeMind is paused: the AI provider's credit has run out. Top it up in the Anthropic Console to continue.", { cause: e });
    }
    return new DomainError("provider_failed", "CreativeMind couldn't work with that request.", { cause: e });
  }
  if (e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIError) {
    return new DomainError("provider_failed", "CreativeMind didn't respond. Nothing was changed; please try again.", { cause: e });
  }
  return new DomainError("provider_failed", "CreativeMind didn't respond. Nothing was changed; please try again.", { cause: e });
}

export class AnthropicProvider implements CreativeModelProvider {
  readonly name = "anthropic";
  readonly live = true;
  private client: Anthropic;
  private model: string;

  constructor(opts: { apiKey?: string; model?: string; fetch?: typeof fetch; maxRetries?: number } = {}) {
    this.client = new Anthropic({ apiKey: opts.apiKey, maxRetries: opts.maxRetries ?? 2, fetch: opts.fetch });
    this.model = opts.model || DEFAULT_MODEL;
  }

  modelFor(): string {
    return this.model;
  }

  private params(input: GenerateInput) {
    return {
      model: this.model,
      max_tokens: input.maxTokens ?? MAX_TOKENS[input.task],
      system: input.system,
      messages: toMessages(input.messages),
      thinking: { type: "adaptive" as const },
      output_config: { effort: EFFORT[input.task] },
      // Server-side fallback on a policy decline; the rescue model is chosen by the API.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default" as const,
    };
  }

  private finish(msg: Anthropic.Beta.Messages.BetaMessage): GenerateOutput {
    if (msg.stop_reason === "refusal") {
      throw new DomainError("provider_failed", "CreativeMind can't help with that particular request. Try rephrasing or choosing different material.");
    }
    // A reply cut off at the token cap fails to parse; say so for operators (never the content).
    if (msg.stop_reason && msg.stop_reason !== "end_turn") log("warn", "provider.finish_reason", { provider: "anthropic", finishReason: msg.stop_reason, outputTokens: msg.usage.output_tokens });
    const text = msg.content
      .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return {
      text,
      usage: { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
      model: msg.model,
      provider: this.name,
    };
  }

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    try {
      const stream = this.client.beta.messages.stream(this.params(input));
      return this.finish(await stream.finalMessage());
    } catch (e) {
      throw mapError(e);
    }
  }

  async *stream(input: GenerateInput): AsyncIterable<GenerateChunk> {
    let stream;
    try {
      stream = this.client.beta.messages.stream(this.params(input));
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        }
      }
      yield { type: "done", output: this.finish(await stream.finalMessage()) };
    } catch (e) {
      throw mapError(e);
    }
  }

  async structured<T>(input: StructuredInput<T>): Promise<StructuredOutput<T>> {
    const schema = anthropicSchema(z.toJSONSchema(input.schema, { target: "draft-7" }) as JsonNode);
    try {
      const params = this.params(input);
      const stream = this.client.beta.messages.stream({
        ...params,
        output_config: { ...params.output_config, format: { type: "json_schema", schema } },
      });
      const out = this.finish(await stream.finalMessage());
      let parsed: unknown;
      try {
        parsed = JSON.parse(out.text);
      } catch (e) {
        log("warn", "provider.structured_invalid", { provider: "anthropic", task: input.task, reason: "not_json", length: out.text.length });
        throw new DomainError("provider_failed", "CreativeMind returned something unexpected. Please try again.", { cause: e });
      }
      const result = input.schema.safeParse(parsed);
      if (!result.success) {
        // Which fields broke the schema and how (paths and zod codes only, never the content).
        const issues = result.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}:${i.code}`);
        log("warn", "provider.structured_invalid", { provider: "anthropic", task: input.task, reason: "schema", issues });
        throw new DomainError("provider_failed", "CreativeMind returned something unexpected. Please try again.", { cause: result.error });
      }
      return { value: result.data, usage: out.usage, model: out.model, provider: out.provider };
    } catch (e) {
      throw mapError(e);
    }
  }
}
