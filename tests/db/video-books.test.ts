import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { claimBookWrite, runBookWrite, type CreativeModelProvider } from "@wonder/creator-brain";
import { DomainError } from "@wonder/core";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, cleanupTestCreators, createTestCreator, fakeSha, expectNoRowsAffected, expectOk, type TestCreator } from "./helpers";

const admin = adminClient() as unknown as AppDb;
let maya: TestCreator;
let other: TestCreator;
const db = (x: TestCreator) => x.client as unknown as AppDb;

async function newBook(who: TestCreator, title = "The Lamp") {
  return expectOk(await db(who).from("video_books").insert({ creator_id: who.creatorId, kind: "teaser", title, story: "Lena finds the lamp lit.", duration_s: 60, aspect: "16:9", look: "film" }).select("id, write_status").single()) as { id: string; write_status: string };
}
const newCard = (who: TestCreator, bookId: string, name = "Lena") => db(who).from("video_book_items").insert({ creator_id: who.creatorId, book_id: bookId, section: "character", position: 0, name }).select("id").single();

const object = async (who: TestCreator) =>
  (expectOk(await admin.from("storage_objects").insert({ creator_id: who.creatorId, bucket: "creator-media", path: `${who.creatorId}/video-books/${randomUUID()}.jpg`, mime_type: "image/jpeg", size_bytes: 10, security_status: "clean", sha256: fakeSha() }).select("id").single()) as { id: string }).id;

const visual = (name: string) => ({ name, about: "About", description: "Looks", needs: "Photos", meta: "Meta" });
const writer = {
  structured: async () => ({
    value: {
      characters: [visual("Lena"), visual("Otto")],
      locations: [visual("Lamp room")],
      props: [],
      shots: [{ name: "Stair", about: "She climbs", description: "Foot of the stair", meta: "Wide", seconds: 4, uses: ["lena", "Lamp room", "Nobody"] }],
      voices: [{ name: "Lena", about: "", description: "Low", lines: ["Who lit it?"], options: [{ name: "Whispered", hint: "Close" }] }],
      sounds: [{ name: "Foghorn", about: "", description: "Low", meta: "0:12", options: [], sketch: "horn" }],
    },
  }),
} as unknown as CreativeModelProvider;

beforeAll(async () => {
  [maya, other] = await Promise.all(["vbMaya", "vbOther"].map((l) => createTestCreator(l)));
});
afterAll(cleanupTestCreators);

describe("Teasers & videos", () => {
  it("is private to its creator", async () => {
    const book = await newBook(maya);
    const card = expectOk(await newCard(maya, book.id)) as { id: string };
    expectOk(await admin.from("video_book_media").insert({ creator_id: maya.creatorId, book_id: book.id, item_id: card.id, kind: "image", status: "ready", origin: "upload", object_id: await object(maya) }).select("id").single());
    for (const table of ["video_books", "video_book_items", "video_book_media"] as const) {
      expect((await db(maya).from(table).select("id")).data!.length, table).toBeGreaterThan(0);
      expect((await db(other).from(table).select("id")).data, table).toEqual([]);
    }
    await expectNoRowsAffected(await db(other).from("video_books").update({ title: "Mine now" }).eq("id", book.id).select("id"));
    await expectNoRowsAffected(await db(other).from("video_book_items").update({ name: "Mine now" }).eq("id", card.id).select("id"));
    // Nor can a card be slipped into someone else's book, under either name.
    expect((await newCard(other, book.id)).error).not.toBeNull();
    expect((await db(other).from("video_book_items").insert({ creator_id: maya.creatorId, book_id: book.id, section: "prop", position: 0, name: "x" }).select("id")).error).not.toBeNull();
  });

  it("keeps the writing state, ownership, media and deletes to the server", async () => {
    const book = await newBook(maya);
    const card = expectOk(await newCard(maya, book.id)) as { id: string };
    const me = db(maya);
    expect((await me.from("video_books").update({ write_status: "done" }).eq("id", book.id)).error).not.toBeNull();
    expect((await me.from("video_books").update({ creator_id: other.creatorId }).eq("id", book.id)).error).not.toBeNull();
    expect((await me.from("video_book_items").update({ book_id: book.id }).eq("id", card.id)).error).not.toBeNull();
    expect((await me.from("video_book_media").insert({ creator_id: maya.creatorId, book_id: book.id, kind: "video", status: "ready", origin: "upload" })).error).not.toBeNull();
    expect((await me.from("video_books").delete().eq("id", book.id)).error).not.toBeNull();
    expect((await me.from("video_book_items").delete().eq("id", card.id)).error).not.toBeNull();
  });

  it("writes the cards once, joins shots to what is in them, and leaves the creator's words alone", async () => {
    const book = await newBook(maya);
    const mine = expectOk(await db(maya).from("video_book_items").insert({ creator_id: maya.creatorId, book_id: book.id, section: "character", position: 0, name: "Lena", meta: "My words" }).select("id").single()) as { id: string };
    expect(await claimBookWrite(admin, other.creatorId, book.id)).toBe(false);
    expect(await claimBookWrite(admin, maya.creatorId, book.id)).toBe(true);
    expect(await claimBookWrite(admin, maya.creatorId, book.id)).toBe(false); // already under way
    await runBookWrite({ service: admin, model: writer }, maya.creatorId, book.id);

    const { data: items } = await db(maya).from("video_book_items").select("id, section, name, meta, description, uses, sketch, lines").eq("book_id", book.id).order("position");
    const of = (s: string) => items!.filter((i) => i.section === s);
    expect(of("character").map((c) => [c.name, c.meta, c.description])).toEqual([["Lena", "My words", "Looks"], ["Otto", "Meta", "Looks"]]);
    expect([...of("shot")[0]!.uses].sort()).toEqual([mine.id, of("location")[0]!.id].sort());
    expect(of("voice")[0]!.lines).toEqual(["Who lit it?"]);
    expect(of("sound")[0]!.sketch).toBe("horn");
    expect((await db(maya).from("video_books").select("write_status").eq("id", book.id).single()).data!.write_status).toBe("done");
  });

  it("says so when CreativeMind isn't connected, and a stuck writing can be taken again", async () => {
    const book = await newBook(maya);
    expect(await claimBookWrite(admin, maya.creatorId, book.id, Date.now() - 11 * 60_000)).toBe(true);
    expect(await claimBookWrite(admin, maya.creatorId, book.id)).toBe(true);
    await runBookWrite({ service: admin, model: { structured: async () => { throw new DomainError("provider_unavailable", "not connected"); } } as unknown as CreativeModelProvider }, maya.creatorId, book.id);
    expect((await db(maya).from("video_books").select("write_status, write_error").eq("id", book.id).single()).data).toEqual({ write_status: "failed", write_error: "ai_not_connected" });
  });

  it("allows one picture in the making per card, and at most 12 files", async () => {
    const book = await newBook(maya);
    const card = expectOk(await newCard(maya, book.id)) as { id: string };
    const object_id = await object(maya);
    const file = (status: string) => ({ object_id, creator_id: maya.creatorId, book_id: book.id, item_id: card.id, kind: "image", status, origin: "upload" });
    expect((await admin.from("video_book_media").insert(file("making"))).error).toBeNull();
    expect((await admin.from("video_book_media").insert(file("making"))).error?.code).toBe("23505");
    expect((await admin.from("video_book_media").insert(Array.from({ length: 11 }, () => file("ready")))).error).toBeNull();
    expect((await admin.from("video_book_media").insert(file("ready"))).error?.code).toBe("54000");
  });
});
