import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { APIRequestContext, Browser } from "@playwright/test";
import { expect, newCreator, test, uid, type Page } from "./fixtures";

/**
 * The whole API, asked badly. Routes are read from the source, so a new one is covered the day it's added.
 * The rule everywhere: a bad request gets a clear refusal. Never a crash (500), never someone else's work.
 */
const API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../apps/web/src/app/api");
/** Routes that answer to a shared secret or a public page rather than a signed-in creator (apps/web/src/lib/api-routes.test.ts keeps the list honest). */
const NOT_SIGNED_IN = /jobs\/run|trend-runs\/work|\/webhooks?\/|account\/delete/;

const routes = readdirSync(API, { recursive: true, encoding: "utf8" })
  .filter((f) => path.basename(f) === "route.ts")
  .sort()
  .flatMap((f) =>
    [...readFileSync(path.join(API, f), "utf8").matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => ({
      method: m[1]!,
      path: `/api/${path.dirname(f).split(path.sep).join("/")}`,
    })),
  );
const fill = (p: string, value?: string) => p.replace(/\[[^\]]+\]/g, () => value ?? randomUUID());

interface Ask { as: APIRequestContext; method: string; path: string; body?: string; headers?: Record<string, string>; what: string }
interface Answer { ask: Ask; status: number; text: string }

async function send(ask: Ask): Promise<Answer> {
  const res = await ask.as.fetch(ask.path, {
    method: ask.method,
    maxRedirects: 0,
    headers: { "content-type": "application/json", ...ask.headers },
    ...(ask.method === "GET" ? {} : { data: Buffer.from(ask.body ?? "{}") }),
  });
  return { ask, status: res.status(), text: (await res.text()).slice(0, 400) };
}
async function sendAll(asks: Ask[]): Promise<Answer[]> {
  const out: Answer[] = [];
  const queue = asks.values();
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (const ask of queue) out.push(await send(ask));
  }));
  return out;
}
const line = (a: Answer) => `${a.status} ${a.ask.method} ${a.ask.path.slice(0, 120)} [${a.ask.what}] ${a.text.slice(0, 160)}`;
/** Crashes. An unconnected provider saying so is an honest answer, not one. */
const crashes = (all: Answer[]) => all.filter((a) => a.status >= 500 && !/"code":"provider_(unavailable|failed)"/.test(a.text)).map(line);

async function creators(browser: Browser, n: number): Promise<{ pages: Page[]; close: () => Promise<void> }> {
  const contexts = await Promise.all(Array.from({ length: n }, () => browser.newContext({ baseURL: test.info().project.use.baseURL })));
  const pages = await Promise.all(contexts.map((c) => c.newPage()));
  for (const p of pages) await newCreator(p);
  return { pages, close: async () => void (await Promise.all(contexts.map((c) => c.close()))) };
}
/** POST that must work: these tests are about what happens next. */
async function make(as: APIRequestContext, p: string, data: unknown): Promise<string> {
  const res = await as.post(`/api/v1${p}`, { data });
  const text = await res.text();
  expect(res.ok(), `${p}: ${res.status()} ${text.slice(0, 200)}`).toBe(true);
  return /"(?:id|sessionId)":"([0-9a-f-]{36})"/.exec(text)![1]!;
}

