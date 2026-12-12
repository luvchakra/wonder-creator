import { adminInsert, adminPatch, creatorIdOf, expect, newCreator, saveNote, test, uid } from "./fixtures";

// Phase 05 — CreativeMind orchestration (docs/creativemind-orchestration.md).
test.describe("CreativeMind orchestration", () => {
  test("A found connection says why it's here, and a dismissal is final", async ({ page, creator }) => {
    const tag = `waiting${uid().slice(0, 6)}`.toLowerCase();
    const me = await creatorIdOf(creator.id);
    const old = await saveNote(page, `An old note about the bench ${uid()}`);
    const fresh = await saveNote(page, `A new note about the same bench ${uid()}`);
    await adminPatch("moment_references", `entity_id=eq.${old}`, { occurred_at: new Date(Date.now() - 200 * 86_400_000).toISOString() });
    await adminInsert("creative_material_tags", [
      { material_id: old, creator_id: me, tag },
      { material_id: fresh, creator_id: me, tag },
    ]);

    // Home answers first; CreativeMind looks afterwards, so the connection shows on the next visit. Home is a menu
    // (owner, 12 Dec 2026), so the connection is read from Home's payload and announced in the line under the greeting.
    type Card = { text: string; connectionId?: string; why?: string[] };
    const found = async () => ((await (await page.request.get("/api/v1/home")).json()) as { worldConnecting?: Card }).worldConnecting ?? null;
    await page.goto("/");
    await expect.poll(async () => (await found())?.connectionId ?? null, { timeout: 45_000, intervals: [2_000, 4_000] }).toBeTruthy();
    const card = (await found())!;
    expect(card.text).toContain(`are both about “${tag}”`);
    expect(card.text).not.toContain("%");
    expect(card.why!.join(" ")).toContain(`Both are tagged “${tag}”`);
    await page.goto("/");
    await expect(page.getByText("A new connection was found").first()).toBeVisible();
    // A dismissal is final.
    expect((await page.request.patch(`/api/v1/moment-connections/${card.connectionId}`, { data: { status: "dismissed" } })).ok()).toBe(true);
    expect((await found())?.text ?? "").not.toContain(tag);
  });

  test("Conversation so far: points link to the replies they come from; a summary that fell behind says so", async ({ page, creator, openContext }) => {
    void creator;
    const tag = uid();
    const id = (await (await page.request.post("/api/v1/open-conversations", { data: { intent: "discuss", title: `How much text on a slide ${tag}?` } })).json()).conversation.id as string;
    const { page: b } = await openContext("B");
    await newCreator(b);
    const r1 = (await (await b.request.post(`/api/v1/open-conversations/${id}/replies`, { data: { body: "One line at most." } })).json()).reply.id as string;
    const r2 = (await (await b.request.post(`/api/v1/open-conversations/${id}/replies`, { data: { body: "Two lines if the image is quiet." } })).json()).reply.id as string;
    await adminInsert("open_conversation_summaries", {
      conversation_id: id,
      points: [
        { text: "Most prefer a single line per slide.", replyIds: [r1] },
        { text: "A few allow two when the image is quiet.", replyIds: [r2] },
      ],
      reply_count_at: 2,
    });
    await page.goto(`/pulse/conversations/${id}`);
    const so = page.getByRole("region", { name: "Conversation so far" });
    await expect(so).toContainText("Most prefer a single line per slide.");
    await expect(so).not.toContainText("Summary from earlier");
    await so.getByRole("link", { name: "See the reply" }).first().click();
    await expect(page).toHaveURL(new RegExp(`#reply-${r1}$`));

    // Four more replies later, the summary is marked as from earlier.
    for (let i = 0; i < 4; i++) await b.request.post(`/api/v1/open-conversations/${id}/replies`, { data: { body: `Another view ${i}` } });
    await page.reload();
    await expect(so).toContainText("Summary from earlier · 4 newer replies below");
  });
});
