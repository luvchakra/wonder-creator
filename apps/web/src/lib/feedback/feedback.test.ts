import type { Db } from "@wonder/db";
import { describe, expect, it, vi } from "vitest";
import { FEEDBACK_KIND, FEEDBACK_KINDS, FEEDBACK_MAX, FEEDBACK_STATUSES, FEEDBACK_STATUS_LABEL, cleanMessage, feedbackPage, visibleLength } from "./options";
import { feedbackInbox, feedbackSchema, feedbackStatusSchema, inboxQuery, saveFeedback, setFeedbackStatus } from "./service";

const clientId = "3f0c1f5e-7a55-4c1e-9c39-0d8a4f5b6c7d";
const good = { clientId, kind: "idea", message: "Let me pin a Creation to Home." };
const refuse = (over: Record<string, unknown>) => {
  const r = feedbackSchema.safeParse({ ...good, ...over });
  expect(r.success, JSON.stringify(over).slice(0, 80)).toBe(false);
  return r.error!.issues[0]!;
};

describe("what a piece of feedback must be", () => {
  it("takes every kind, with or without a page, and drops what it doesn't know", () => {
    for (const kind of FEEDBACK_KINDS) expect(feedbackSchema.parse({ ...good, kind }).kind).toBe(kind);
    expect(feedbackSchema.parse({ ...good, status: "done", creatorId: "someone-else", notified_at: "now" })).toEqual({ ...good, page: null });
  });

  it("refuses a missing, unknown, mis-cased, list or prototype-named kind, in words", () => {
    for (const kind of [undefined, null, "", "Idea", "ideas", " idea", 1, ["idea"], {}, "__proto__", "constructor", "toString"]) expect(refuse({ kind }).message).toBe("Choose what it’s about.");
  });

  it("refuses a message that isn't text", () => {
    for (const message of [undefined, null, 12345, true, ["long enough"], { text: "long enough" }]) expect(refuse({ message }).message).toBe("Write a few words first.");
  });

  it("refuses a message that only looks long enough", () => {
    const nothing = ["", "    ", "\n\n\n\n\n\n", "a b c", "\u00a0".repeat(20), "\u200b".repeat(20), "\u2060\ufeff\u200d".repeat(5), "\u0000".repeat(10), "\ud800".repeat(10), "ab\u200b\u200b\u200bcd"];
    for (const message of nothing) expect(refuse({ message }).message).toBe("Say a little more, so we can act on it.");
  });

  it("counts characters people see, in any script", () => {
    for (const message of ["Great", "बहुत अच्छा", "素晴らしい", "🎨🎨🎨🎨🎨"]) expect(feedbackSchema.parse({ ...good, message }).message).toBe(message);
    expect(visibleLength("🎨🎨")).toBe(2);
  });

  it("holds the limit exactly, measured after trimming", () => {
    expect(feedbackSchema.parse({ ...good, message: `  ${"x".repeat(FEEDBACK_MAX)}\n` }).message).toHaveLength(FEEDBACK_MAX);
    expect(refuse({ message: "x".repeat(FEEDBACK_MAX + 1) }).message).toMatch(/4,000/);
  });

  it("refuses an id that isn't a uuid", () => {
    for (const id of [undefined, null, "", "1", `${clientId}0`, `${clientId}' or 1=1`, [clientId]]) refuse({ clientId: id });
  });

  it("refuses a body that isn't an object", () => {
    for (const body of [null, undefined, "idea", 1, [], [good]]) expect(feedbackSchema.safeParse(body).success).toBe(false);
  });

  it("takes only known statuses from the inbox", () => {
    for (const status of FEEDBACK_STATUSES) expect(feedbackStatusSchema.parse({ status })).toEqual({ status });
    for (const status of [undefined, null, "", "Done", "deleted", "received; drop table app_feedback", ["done"]]) expect(feedbackStatusSchema.safeParse({ status }).success).toBe(false);
  });

  it("has words for every kind and status", () => {
    for (const k of FEEDBACK_KINDS) expect(FEEDBACK_KIND[k].label && FEEDBACK_KIND[k].prompt).toBeTruthy();
    for (const s of FEEDBACK_STATUSES) expect(FEEDBACK_STATUS_LABEL[s]).toBeTruthy();
  });
});

describe("cleanMessage", () => {
  it("removes what the database can't hold and keeps line breaks, tabs and emoji", () => {
    expect(cleanMessage(" a\u0000b\u0007c\r\nd\re\tf 👩‍🎨 ")).toBe("abc\nd\ne\tf 👩‍🎨");
    expect(cleanMessage("x\ud83cy\udfa8z")).toBe("xyz");
  });
  it("leaves markup as the words they typed", () => {
    expect(cleanMessage("<script>alert(1)</script> & {{x}}")).toBe("<script>alert(1)</script> & {{x}}");
  });
});

describe("the page they came from", () => {
  it("keeps a plain path and drops its query and fragment", () => {
    expect(feedbackPage("/")).toBe("/");
    expect(feedbackPage("/books")).toBe("/books");
    expect(feedbackPage("/explore?q=private+search#token=abc")).toBe("/explore");
    expect(feedbackPage(`/creations/${clientId}/studio`)).toBe(`/creations/${clientId}/studio`);
  });
  it("drops anything that isn't a page of this app", () => {
    const bad = [undefined, null, 1, {}, ["/books"], "", "books", "//evil.example", "/\\evil.example", "/a\\b", "https://evil.example/x", "javascript:alert(1)", "/a b", "/a\nb", "/a\u0000b", "/a\u202eb", "/a\ud800b", `/${"x".repeat(200)}`, "?q=1", "#x"];
    for (const p of bad) expect(feedbackPage(p), JSON.stringify(p)).toBeNull();
    expect(feedbackPage("/feedback")).toBeNull();
    expect(feedbackPage("/feedback?from=/books")).toBeNull();
  });
  it("never costs someone their words: a bad page is dropped, not refused", () => {
    for (const page of [42, "https://evil.example", { a: 1 }, null]) expect(feedbackSchema.parse({ ...good, page }).page).toBeNull();
  });
});

