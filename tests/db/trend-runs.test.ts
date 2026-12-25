import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { advanceTrendRenders, confirmTrendRun, createTrendRun, deleteTrendRun, expireYouTubeDetails, findRunTrends, listTrendRuns, OfflineProvider, requestTrendScripts, sweepTrendMedia, trendDownloadLink, trendRunView, UnavailableImageProvider, writeRunScripts, type TrendDeps, type TrendItem, type VideoProvider } from "@wonder/creator-brain";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, cleanupTestCreators, createTestCreator, expectNoRowsAffected, expectOk, type TestCreator } from "./helpers";

const admin = adminClient() as unknown as AppDb;
let maya: TestCreator;
let other: TestCreator;
const db = (x: TestCreator) => x.client as unknown as AppDb;

const MP4 = new Uint8Array([0, 0, 0, 24, ...Array.from("ftypisom").map((c) => c.charCodeAt(0)), 0, 0, 0, 0]);
const trend: TrendItem = { platform: "youtube", id: "abc12345", url: "https://www.youtube.com/shorts/abc12345", title: "Tea in 30 seconds", channel: "Chai", format: "short", views: 1000, durationS: 30, publishedAt: null, thumbnailUrl: null, tags: [], description: "" };

/** A live stand-in for the video model (tests only): every clip finishes on the first check. */
function fakeVideo(): VideoProvider & { starts: Array<{ extendUri?: string | null }> } {
  const p = {
    name: "test",
    live: true,
    model: "test-video",
    starts: [] as Array<{ extendUri?: string | null }>,
    async start(req: { extendUri?: string | null }) {
      p.starts.push({ extendUri: req.extendUri });
      return { operation: `models/test-video/operations/op${p.starts.length}` };
    },
    async check(operation: string) {
      return { done: true as const, uri: `https://generativelanguage.googleapis.com/v1beta/files/${operation.split("/").pop()}` };
    },
    async download() {
      return MP4;
    },
  };
  return p;
}

function deps(video: VideoProvider, items: TrendItem[] = [trend]): TrendDeps {
  return {
    service: admin,
    model: new OfflineProvider(),
    video,
    images: new UnavailableImageProvider(),
    imageModel: "none",
    sources: { youtube: { platform: "youtube", search: async () => items } },
    toThumbnail: async (bytes) => ({ bytes, width: 1280, height: 720 }),
    sleep: async () => {},
  };
}

beforeAll(async () => {
  [maya, other] = await Promise.all(["trMaya", "trOther"].map((l) => createTestCreator(l)));
});
afterAll(cleanupTestCreators);

