import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanupTestCreators, createTestCreator, expectDenied, expectNoRowsAffected, expectOk, fakeSha, type TestCreator } from "./helpers";

/**
 * Books (docs/books.md): a private shelf. Nobody but the creator sees, adds to or changes it; the file must be their
 * own checked object; and the Kindle delivery state is the server's alone — a creator can't mark a book as sent.
 */
const admin = adminClient();
const BUCKET = "creator-media";
let ana: TestCreator; // shelf owner, public profile
let ben: TestCreator; // someone else

const object = async (c: TestCreator, status: "clean" | "pending" = "clean", mime = "application/epub+zip") =>
  expectOk(
    await admin
      .from("storage_objects")
      .insert({ creator_id: c.creatorId, bucket: BUCKET, path: `${c.creatorId}/incoming/${randomUUID()}`, mime_type: mime, size_bytes: 1000, sha256: fakeSha(), security_status: status })
      .select("id")
      .single(),
  ).id as string;
const book = async (c: TestCreator, title = "Tide & Salt") =>
  expectOk(await c.client.from("creator_books").insert({ creator_id: c.creatorId, object_id: await object(c), title, format: "epub", size_bytes: 1000 }).select("id").single()).id as string;

beforeAll(async () => {
  [ana, ben] = await Promise.all(["bkAna", "bkBen"].map((l) => createTestCreator(l)));
  await admin.from("creators").update({ visibility: "public" }).in("id", [ana.creatorId, ben.creatorId]);
});
afterAll(cleanupTestCreators);

describe("Books", () => {
  it("a shelf is private: only its owner sees a book, even on a public profile", async () => {
    const id = await book(ana);
    expect(expectOk(await ana.client.from("creator_books").select("id, kindle_status, reading_progress").eq("id", id))).toEqual([{ id, kindle_status: "none", reading_progress: 0 }]);
    expect(expectOk(await ben.client.from("creator_books").select("id").eq("creator_id", ana.creatorId))).toEqual([]);
  });

  it("only your own checked file becomes a book, with a clean image of yours as its cover", async () => {
    const row = async (c: TestCreator, extra: Record<string, unknown>) => ({ creator_id: c.creatorId, object_id: await object(c), title: "x", format: "pdf", size_bytes: 10, ...extra });
    // Someone else's file, an unchecked file, someone else's shelf.
    expectDenied(await ben.client.from("creator_books").insert(await row(ben, { object_id: await object(ana) })), "42501");
    expectDenied(await ben.client.from("creator_books").insert(await row(ben, { object_id: await object(ben, "pending") })), "42501");
    expectDenied(await ben.client.from("creator_books").insert(await row(ben, { creator_id: ana.creatorId })), "42501");
    // A cover that isn't an image, or isn't theirs.
    expectDenied(await ben.client.from("creator_books").insert(await row(ben, { cover_object_id: await object(ben, "clean", "application/pdf") })), "42501");
    expectDenied(await ben.client.from("creator_books").insert(await row(ben, { cover_object_id: await object(ana, "clean", "image/webp") })), "42501");
    expectOk(await ben.client.from("creator_books").insert(await row(ben, { cover_object_id: await object(ben, "clean", "image/webp") })).select("id"));
    // Only formats a Kindle address takes.
    expectDenied(await ben.client.from("creator_books").insert(await row(ben, { format: "mobi" })));
  });

  it("the creator renames a book and keeps their place; nobody else can touch or remove it", async () => {
    const id = await book(ana, "Working title");
    expectOk(await ana.client.from("creator_books").update({ title: "The Harbour", author: "Asha Rao", reading_position: "epubcfi(/6/4!/4/2)", reading_progress: 0.42, last_read_at: new Date().toISOString() }).eq("id", id).select("id"));
    expect(expectOk(await ana.client.from("creator_books").select("title, reading_progress").eq("id", id).single())).toMatchObject({ title: "The Harbour", reading_progress: 0.42 });
    expectDenied(await ana.client.from("creator_books").update({ reading_progress: 1.5 }).eq("id", id));
    expectDenied(await ana.client.from("creator_books").update({ title: "" }).eq("id", id));
    expectNoRowsAffected(await ben.client.from("creator_books").update({ title: "Not mine" }).eq("id", id).select("id"));
    expectNoRowsAffected(await ben.client.from("creator_books").delete().eq("id", id).select("id"));
    expectOk(await ana.client.from("creator_books").delete().eq("id", id).select("id"));
  });

  it("Kindle delivery is the server's to record: a creator can't mark a book sent, on insert or after", async () => {
    const id = await book(ana);
    expectDenied(await ana.client.from("creator_books").update({ kindle_status: "sent" }).eq("id", id), "42501");
    expectDenied(await ana.client.from("creator_books").update({ kindle_sent_to: "someone@kindle.com", kindle_sent_at: new Date().toISOString() }).eq("id", id), "42501");
    expectDenied(await ana.client.from("creator_books").update({ object_id: await object(ana) }).eq("id", id), "42501");
    expectDenied(await ana.client.from("creator_books").insert({ creator_id: ana.creatorId, object_id: await object(ana), title: "x", format: "epub", size_bytes: 10, kindle_status: "sent" }), "42501");
    // The server does, and the creator reads it.
    expectOk(await admin.from("creator_books").update({ kindle_status: "failed", kindle_error: "too_large" }).eq("id", id).select("id"));
    expect(expectOk(await ana.client.from("creator_books").select("kindle_status, kindle_error").eq("id", id).single())).toEqual({ kindle_status: "failed", kindle_error: "too_large" });
    expectDenied(await admin.from("creator_books").update({ kindle_error: "smtp said: 550 mailbox asha@kindle.com unknown" }).eq("id", id));
  });

  it("a shelf holds up to 500 books", async () => {
    const { count } = await admin.from("creator_books").select("id", { count: "exact", head: true }).eq("creator_id", ben.creatorId);
    const shared = await object(ben);
    expectOk(await admin.from("creator_books").insert(Array.from({ length: 500 - (count ?? 0) }, (_, i) => ({ creator_id: ben.creatorId, object_id: shared, title: `Book ${i}`, format: "txt", size_bytes: 10 }))).select("id"));
    expectDenied(await ben.client.from("creator_books").insert({ creator_id: ben.creatorId, object_id: await object(ben), title: "One too many", format: "txt", size_bytes: 10 }), "54000");
  });
});