test.describe("every route, asked badly", () => {
  test.setTimeout(240_000);

  test("signed out, nothing answers with a creator's data", async ({ playwright, baseURL }) => {
    const nobody = await playwright.request.newContext({ baseURL });
    const all = await sendAll(routes.map((r) => ({ as: nobody, method: r.method, path: fill(r.path), what: "signed out" })));
    expect(routes.length).toBeGreaterThan(300);
    expect(crashes(all)).toEqual([]);
    const letIn = all.filter((a) => a.status < 400).map(line);
    // One answer is meant for everyone: which version is running, and nothing else (docs/releases.md).
    expect(letIn).toEqual([expect.stringMatching(/^200 GET \/api\/version \[signed out\] \{"version":"[0-9a-z]{1,12}"\}$/)]);
    await nobody.dispose();
  });

  test("bad ids, bad bodies, bad queries and other sites are refused, never a crash", async ({ browser }) => {
    const { pages, close } = await creators(browser, 4);
    let n = 0;
    const as = () => pages[n++ % pages.length]!.request;
    const asks: Ask[] = [];
    for (const r of routes.filter((x) => !NOT_SIGNED_IN.test(x.path))) {
      const add = (what: string, p: string, body?: string, headers?: Record<string, string>) => asks.push({ as: as(), method: r.method, path: p, body, headers, what });
      if (r.path.includes("[")) for (const bad of ["not-a-uuid", "------------------------------------", "%00", "'%20or%201=1--"]) add(`id ${bad}`, fill(r.path, bad));
      if (r.method === "GET") {
        add("odd query", `${fill(r.path)}?q=%00%25_(),.*:'%22%5C&limit=-1&offset=1e99&cursor=%7B%7D&before=x&page=-1&since=9999-99-99&type=x&tab=x&id=x`);
        add("long query", `${fill(r.path)}?q=${"a".repeat(3000)}&limit=NaN`);
      } else {
        for (const [what, body] of [["broken JSON", "{oops"], ["null", "null"], ["a list", "[]"], ["a number", "42"], ["nothing", ""]] as const) add(what, fill(r.path), body);
        add("another site", fill(r.path), "{}", { origin: "https://evil.example" });
        add("a hidden origin", fill(r.path), "{}", { origin: "null" });
      }
    }
    const all = await sendAll(asks);
    expect(all.length).toBeGreaterThan(2500);
    expect(crashes(all)).toEqual([]);
    expect(all.filter((a) => a.ask.headers?.origin && a.status !== 403).map(line)).toEqual([]);
    // Enough really got past the rate limit for this to mean something.
    expect(all.filter((a) => a.status === 429).length).toBeLessThan(all.length * 0.05);
    await close();
  });

  test("a good request with one bad field is refused or tidied, never a crash", async ({ browser }) => {
    const { pages, close } = await creators(browser, 6);
    const good: Array<[string, string, Record<string, unknown>]> = [
      ["POST", "/artifacts", { artifactType: "poem", title: "T", content: "b", materialIds: [] }],
      ["POST", "/projects", { title: "Room", brief: "b", goals: ["g"], budgetEnabled: true, budgetAmount: 5, budgetCurrency: "USD" }],
      ["POST", "/collections", { name: "C", description: "d" }],
      ["POST", "/memories", { category: "creative_fact", statement: "I like tea" }],
      ["POST", "/business/records", { kind: "brand_income", amount: 5, currency: "USD", description: "d", occurredOn: "2026-01-01" }],
      ["POST", "/dejavus", { name: "Boats", description: "d" }],
      ["POST", "/open-conversations", { title: "A", body: "b", intent: "ask", visibility: "public", inviteHandles: [] }],
      ["POST", "/communities", { title: "C", brief: "b", privacy: "public" }],
      ["POST", "/scrapbook", { body: "post", visibility: "public", attachments: [] }],
      ["POST", "/references/shelves", { name: "S", description: "d" }],
      ["POST", "/video-books", { kind: "teaser", title: "V", story: "A story" }],
      ["POST", "/campaigns", { title: "C", brandName: "B", usageRights: "u", brief: "b", budgetAmount: 5, currency: "USD", startsOn: "2026-01-01", endsOn: "2026-02-01" }],
      ["POST", "/trend-runs", { topic: "tea", region: "IN" }],
      ["POST", "/feedback", { clientId: randomUUID(), kind: "idea", message: "More art, please", page: "/me" }],
      ["PATCH", "/creators/me", { displayName: "D", bio: "b" }],
    ];
    const bad: Record<string, unknown> = {
      nothing: null, negative: -1, enormous: 1e308, empty: "", "very long": "x".repeat(100_000), "a list": [], "nested lists": [[[{}]]], yes: true,
      "characters a database can't hold": "\u0000\ud800", "no such date": "9999-99-99", "a prototype": "__proto__", "forty nines": "9".repeat(40),
    };
    let n = 0;
    const asks = good.flatMap(([method, p, data]) =>
      Object.keys(data).flatMap((field) =>
        Object.entries(bad).map(([what, value]): Ask => ({ as: pages[n++ % pages.length]!.request, method, path: `/api/v1${p}`, body: JSON.stringify({ ...data, [field]: value }), what: `${field}: ${what}` })),
      ),
    );
    const all = await sendAll(asks);
    expect(crashes(all)).toEqual([]);
    expect(all.filter((a) => a.status === 429).length).toBeLessThan(all.length * 0.25);
    await close();
  });
});

test("words with odd characters are kept, and can be searched for, whatever the punctuation", async ({ creator, page }) => {
  void creator;
  const api = page.request;
  const tag = uid();
  // A NUL and half an emoji can't be stored: they go, the words around them stay.
  const odd = await api.post("/api/v1/artifacts", { headers: { "content-type": "application/json" }, data: Buffer.from(`{"artifactType":"poem","title":"Tide ${tag}\\u0000","content":"half \\ud83c and whole 🌊"}`) });
  expect(odd.status(), await odd.text()).toBeLessThan(300);
  const title = `Rain, "salt" (100%) ${tag}`;
  const id = await make(api, "/artifacts", { artifactType: "poem", title, content: "x" });
  const session = await make(api, "/studio-sessions", { artifactId: id });
  const other = await make(api, "/artifacts", { artifactType: "poem", title: `Salt, rain (50%) ${tag}`, content: "x" });

  const searches = ["a,b", `it's "quoted"`, "back\\slash", "(paren", ")", "100%", "a:b", "!!", "<->", "tide & moon", "é😀", "\u0000", "*", "&|", "a.b,id.eq.1"];
  for (const q of searches)
    for (const p of ["/materials", "/artifacts", "/search", "/collaborators", "/dejavus", "/communities", `/studio-sessions/${session}/bring-in`]) {
      const res = await api.get(`/api/v1${p}?q=${encodeURIComponent(q)}`);
      expect(res.status(), `${p} for ${JSON.stringify(q)}: ${(await res.text()).slice(0, 200)}`).toBe(200);
    }
  // Commas, quotes and percent signs are looked for as written, not read as part of the query.
  const found = async (q: string) => (await api.get(`/api/v1/studio-sessions/${session}/bring-in?q=${encodeURIComponent(q)}`)).text();
  expect(await found(`Salt, rain (50%) ${tag}`)).toContain(other);
  expect(await found(`Salt, rain (5_%) ${tag}`)).not.toContain(other);
});