describe("Trend Kit runs", () => {
  it("searches for free and stops, writes only when asked, waits for the go-ahead, then makes the rest", async () => {
    const video = fakeVideo();
    const d = deps(video);
    const { id } = await createTrendRun(admin, maya.creatorId, "  morning   tea ");
    let asked = 0;
    const model = new OfflineProvider();
    d.model = { name: "offline", live: false, modelFor: () => "x", generate: model.generate.bind(model), stream: model.stream.bind(model), structured: (input) => (asked++, model.structured(input)) };
    await expect(requestTrendScripts(admin, maya.creatorId, id)).rejects.toThrow(/still being found/);
    await findRunTrends(d, id);
    let view = (await trendRunView(db(maya), admin, id))!;
    expect(view).toMatchObject({ status: "found", canWriteScripts: true, outputs: [], style: null });
    expect(view.trends).toHaveLength(1);
    await writeRunScripts(d, id); // nobody asked: nothing is written
    await writeRunScripts(d, id, { resume: true });
    expect(asked).toBe(0);
    expect(video.starts).toHaveLength(0);

    // Someone else can't spend on it, and of three taps at once only one starts the work.
    await expect(requestTrendScripts(admin, other.creatorId, id)).rejects.toThrow(/couldn't find/);
    const taps = await Promise.all([1, 2, 3].map(() => requestTrendScripts(admin, maya.creatorId, id)));
    expect(taps.filter(Boolean)).toHaveLength(1);
    await writeRunScripts(d, id, { resume: true }); // a worker that is still busy isn't taken over
    expect(asked).toBe(0);
    await writeRunScripts(d, id);
    expect(asked).toBe(1);
    expect(await requestTrendScripts(admin, maya.creatorId, id)).toBe(false);
    await findRunTrends(d, id); // a late search changes nothing

    view = (await trendRunView(db(maya), admin, id))!;
    expect(view.topic).toBe("morning tea");
    expect(view.status).toBe("first_reel");
    expect(view.sourceStatus).toEqual({ youtube: "ok", instagram: "not_connected" });
    expect(view.outputs.map((o) => [o.kind, o.sequence, o.renderStatus])).toEqual([
      ["reel", 0, "queued"],
      ["reel", 1, "waiting"],
      ["reel", 2, "waiting"],
      ["video", 3, "waiting"],
    ]);

    // Only the first Reel is rendered before confirmation: 4 clips, each later one extending the video so far.
    await advanceTrendRenders(d, { deadlineAt: Date.now() + 600_000, runId: id });
    expect(video.starts).toHaveLength(4);
    expect(video.starts[0].extendUri).toBeNull();
    expect(video.starts[1].extendUri).toMatch(/files\/op1$/);
    view = (await trendRunView(db(maya), admin, id))!;
    expect(view.status).toBe("awaiting_confirmation");
    expect(view.outputs[0]).toMatchObject({ renderStatus: "ready", hasMedia: true, durationS: 29 });
    expect(view.outputs.slice(1).every((o) => o.renderStatus === "waiting")).toBe(true);

    // Someone else can neither confirm it nor see it.
    await expect(confirmTrendRun(d, other.creatorId, id)).rejects.toThrow(/couldn't find/);
    await confirmTrendRun(d, maya.creatorId, id);
    await confirmTrendRun(d, maya.creatorId, id); // a double tap queues nothing twice
    await advanceTrendRenders(d, { deadlineAt: Date.now() + 600_000, runId: id });
    expect(video.starts).toHaveLength(4 + 4 + 4 + 9);
    view = (await trendRunView(db(maya), admin, id))!;
    expect(view.status).toBe("ready");
    expect(view.outputs.every((o) => o.renderStatus === "ready")).toBe(true);
    // Image creation isn't connected here: the thumbnails say so, nothing is faked.
    expect(view.outputs[3].thumbnails.map((t) => t.status)).toEqual(["not_connected", "not_connected"]);
    // Provider internals never reach the creator.
    expect(JSON.stringify(view)).not.toMatch(/operations\/|generativelanguage/);
  });

  it("is private to its creator, and only the server writes it", async () => {
    const [run] = await listTrendRuns(db(maya));
    expect(await listTrendRuns(db(other))).toEqual([]);
    expect(await trendRunView(db(other), admin, run.id)).toBeNull();
    expect(expectOk(await db(other).from("trend_outputs").select("id").eq("run_id", run.id))).toEqual([]);
    expect(expectOk(await db(other).from("trend_thumbnails").select("id"))).toEqual([]);
    // No write policies: a creator can't forge a run, flip a status or skip the confirmation.
    expect((await db(maya).from("trend_runs").insert({ creator_id: maya.creatorId, topic: "forged" })).error).not.toBeNull();
    expectNoRowsAffected(await db(maya).from("trend_runs").update({ status: "rendering" }).eq("id", run.id).select("id"));
    expectNoRowsAffected(await db(maya).from("trend_outputs").update({ render_status: "queued" }).eq("run_id", run.id).select("id"));
    expectNoRowsAffected(await db(maya).from("trend_runs").delete().eq("id", run.id).select("id"));
    expect((await trendRunView(db(maya), admin, run.id))?.status).toBe("ready");
  });

  it("gives a download link to the owner only, and removes the video a day after its first download", async () => {
    const [run] = await listTrendRuns(db(maya));
    const view = (await trendRunView(db(maya), admin, run.id))!;
    const reel = view.outputs[0];
    await expect(trendDownloadLink(db(other), admin, other.creatorId, reel.id)).rejects.toThrow(/couldn't find/);
    const link = await trendDownloadLink(db(maya), admin, maya.creatorId, reel.id);
    expect(link.fileName).toBe("morning-tea-reel-1.mp4");
    expect(link.url).toContain("token=");

    expect(await sweepTrendMedia(admin, Date.now() + 23 * 3_600_000)).toBe(0); // within the day's grace
    expect(await sweepTrendMedia(admin, Date.now() + 25 * 3_600_000)).toBe(1);
    const after = (await trendRunView(db(maya), admin, run.id))!;
    expect(after.outputs[0]).toMatchObject({ renderStatus: "removed", hasMedia: false });
    expect(after.outputs[0].script?.title).toBeTruthy(); // the script, caption and tags stay with the run
    expect(after.outputs[1].hasMedia).toBe(true); // not downloaded yet: kept (up to 7 days)
    await expect(trendDownloadLink(db(maya), admin, maya.creatorId, reel.id)).rejects.toThrow(/isn't here any more/);
    expect(await sweepTrendMedia(admin, Date.now() + 8 * 24 * 3_600_000)).toBe(3);
  });

  it("keeps the trends when the writing fails, so it can be asked for again", async () => {
    const d = deps(fakeVideo());
    const { id } = await createTrendRun(admin, maya.creatorId, "coffee");
    await findRunTrends(d, id);
    expect(await requestTrendScripts(admin, maya.creatorId, id)).toBe(true);
    const broken = { ...d, model: { ...d.model, structured: async () => Promise.reject(new Error("down")) } as unknown as TrendDeps["model"] };
    await writeRunScripts(broken, id);
    expect(await trendRunView(db(maya), admin, id)).toMatchObject({ status: "failed", errorCode: "scripts_failed", canWriteScripts: true, trends: [{ id: trend.id }] });
    expect(await requestTrendScripts(admin, maya.creatorId, id)).toBe(true);
    await writeRunScripts(d, id);
    expect(await trendRunView(db(maya), admin, id)).toMatchObject({ status: "first_reel", errorCode: null });
  });

  it("reuses a topic YouTube answered in the last day, for anyone, without making the answer look newer", async () => {
    let searches = 0;
    const d = deps(fakeVideo());
    d.sources = { youtube: { platform: "youtube", search: async () => (searches++, [trend]) } };
    const start = Date.now();
    const topic = `Street Food ${start}`; // other test files share this database
    const find = async (who: TestCreator, t: string, hours: number) => {
      const { id } = await createTrendRun(admin, who.creatorId, t);
      await findRunTrends({ ...d, now: () => start + hours * 3_600_000 }, id);
      return expectOk(await admin.from("trend_runs").select("status, trends, youtube_found_at").eq("id", id).single());
    };
    const first = await find(maya, topic, 0);
    expect(searches).toBe(1);
    const again = await find(other, `  ${topic.toUpperCase().replace(" ", "   ")} `, 20);
    expect(searches).toBe(1);
    expect(again).toEqual(first); // the same videos, and the time YouTube was really asked
    await find(maya, `${topic} stalls`, 20);
    expect(searches).toBe(2);
    await find(maya, topic, 25); // a day after the first answer, whoever reused it since
    expect(searches).toBe(3);
    for (const r of await listTrendRuns(db(other))) await deleteTrendRun(db(other), admin, other.creatorId, r.id);
  });

  it("deletes only YouTube's video details, 30 calendar days after YouTube was asked", async () => {
    const reel: TrendItem = { ...trend, platform: "instagram", id: "ig1", url: "https://www.instagram.com/reel/ig1/", format: "reel" };
    const d = deps(fakeVideo());
    d.sources = { ...d.sources, instagram: { platform: "instagram", search: async () => [reel] } };
    const found = Date.now() - 400 * 86_400_000; // long ago, so the sweep below can't touch other tests' runs
    const at = { ...d, now: () => found };
    const both = await createTrendRun(admin, maya.creatorId, `both ${found}`);
    await findRunTrends(at, both.id);
    expect(await requestTrendScripts(admin, maya.creatorId, both.id)).toBe(true);
    await writeRunScripts(at, both.id);
    const only = await createTrendRun(admin, maya.creatorId, `only ${found}`);
    await findRunTrends({ ...at, sources: deps(fakeVideo()).sources }, only.id);
    const before = (await trendRunView(db(maya), admin, both.id, found))!;
    expect(before.trends.map((t) => t.platform)).toEqual(["youtube", "instagram"]);
    const day = Math.floor(found / 86_400_000) * 86_400_000;

    await expireYouTubeDetails(admin, day + 30 * 86_400_000 - 1);
    expect(await trendRunView(db(maya), admin, both.id, found)).toEqual(before);

    // From the 30th day nothing shows them, even before the daily job has run.
    expect((await trendRunView(db(maya), admin, both.id, day + 30 * 86_400_000))!.trends).toEqual([reel]);
    expect(expectOk(await admin.from("trend_runs").select("trends").eq("id", both.id).single()).trends).toHaveLength(2);

    expect(await expireYouTubeDetails(admin, day + 30 * 86_400_000)).toBe(2);
    expect(await trendRunView(db(maya), admin, both.id, found)).toEqual({ ...before, trends: [reel], sourceStatus: { youtube: "removed", instagram: "ok" } });
    expect(await trendRunView(db(maya), admin, only.id, found)).toMatchObject({ status: "found", trends: [], canWriteScripts: false });
    await expect(requestTrendScripts(admin, maya.creatorId, only.id)).rejects.toThrow(/removed after 30 days/);
    // Only the server may run it.
    expect((await db(maya).rpc("trend_youtube_expire", { p_before: new Date().toISOString() })).error).not.toBeNull();
  });

  it("doesn't reuse a search that failed", async () => {
    const d = deps(fakeVideo());
    const down = { ...d, sources: { youtube: { platform: "youtube" as const, search: async () => Promise.reject(new Error("down")) } } };
    const topic = `pottery ${Date.now()}`;
    const a = await createTrendRun(admin, maya.creatorId, topic);
    await findRunTrends(down, a.id);
    const b = await createTrendRun(admin, maya.creatorId, topic);
    await findRunTrends(d, b.id);
    expect(await trendRunView(db(maya), admin, b.id)).toMatchObject({ status: "found", trends: [{ id: trend.id }] });
  });

  it("says so when nothing is connected, and deletes a run with its files", async () => {
    const none = { ...deps(fakeVideo()), sources: {} };
    const { id } = await createTrendRun(admin, maya.creatorId, "tea");
    await findRunTrends(none, id);
    await expect(requestTrendScripts(admin, maya.creatorId, id)).rejects.toThrow(/nothing to write from/);
    expect(await trendRunView(db(maya), admin, id)).toMatchObject({ status: "failed", errorCode: "sources_not_connected", canWriteScripts: false, outputs: [] });

    await expect(deleteTrendRun(db(other), admin, other.creatorId, id)).rejects.toThrow(/couldn't find/);
    for (const r of await listTrendRuns(db(maya))) await deleteTrendRun(db(maya), admin, maya.creatorId, r.id);
    expect(await listTrendRuns(db(maya))).toEqual([]);
    expect(expectOk(await admin.from("storage_objects").select("id").eq("creator_id", maya.creatorId).like("path", "%/trends/%"))).toEqual([]);
  });
});
