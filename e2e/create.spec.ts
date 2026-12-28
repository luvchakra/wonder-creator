import { artifactCard, expect, pngBytes, poemFromNote, saveNote, test, uid } from "./fixtures";

test.describe("creating with CreativeMind", () => {
  test.beforeEach(({ creator }) => void creator);

  test("meTalk composer: text + attachment lands in meTalk with a draft", async ({ page }) => {
    // The Create sheet no longer opens meTalk (it offers Collaborate with others); meTalk's own page still does.
    await page.goto("/create");
    const sheet = page.getByRole("region", { name: "meTalk" });
    const composer = sheet.getByLabel("What are you thinking about?");
    await expect(sheet.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
    await composer.fill("Write a poem about the lighthouse at dawn.");

    const file = `lighthouse-${uid()}`;
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add files" }).click();
    await (await chooser).setFiles({ name: `${file}.png`, mimeType: "image/png", buffer: pngBytes() });
    const attachments = page.getByRole("list", { name: "Attachments" });
    await expect(attachments).toContainText(`${file}.png`);
    await expect(attachments.getByRole("button", { name: `Remove ${file}.png` })).toBeVisible();

    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page).toHaveURL(/\/create\?c=[0-9a-f-]{36}$/, { timeout: 45_000 });

    const talk = page.getByRole("region", { name: "meTalk" });
    await expect(talk.getByText("Write a poem about the lighthouse at dawn.").first()).toBeVisible();
    // The photo was stored as material and is attached to the creator's message.
    await expect(talk.getByRole("list", { name: "Attached material" }).getByRole("link", { name: file })).toBeVisible();
    const card = artifactCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText("Poem");
    await expect(card.getByRole("link", { name: /View/ })).toHaveAttribute("href", /\/creations\/[0-9a-f-]{36}$/);
    await expect(page.getByText("CreativeMind is in offline development mode")).toBeVisible();

    // The conversation is listed and the draft opens.
    await expect(page.getByRole("complementary", { name: "Conversations" }).getByRole("link", { name: /Write a poem about the lighthouse/ })).toHaveAttribute("aria-current", "page");
    await card.getByRole("link", { name: /View/ }).click();
    await expect(page.getByRole("article")).not.toBeEmpty();
    await expect(page.getByRole("tab", { name: "Materials (1)" })).toBeVisible();
  });

  test("Creative Discovery: directions → Create this direction", async ({ page }) => {
    await saveNote(page, `Monsoon on the terrace ${uid()}\nMother's radio, the smell of wet earth.`);
    await page.goto("/create/discover");
    await expect(page.getByRole("heading", { name: "Here are some directions you can explore" })).toBeVisible();
    const choose = page.getByRole("region", { name: "Choose material" });
    await expect(choose.getByRole("heading", { name: "Your material (1 selected)" })).toBeVisible();
    await expect(choose.getByRole("button", { pressed: true })).toHaveCount(1);

    await page.getByRole("button", { name: "Show me directions" }).click();
    const directions = page.getByRole("region", { name: "Directions" });
    await expect(directions.getByRole("heading", { level: 3 })).toHaveCount(3, { timeout: 30_000 });
    await expect(directions.getByRole("heading", { name: "A memory-driven short film" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Explore again" })).toBeVisible();

    await directions
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "A memory-driven short film" }) })
      .getByRole("button", { name: /Create this direction/ })
      .click();
    await expect(page).toHaveURL(/\/create\?c=[0-9a-f-]{36}$/, { timeout: 45_000 });
    const talk = page.getByRole("region", { name: "meTalk" });
    await expect(talk.getByText(/Create a memory-driven short film/).first()).toBeVisible();
    const card = artifactCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText("Short Film");
  });

  test("meTalk: tapping an example puts it in the composer, ready to send or finish in your own words", async ({ page }) => {
    await page.goto("/create");
    const talk = page.getByRole("region", { name: "meTalk" });
    const examples = talk.getByRole("list", { name: "Examples to start from" });
    const box = talk.getByLabel("What are you thinking about?");
    await examples.getByRole("button", { name: /I don't know what this should become/ }).click();
    await expect(box).toHaveValue("I don't know what this should become.");
    await expect(box).toBeFocused();
    await expect(examples.getByRole("button", { name: /I don't know what this should become/ })).toHaveAttribute("aria-pressed", "true");
    // Another one replaces it; nothing is sent until the creator sends.
    await examples.getByRole("button", { name: /Turn these notes into a poem/ }).click();
    await expect(box).toHaveValue("Turn these notes into a poem.");
    await expect(examples.getByRole("button", { name: /I don't know what this should become/ })).toHaveAttribute("aria-pressed", "false");
    await expect(talk.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  });

  test('meTalk: "Turn these notes into a poem." with a note produces a poem', async ({ page }) => {
    const { artifactId, noteTitle } = await poemFromNote(page);
    const card = artifactCard(page);
    await expect(card).toContainText("Poem");
    // Quality checks are shown with the draft.
    await expect(card.getByText("Structure")).toBeVisible();
    await expect(card.getByText("Drafted by the offline development model (placeholder).")).toBeVisible();

    await card.getByRole("link", { name: /View/ }).click();
    await expect(page).toHaveURL(new RegExp(`/creations/${artifactId}$`));
    await expect(page.getByText(/v1 · In Progress/)).toBeVisible();
    await expect(page.getByRole("article")).not.toBeEmpty();
    await page.getByRole("tab", { name: "Materials (1)" }).click();
    await expect(page.getByRole("tabpanel").getByRole("link", { name: noteTitle })).toBeVisible();
  });

  test("search finds a created piece and a note", async ({ page }) => {
    const word = `zephyr${uid()}`;
    await saveNote(page, `${word} in the rigging`);
    // A blank piece with the same word in its title. (The Space's own New dialog is gone; Create lives in the Palette.)
    const made = (await (await page.request.post("/api/v1/artifacts", { data: { artifactType: "poem", title: `Song of ${word}` } })).json()).artifact as { id: string };
    await page.goto(`/creations/${made.id}/write`);
    const artifactUrl = new URL(`/creations/${made.id}`, page.url()).toString();

    await page.getByRole("button", { name: "Search your creativity" }).click();
    const search = page.getByRole("search", { name: "Search" });
    await search.getByRole("textbox", { name: "Search" }).fill(word);
    await expect(search.getByRole("link", { name: `Song of ${word}` })).toBeVisible();
    await expect(search.getByRole("link", { name: `${word} in the rigging` })).toBeVisible();
    await search.getByRole("link", { name: `Song of ${word}` }).click();
    await expect(search).toBeHidden();
    await expect(page).toHaveURL(artifactUrl);
    await expect(page.getByRole("heading", { level: 1, name: `Song of ${word}` })).toBeVisible();

    await page.getByRole("button", { name: "Search your creativity" }).click();
    await page.getByRole("search", { name: "Search" }).getByRole("textbox", { name: "Search" }).fill(`nothing${uid()}`);
    await expect(page.getByRole("search", { name: "Search" }).getByText(/Nothing found for/)).toBeVisible();
  });

  for (const size of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    test(`meTalk at ${size.width}px: a sent message shows at once, the composer empties and covers nothing, answers are formatted`, async ({ page }) => {
      await page.setViewportSize(size);
      const answer = `**Line underneath**\n\n> *The tide keeps our names*\n> and gives them back.\n\n1. Square, with the line below\n2. Tall, with room above\n\n${"A longer thought about the picture. ".repeat(60)}\n\nWhich one?`;
      const row = (id: string, role: string, content: string) => ({ id, role, kind: "text", content, payload: {}, created_at: new Date().toISOString() });
      let release = () => {};
      let turn = 0;
      await page.route("**/api/v1/conversations/turn", async (route) => {
        const said = (route.request().postDataJSON() as { message: string }).message;
        const n = ++turn;
        await new Promise<void>((r) => (release = r));
        if (n === 3) return route.fulfill({ contentType: "application/x-ndjson", body: `${JSON.stringify({ type: "error", message: "CreativeMind is busy." })}\n` });
        const done = { type: "done", conversationId: "00000000-0000-4000-8000-000000000001", messages: [row(`c${n}`, "creator", said), row(`b${n}`, "brain", answer)] };
        return route.fulfill({ contentType: "application/x-ndjson", body: `${JSON.stringify(done)}\n` });
      });
      await page.goto("/create");
      const talk = page.getByRole("region", { name: "meTalk" });
      const box = talk.getByLabel("What are you thinking about?");
      const send = talk.getByRole("button", { name: "Send", exact: true });
      const working = talk.getByRole("status").filter({ hasText: "CreativeMind is working" });

      await box.fill("Make a picture of the jetty");
      await send.click();
      await expect(talk.getByText("Make a picture of the jetty")).toBeVisible();
      await expect(working).toBeVisible();
      await expect(box).toHaveValue("");
      // The next message can be written meanwhile, and stays when the conversation gets its own address.
      await box.fill("go with 2, 1:1, text under it");
      release();
      await expect(talk.getByText("Which one?")).toBeVisible();
      await expect(page).toHaveURL(/create\?c=/);
      await expect(box).toHaveValue("go with 2, 1:1, text under it");
      await expect(talk.locator("strong", { hasText: "Line underneath" })).toBeVisible();
      await expect(talk.locator("blockquote em")).toHaveText("The tide keeps our names");
      await expect(talk.getByText("**")).toHaveCount(0);

      await send.click();
      await expect(box).toHaveValue("");
      // Message, then the working bubble, then the composer, and nothing overlaps.
      await expect
        .poll(async () => {
          const [m, w, c] = await Promise.all([talk.getByText("go with 2, 1:1, text under it").boundingBox(), working.boundingBox(), box.boundingBox()]);
          return !!m && !!w && !!c && m.y > 0 && m.y + m.height <= w.y && w.y + w.height <= c.y && c.y + c.height < size.height;
        })
        .toBe(true);
      release();
      await expect(talk.getByText("Which one?")).toHaveCount(2);

      // A send that fails gives the words back, in front of anything typed since.
      await box.fill("Third message");
      await send.click();
      await expect(talk.getByText("Third message")).toBeVisible();
      await box.fill("and more");
      release();
      await expect(talk.getByText("CreativeMind is busy.")).toBeVisible();
      await expect(box).toHaveValue("Third message\n\nand more");
    });
  }
});