describe("Kindle settings", () => {
  it("a creator sets their own Kindle address; nobody else reads or changes it", async () => {
    expectOk(await ana.client.from("creator_kindle_settings").insert({ creator_id: ana.creatorId, kindle_email: "ana_reads@kindle.com" }).select("creator_id"));
    expect(expectOk(await ana.client.from("creator_kindle_settings").select("kindle_email, auto_send").eq("creator_id", ana.creatorId).single())).toEqual({ kindle_email: "ana_reads@kindle.com", auto_send: true });
    expect(expectOk(await ben.client.from("creator_kindle_settings").select("kindle_email").eq("creator_id", ana.creatorId))).toEqual([]);
    expectNoRowsAffected(await ben.client.from("creator_kindle_settings").update({ kindle_email: "ben@kindle.com" }).eq("creator_id", ana.creatorId).select("creator_id"));
    expectNoRowsAffected(await ben.client.from("creator_kindle_settings").delete().eq("creator_id", ana.creatorId).select("creator_id"));
    expectDenied(await ben.client.from("creator_kindle_settings").insert({ creator_id: ana.creatorId, kindle_email: "ben@kindle.com" }));
  });

  it("only a Send to Kindle address is stored", async () => {
    for (const bad of ["ana@gmail.com", "Ana@Kindle.com", "ana@kindle.com.evil.example", "ana@kindle.com\nbcc:x@y.z"]) expectDenied(await ana.client.from("creator_kindle_settings").update({ kindle_email: bad }).eq("creator_id", ana.creatorId));
    expectOk(await ana.client.from("creator_kindle_settings").update({ kindle_email: "ana@free.kindle.com", auto_send: false }).eq("creator_id", ana.creatorId).select("creator_id"));
    expectOk(await ana.client.from("creator_kindle_settings").delete().eq("creator_id", ana.creatorId).select("creator_id"));
  });
});