describe("the inbox's address", () => {
  const cursor = `2026-12-23T10:19:05.123456+00:00_${clientId}`;
  it("reads known filters and a real cursor", () => {
    expect(inboxQuery({ id: clientId, kind: "issue", status: "planned", before: cursor })).toEqual({ id: clientId, kind: "issue", status: "planned", before: cursor });
  });
  it("treats anything else as no filter", () => {
    expect(inboxQuery({ id: "1 or 1=1", kind: "bug", status: "DONE", before: "yesterday" })).toEqual({ id: null, kind: null, status: null, before: null });
    expect(inboxQuery({ kind: ["issue", "idea"], status: ["done"], before: [cursor], id: [clientId] })).toEqual({ id: null, kind: null, status: null, before: null });
    for (const before of ["", `${cursor},status.eq.done`, `x${cursor}`, `${cursor}\n`, cursor.replace("12-23", "13-45"), `2026-12-23_${clientId}`, `2026-12-23T10:19:05Z"),or(id.not.is.null_${clientId}`]) {
      expect(inboxQuery({ before }).before, before).toBeNull();
    }
  });
});

/** A stand-in database client: every step of a query returns itself, and awaiting it gives the next answer. */
function fakeDb(answers: Array<{ data: unknown; error: unknown }>) {
  const calls: Array<[string, unknown[]]> = [];
  const q: unknown = new Proxy(() => {}, {
    get(_t, name: string) {
      if (name === "then") return (ok: (v: unknown) => void) => ok(answers.shift());
      return (...args: unknown[]) => (calls.push([name, args]), q);
    },
  });
  return { db: q as Db, calls };
}
const row = { id: "f1", kind: "idea", message: "Hello there", page: null, status: "received", created_at: "2026-12-23T10:00:00+00:00" };

describe("saving", () => {
  const f = feedbackSchema.parse(good);
  it("inserts only what the creator may set", async () => {
    const { db, calls } = fakeDb([{ data: row, error: null }]);
    expect(await saveFeedback(db, "me", f)).toMatchObject({ created: true, item: { id: "f1" } });
    expect(calls.find(([n]) => n === "insert")![1][0]).toEqual({ creator_id: "me", client_id: clientId, kind: "idea", message: good.message, page: null });
  });
  it("a retry returns the first one, looked up under this creator only, and says it wasn't new", async () => {
    const { db, calls } = fakeDb([{ data: null, error: { code: "23505" } }, { data: row, error: null }]);
    expect(await saveFeedback(db, "me", f)).toMatchObject({ created: false, item: { id: "f1" } });
    expect(calls.filter(([n]) => n === "eq").map(([, a]) => a)).toEqual([["creator_id", "me"], ["client_id", clientId]]);
  });
  it("turns refusals into plain errors without the database's own words", async () => {
    for (const [code, want] of [["42501", "forbidden"], ["23514", "validation"], ["XX000", "internal"]] as const) {
      const e = await saveFeedback(fakeDb([{ data: null, error: { code, message: "relation app_feedback secret detail" } }]).db, "me", f).catch((x: unknown) => x as { code: string; message: string });
      expect(e).toMatchObject({ code: want });
      expect((e as { message: string }).message).not.toMatch(/app_feedback|secret/);
    }
  });
  it("doesn't claim success when the retry's lookup fails", async () => {
    await expect(saveFeedback(fakeDb([{ data: null, error: { code: "23505" } }, { data: null, error: { code: "PGRST116" } }]).db, "me", f)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("the inbox", () => {
  const rows = [1, 2, 3].map((n) => ({ ...row, id: `f${n}`, creators: { display_name: n === 1 ? "" : "Asha", handle: null } }));
  it("offers an older page only when there is one, and names nobody it doesn't know", async () => {
    const more = await feedbackInbox(fakeDb([{ data: rows, error: null }]).db, inboxQuery({}), 2);
    expect(more.items.map((i) => i.from.name)).toEqual(["A creator", "Asha"]);
    expect(more.next).toBe(`${row.created_at}_f2`);
    expect((await feedbackInbox(fakeDb([{ data: rows, error: null }]).db, inboxQuery({}), 3)).next).toBeNull();
    expect(await feedbackInbox(fakeDb([{ data: [], error: null }]).db, inboxQuery({}))).toEqual({ items: [], next: null });
  });
  it("fails loudly rather than looking empty", async () => {
    await expect(feedbackInbox(fakeDb([{ data: null, error: { code: "57014" } }]).db, inboxQuery({}))).rejects.toMatchObject({ code: "internal" });
  });
  it("setting a status on something that isn't there is 'not found'", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    await expect(setFeedbackStatus({ rpc } as unknown as Db, "admin", clientId, "done")).rejects.toMatchObject({ code: "not_found" });
    expect(rpc).toHaveBeenCalledWith("app_feedback_set_status", { p_creator: "admin", p_id: clientId, p_status: "done" });
  });
});
