import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = `AIza${"x".repeat(31)}wxyz`;
const OTHER = `AQ.${"y".repeat(40)}abcd`;
const db = vi.hoisted(() => ({ rows: [] as { name: string; value: string; display: string; updated_at: string }[], error: null as { code: string } | null, stored: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service", () => ({
  serviceConfigured: () => true,
  serviceClient: () => ({
    rpc: async (fn: string, args: unknown) => {
      if (fn === "platform_connection_values") return db.error ? { data: null, error: db.error } : { data: db.rows, error: null };
      db.stored.push(args);
      return { data: [], error: null };
    },
  }),
}));

const row = (name: string, value: string) => ({ name, value, display: `••••••••${value.slice(-4)}`, updated_at: "2026-12-25T00:00:00Z" });

beforeEach(() => {
  vi.resetModules();
  db.rows = [];
  db.error = null;
  db.stored = [];
  vi.stubEnv("NODE_ENV", "production");
  for (const k of ["WONDERCREATOR_AI_PROVIDER", "WONDERCREATOR_AI_API_KEY", "WONDERCREATOR_AI_MODEL", "WONDERCREATOR_IMAGE_PROVIDER", "WONDERCREATOR_IMAGE_API_KEY", "GEMINI_API_KEY"]) vi.stubEnv(k, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the app's own AI keys", () => {
  it("uses a saved Gemini key for writing and pictures, with nothing in the environment", async () => {
    db.rows = [row("gemini_api_key", KEY)];
    const { platformImageProvider, platformProvider, platformReadiness } = await import("./platform-ai");
    expect((await platformProvider()).name).toBe("gemini");
    expect((await platformReadiness()).live).toBe(true);
    expect((await platformImageProvider()).live).toBe(true);
  });

  it("lets the saved keys win, each its own", async () => {
    vi.stubEnv("WONDERCREATOR_AI_PROVIDER", "gemini");
    vi.stubEnv("WONDERCREATOR_AI_API_KEY", "from-the-environment");
    vi.stubEnv("WONDERCREATOR_IMAGE_API_KEY", "pictures-from-the-environment");
    db.rows = [row("gemini_api_key", KEY)];
    const { freshPlatformEnv } = await import("./platform-connections");
    expect(await freshPlatformEnv()).toMatchObject({ WONDERCREATOR_AI_API_KEY: KEY, WONDERCREATOR_IMAGE_API_KEY: "pictures-from-the-environment" });
    db.rows.push(row("gemini_image_api_key", OTHER));
    expect(await freshPlatformEnv()).toMatchObject({ WONDERCREATOR_AI_API_KEY: KEY, WONDERCREATOR_IMAGE_API_KEY: OTHER });
  });

  it("switches from another provider, dropping its model, and never shows that provider's key as Gemini's", async () => {
    vi.stubEnv("WONDERCREATOR_AI_PROVIDER", "anthropic");
    vi.stubEnv("WONDERCREATOR_AI_API_KEY", "sk-another-provider");
    vi.stubEnv("WONDERCREATOR_AI_MODEL", "claude-opus-5");
    const { freshPlatformEnv, platformConnectionsView } = await import("./platform-connections");
    expect((await platformConnectionsView()).find((v) => v.name === "gemini_api_key")).toMatchObject({ source: "none", display: null });
    db.rows = [row("gemini_api_key", KEY)];
    const env = await freshPlatformEnv();
    expect(env.WONDERCREATOR_AI_PROVIDER).toBe("gemini");
    expect(env.WONDERCREATOR_AI_MODEL).toBeUndefined();
  });

  it("leaves the offline development model alone", async () => {
    vi.stubEnv("WONDERCREATOR_AI_PROVIDER", "offline");
    db.rows = [row("gemini_api_key", KEY)];
    const { platformProvider } = await import("./platform-ai");
    expect((await platformProvider()).name).toBe("offline");
  });

  it("keeps the saved key when a later read fails", async () => {
    db.rows = [row("gemini_api_key", KEY)];
    const { freshPlatformEnv } = await import("./platform-connections");
    await freshPlatformEnv();
    db.error = { code: "57014" };
    expect((await freshPlatformEnv()).WONDERCREATOR_AI_API_KEY).toBe(KEY);
  });

  it("asks Google before saving: a refused key is not saved, an unchecked one says so", async () => {
    const { savePlatformConnection } = await import("./platform-connections");
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 400 }));
    expect(await savePlatformConnection("c", "gemini_api_key", KEY)).toEqual({ ok: false, message: "Google didn't accept this key. Nothing was saved." });
    expect(db.stored).toHaveLength(0);
    vi.stubGlobal("fetch", async () => { throw new Error("down"); });
    expect(await savePlatformConnection("c", "gemini_api_key", KEY)).toMatchObject({ ok: true, note: expect.stringContaining("couldn't be reached") });
    vi.stubGlobal("fetch", async () => Response.json({ models: [] }));
    expect(await savePlatformConnection("c", "gemini_image_api_key", OTHER)).toEqual({ ok: true, note: undefined });
    expect(db.stored).toHaveLength(2);
    expect(db.stored[1]).toMatchObject({ p_name: "gemini_image_api_key", p_display: "••••••••abcd" });
  });

  it("is the only place the app picks the platform's provider, so a saved key is never missed", () => {
    const root = join(__dirname, "..");
    const bare = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.endsWith("platform-ai.ts"))
      .filter((f) => /\b(selectProvider|selectImageProvider|providerReadiness)\(/.test(readFileSync(join(root, f), "utf8")));
    expect(bare).toEqual([]);
  });
});
