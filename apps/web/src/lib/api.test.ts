import { DomainError } from "@wonder/core";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// The wrapper every API route goes through, with the session and database played by stubs.
const world = vi.hoisted(() => ({ sub: null as string | null, creator: null as { id: string } | null, mfa: false, lookups: 0 }));
vi.mock("./supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: world.sub ? { claims: { sub: world.sub } } : null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (world.lookups++, { data: world.creator }) }) }) }),
  }),
}));
vi.mock("./supabase/service", () => ({ serviceClient: () => null, serviceConfigured: () => false }));
vi.mock("./mfa", () => ({ mfaPending: async () => world.mfa }));
vi.mock("./notifications", () => ({ forgetNotifications: () => undefined }));

import { forgetCreatorId, readForm, readJson, requireUuid, withApi, type ApiOptions } from "./api";

let n = 0;
/** A request to a path of its own, so one test's rate limit never counts against another's. */
function request(method = "GET", init: { headers?: Record<string, string>; body?: BodyInit } = {}, path = `/api/v1/t${++n}`) {
  return new NextRequest(`https://app.test${path}`, { method, body: init.body, headers: { host: "app.test", ...init.headers } });
}
const params = { params: Promise.resolve({}) };
async function run(handler: Parameters<typeof withApi>[0], req = request(), opts?: ApiOptions) {
  const res = await withApi(handler, opts)(req, params);
  return { status: res.status, headers: res.headers, body: (await res.json().catch(() => null)) as { error?: { code: string; message: string; requestId: string; details?: unknown } } & Record<string, unknown> };
}
const never = () => {
  throw new Error("the handler must not run");
};

