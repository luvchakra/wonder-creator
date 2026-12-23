import { DomainError, isDomainError, log } from "@wonder/core";
import type { Db, JsonValue } from "@wonder/db";
import type { CreativeModelProvider } from "../providers/types";
import { nameKey, planDraft, writeVideoBook, type ExistingCard } from "./write";

/**
 * Filling a book from its story (docs/video-books.md). The writing state is the server's: claimed once, worked on after
 * the response, always scoped by a server-resolved creator id. A claim left behind by a crash can be taken after ten
 * minutes, and reads as failed until then.
 */
export const WRITE_STALE_MS = 10 * 60_000;

/** Claim the writing of a book. False when it is already under way. */
export async function claimBookWrite(service: Db, creatorId: string, bookId: string, now = Date.now()): Promise<boolean> {
  const stale = new Date(now - WRITE_STALE_MS).toISOString();
  const { data, error } = await service
    .from("video_books")
    .update({ write_status: "writing", write_error: null, write_started_at: new Date(now).toISOString() })
    .eq("id", bookId)
    .eq("creator_id", creatorId)
    .or(`write_status.neq.writing,write_started_at.lt."${stale}"`)
    .select("id");
  if (error) throw new DomainError("internal", "That couldn't be started. Please try again.", { cause: error });
  return !!data?.length;
}

/** Write a claimed book. Records how it went; never throws. */
export async function runBookWrite(deps: { service: Db; model: CreativeModelProvider }, creatorId: string, bookId: string): Promise<void> {
  const { service } = deps;
  const finish = (write_status: "done" | "failed", write_error: string | null = null) => service.from("video_books").update({ write_status, write_error }).eq("id", bookId).eq("creator_id", creatorId);
  try {
    const [{ data: book }, { data: rows }] = await Promise.all([
      service.from("video_books").select("kind, title, story, look, look_notes, language, duration_s, aspect").eq("id", bookId).eq("creator_id", creatorId).maybeSingle(),
      readCards(service, creatorId, bookId),
    ]);
    if (!book) return;
    const draft = await writeVideoBook(
      deps.model,
      { kind: book.kind, title: book.title, story: book.story, look: book.look, lookNotes: book.look_notes, language: book.language, durationS: book.duration_s, aspect: book.aspect },
      (rows ?? []) as ExistingCard[],
    );
    // The creator may have added or edited cards meanwhile: decide against what is there now.
    const { data: fresh, error: readError } = await readCards(service, creatorId, bookId);
    if (readError) throw readError;
    const cards = (fresh ?? []) as ExistingCard[];
    const plan = planDraft(cards, draft);

    const row = (c: (typeof plan.insert)[number], uses: string[]) => ({
      book_id: bookId,
      creator_id: creatorId,
      section: c.section,
      position: c.position,
      name: c.name,
      meta: c.meta,
      about: c.about,
      description: c.description,
      needs: c.needs,
      lines: c.lines.filter(Boolean),
      options: c.options.filter((o) => o.name) as unknown as JsonValue,
      seconds: c.seconds,
      sketch: c.sketch,
      uses,
    });
    const ids = new Map(cards.filter((c) => c.section === "character" || c.section === "location" || c.section === "prop").map((c) => [nameKey(c.name), c.id]));
    const others = plan.insert.filter((c) => c.section !== "shot");
    if (others.length) {
      const { data, error } = await service.from("video_book_items").insert(others.map((c) => row(c, []))).select("id, section, name");
      if (error) throw error;
      for (const d of data ?? []) if (d.section === "character" || d.section === "location" || d.section === "prop") ids.set(nameKey(d.name), d.id);
    }
    const shots = plan.insert.filter((c) => c.section === "shot");
    // Shots go in last, so each can point at the cards it uses.
    const shotRows = shots.map((c) => row(c, [...new Set(c.usesNames.map((n) => ids.get(nameKey(n))).filter((x): x is string => !!x))]));
    const results = await Promise.all([
      shotRows.length ? service.from("video_book_items").insert(shotRows) : null,
      ...plan.fill.map((f) => {
        // Only where the field is still blank, so a word typed this very moment wins.
        let q = service.from("video_book_items").update(f.patch).eq("id", f.id).eq("creator_id", creatorId);
        for (const k of Object.keys(f.patch) as Array<keyof typeof f.patch>) q = q.eq(k, "");
        return q;
      }),
    ]);
    const bad = results.find((r) => r?.error);
    if (bad?.error) throw bad.error;
    await finish("done");
  } catch (e) {
    const code = isDomainError(e) ? e.code : "internal";
    log("warn", "video_books.write_failed", { bookId, code });
    await finish("failed", code === "provider_unavailable" ? "ai_not_connected" : "write_failed");
  }
}

function readCards(service: Db, creatorId: string, bookId: string) {
  return service.from("video_book_items").select("id, section, name, meta, about, description, needs").eq("book_id", bookId).eq("creator_id", creatorId).order("position").limit(250);
}