test("another creator can't read, change, delete or join private work by knowing its address", async ({ creator, page, openContext }) => {
  void creator;
  const mine = page.request;
  const secret = `Secret ${uid()}`;
  const [artifact, project, collection, memory, shelf, community, book] = [
    await make(mine, "/artifacts", { artifactType: "poem", title: secret, content: secret }),
    await make(mine, "/projects", { title: secret }),
    await make(mine, "/collections", { name: secret }),
    await make(mine, "/memories", { category: "creative_fact", statement: secret }),
    await make(mine, "/references/shelves", { name: secret }),
    await make(mine, "/communities", { title: secret, privacy: "private" }),
    await make(mine, "/video-books", { kind: "teaser", title: secret, story: secret }),
  ];
  const session = await make(mine, "/studio-sessions", { artifactId: artifact });
  const before = await (await mine.get(`/api/v1/artifacts/${artifact}/versions`)).text();
  expect(before).toContain(secret);

  const { page: theirs } = await openContext("stranger");
  await newCreator(theirs);
  const [room, box] = [await make(theirs.request, "/projects", { title: "Mine" }), await make(theirs.request, "/collections", { name: "Mine" })];
  const attacks: Array<[string, string, unknown?]> = [
    ["GET", `/artifacts/${artifact}`], ["GET", `/artifacts/${artifact}/versions`], ["GET", `/artifacts/${artifact}/export`],
    ["PATCH", `/artifacts/${artifact}`, { title: "hacked" }], ["DELETE", `/artifacts/${artifact}?confirm=true`],
    ["POST", `/artifacts/${artifact}/versions`, { content: "hacked" }], ["POST", `/artifacts/${artifact}/shares`, { kind: "link" }], ["POST", `/artifacts/${artifact}/comments`, { body: "hi" }],
    ["GET", `/projects/${project}`], ["PATCH", `/projects/${project}`, { title: "hacked" }], ["DELETE", `/projects/${project}?confirm=true`], ["POST", `/projects/${project}/tasks`, { title: "hacked" }],
    ["GET", `/collections/${collection}`], ["PATCH", `/collections/${collection}`, { name: "hacked" }], ["DELETE", `/collections/${collection}?confirm=true`], ["POST", `/collections/${collection}/items`, { materialIds: [artifact] }],
    ["PATCH", `/memories/${memory}`, { category: "creative_fact", statement: "hacked" }], ["DELETE", `/memories/${memory}`],
    ["PATCH", `/references/shelves/${shelf}`, { name: "hacked" }], ["DELETE", `/references/shelves/${shelf}`],
    ["PATCH", `/communities/${community}`, { privacy: "public" }], ["POST", `/communities/${community}/join`, {}],
    ["GET", `/studio-sessions/${session}`], ["PATCH", `/studio-sessions/${session}`, { outputMode: "writing" }],
    ["PATCH", `/video-books/${book}`, { title: "hacked" }], ["DELETE", `/video-books/${book}`], ["POST", `/video-books/${book}/items`, { kind: "character", name: "hacked", details: {} }],
    // Reaching someone else's work through one's own.
    ["POST", "/studio-sessions", { artifactId: artifact }], ["POST", `/projects/${room}/items`, { kind: "artifact", ids: [artifact] }], ["POST", `/collections/${box}/items`, { materialIds: [artifact] }],
  ];
  for (const [method, p, body] of attacks) {
    const a = await send({ as: theirs.request, method, path: `/api/v1${p}`, body: JSON.stringify(body ?? {}), what: "a stranger" });
    expect(a.text, line(a)).not.toContain(secret);
    // A list may answer "nothing here"; a change must be refused outright.
    expect([400, 403, 404, 405, 422, ...(method === "GET" ? [200] : [])], line(a)).toContain(a.status);
  }
  // Nothing was touched.
  expect(await (await mine.get(`/api/v1/artifacts/${artifact}/versions`)).text()).toBe(before);
  for (const p of [`/artifacts/${artifact}`, `/projects/${project}`, `/collections/${collection}`]) expect(await (await mine.get(`/api/v1${p}`)).text(), p).toContain(secret);
});