beforeEach(() => {
  world.sub = `user-${++n}`;
  world.creator = { id: `creator-${n}` };
  world.mfa = false;
  world.lookups = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("a handler that breaks", () => {
  it("answers 500 without internals, with or without route parameters", async () => {
    const breaks = withApi(async () => {
      throw new Error("secret detail");
    });
    for (const route of [params, {} as typeof params]) {
      const res = await breaks(request(), route);
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain("secret detail");
    }
  });
});

describe("who gets in", () => {
  it("signed out: 401 and the handler never runs", async () => {
    world.sub = null;
    expect(await run(never)).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
  });
  it("a session whose creator is gone: 401", async () => {
    world.creator = null;
    expect((await run(never)).status).toBe(401);
  });
  it("two-step verification still owed: 401, except where it is being paid", async () => {
    world.mfa = true;
    expect((await run(never)).status).toBe(401);
    expect((await run(async () => ({ ok: 1 }), request(), { allowPendingMfa: true })).status).toBe(200);
  });
  it("a public route runs signed out, with no creator to act as", async () => {
    world.sub = null;
    let seen: unknown;
    await run(async (ctx) => ((seen = [ctx.userId, ctx.creatorId]), null), request(), { public: true });
    expect(seen).toEqual(["", ""]);
  });
  it("two-step verification still holds on a public route when signed in", async () => {
    world.mfa = true;
    expect((await run(never, request(), { public: true })).status).toBe(401);
  });
  it("a route whose feature is off doesn't exist, even signed out", async () => {
    vi.stubEnv("WONDERCREATOR_FLAG_VIDEO_BOOKS_ENABLED", "off");
    world.sub = null;
    expect((await run(never, request(), { feature: "video_books_enabled" })).status).toBe(404);
    vi.unstubAllEnvs();
  });
  it("the creator id is remembered per user, and forgotten when the account goes", async () => {
    const h = async (c: { creatorId: string }) => ({ id: c.creatorId });
    const first = await run(h);
    await run(h);
    expect(world.lookups).toBe(1);
    world.creator = null;
    forgetCreatorId(world.sub!);
    expect(first.status).toBe(200);
    expect((await run(never)).status).toBe(401);
  });
});

describe("requests from other sites", () => {
  it.each([
    ["another site", "https://evil.test"], ["a subdomain", "https://a.app.test"], ["another port", "https://app.test:8443"],
    ["our name as a prefix", "https://app.test.evil.test"], ["a sandboxed frame", "null"], ["garbage", "::::"],
  ])("a write from %s is refused", async (_what, origin) => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect((await run(never, request(method, { headers: { origin } }))).status).toBe(403);
  });
  it("Fetch Metadata alone is enough to refuse", async () => {
    for (const site of ["cross-site", "same-site"]) expect((await run(never, request("POST", { headers: { "sec-fetch-site": site } }))).status).toBe(403);
  });
  it("our own pages, and callers that aren't browsers, can write", async () => {
    for (const headers of [{ origin: "https://app.test", "sec-fetch-site": "same-origin" }, {}] as Array<Record<string, string>>) expect((await run(async () => null, request("POST", { headers }))).status).toBe(200);
  });
  it("a public route still refuses a foreign Origin", async () => {
    expect((await run(never, request("POST", { headers: { origin: "https://evil.test" } }), { public: true })).status).toBe(403);
  });
});

describe("limits", () => {
  it("writes past the route's limit get 429 and when to retry; another user is unaffected", async () => {
    const go = () => run(async () => null, request("POST", {}, "/api/v1/limited"), { rateLimit: 3 });
    const statuses = (await Promise.all(Array.from({ length: 5 }, go))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(3);
    const refused = await go();
    expect([refused.status, refused.headers.get("retry-after")]).toEqual([429, "60"]);
    world.sub = "someone-else";
    expect((await go()).status).toBe(200);
  });
});

describe("what an error says", () => {
  it("an unexpected error says nothing about itself", async () => {
    const r = await run(async () => {
      throw new Error("connect ECONNREFUSED postgres://admin:hunter2@db");
    });
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toMatch(/hunter2|ECONNREFUSED|stack/);
  });
  it("a domain error keeps its status and words, and never its cause", async () => {
    const r = await run(async () => {
      throw new DomainError("conflict", "Already done.", { cause: new Error("secret detail") });
    });
    expect(r).toMatchObject({ status: 409, body: { error: { code: "conflict", message: "Already done." } } });
    expect(JSON.stringify(r.body)).not.toContain("secret detail");
  });
  it("a failed check names the field, without echoing what was sent", async () => {
    const r = await run(async () => z.object({ a: z.object({ b: z.number() }) }).parse({ a: { b: "private words" } }));
    expect(r.status).toBe(422);
    expect(r.body.error!.details).toMatchObject([{ path: "a.b" }]);
    expect(JSON.stringify(r.body)).not.toContain("private words");
  });
  it("every answer is traceable and uncached, and a caller's id is cut to length", async () => {
    const r = await run(async () => null, request("GET", { headers: { "x-request-id": "z".repeat(500) } }));
    expect(r.headers.get("x-request-id")).toBe("z".repeat(64));
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
});

describe("reading what was sent", () => {
  const read = (body: BodyInit, headers: Record<string, string> = {}, max?: number) => readJson(request("POST", { body, headers }), max);
  it("broken JSON and null are refused; nothing at all is an empty object", async () => {
    for (const bad of ["{", "{'a':1}", "undefined", "null", " null ", '{"a":1}}']) await expect(read(bad)).rejects.toMatchObject({ status: 422 });
    expect(await read("")).toEqual({});
  });
  it("too much is refused by its real size, whatever content-length claims", async () => {
    await expect(read(`"${"x".repeat(200)}"`, { "content-length": "2" }, 100)).rejects.toMatchObject({ status: 413 });
    await expect(read("{}", { "content-length": "999999999" }, 100)).rejects.toMatchObject({ status: 413 });
  });
  it("__proto__ in a body stays data", async () => {
    await read('{"__proto__":{"admin":true}}');
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });
  it("a form that isn't one is the caller's mistake", async () => {
    for (const [body, type] of [["{}", "application/json"], ["junk", "multipart/form-data; boundary=x"], ["junk", "multipart/form-data"]]) {
      await expect(readForm(request("POST", { body, headers: { "content-type": type! } }))).rejects.toMatchObject({ status: 422 });
    }
  });
  it("ids are whole UUIDs or not found", () => {
    const id = "0b0e6c1e-7f1d-4c57-9c4f-1a2b3c4d5e6f";
    expect(requireUuid(id)).toBe(id);
    for (const bad of [undefined, "", "-".repeat(36), id.slice(1), `${id} `, `${id}\n`, id.replace("-", "0"), "../../etc/passwd", "' or 1=1 --"]) expect(() => requireUuid(bad, "room")).toThrow("We couldn't find that room.");
  });
});
