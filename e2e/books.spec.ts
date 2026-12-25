import sharp from "sharp";
import { makeDocx, makeEpub, makePdf } from "../tests/fixtures/books";
import { expect, newCreator, test, type Page } from "./fixtures";

// Books (docs/books.md): a private shelf of covers, a full-screen reader, and a Kindle address set once in Settings.

const cover = () => sharp({ create: { width: 400, height: 600, channels: 3, background: "#7c5cf0" } }).png().toBuffer();
const add = (p: Page, files: Array<{ name: string; buffer: Buffer; mimeType?: string }>) => p.getByLabel("Add books").setInputFiles(files.map((f) => ({ mimeType: "application/octet-stream", ...f })));

test.describe("Books", () => {
  test("add books, see them as covers, read one full screen and come back to the same place", async ({ page, creator: _creator, consoleGuard }) => {
    consoleGuard.allow(/415 \(Unsupported Media Type\)/); // the file that isn't a book
    consoleGuard.allow(/Permissions policy violation: unload/); // the EPUB engine asks for an event the app's policy withholds
    await page.goto("/books");
    await expect(page.getByRole("heading", { level: 1, name: "Your shelf" })).toBeVisible();
    await expect(page.getByText("Nothing on your shelf yet")).toBeVisible();

    const epub = Buffer.from(makeEpub({ title: "The Harbour at First Light", author: "Asha Rao", cover: new Uint8Array(await cover()), chapters: 4, paragraphs: 80 }));
    await add(page, [
      { name: "harbour.epub", buffer: epub },
      { name: "field-guide.pdf", buffer: Buffer.from(makePdf(5)) },
      { name: "seawall.docx", buffer: Buffer.from(makeDocx()) },
      { name: "not-a-book.epub", buffer: await cover() },
    ]);
    // The title and author come out of each file; what isn't a book is refused in words.
    const shelf = page.getByRole("list").filter({ has: page.getByRole("link", { name: /^Read / }) });
    await expect(shelf.getByRole("link", { name: "Read The Harbour at First Light, by Asha Rao" })).toBeVisible({ timeout: 30_000 });
    await expect(shelf.getByRole("link", { name: "Read A Field Guide to Light, by Ben Okafor" })).toBeVisible({ timeout: 30_000 });
    await expect(shelf.getByRole("link", { name: "Read Notes from the Seawall, by Cara Lim" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("alert").filter({ hasText: "The shelf takes EPUB, PDF, Word" })).toBeVisible();
    await expect(shelf.getByRole("listitem")).toHaveCount(3);
    // The EPUB shows its own cover; the PDF shows its first page.
    await expect(shelf.getByRole("listitem").filter({ hasText: "The Harbour" }).locator("img[src*='/api/v1/media/']")).toBeVisible();
    await expect(shelf.getByRole("listitem").filter({ hasText: "A Field Guide" }).locator("img[src*='/api/v1/media/']")).toBeVisible();

    // The reader: full screen, pages turn, the contents list jumps, the paper changes.
    await shelf.getByRole("link", { name: /Read The Harbour/ }).click();
    await expect(page).toHaveURL(/\/books\/[0-9a-f-]{36}$/);
    const frame = page.frameLocator("iframe").first();
    await expect(frame.getByRole("heading", { name: "Chapter 1" })).toBeVisible({ timeout: 30_000 });
    // The book's own stylesheet applies; its scripts never run.
    await expect(frame.getByRole("heading", { name: "Chapter 1" })).toHaveCSS("letter-spacing", /^[1-9]/);
    expect(await page.title()).not.toContain("scripts must never run");
    await page.getByRole("button", { name: "Contents" }).click();
    await page.getByRole("navigation", { name: "Contents" }).getByRole("button", { name: "Chapter 3" }).click();
    await expect(page.frameLocator("iframe").first().getByRole("heading", { name: "Chapter 3" })).toBeVisible();
    await page.getByRole("button", { name: "Next page" }).click();
    await page.keyboard.press("Escape"); // bring the controls back
    await expect(page.getByRole("button", { name: /full screen/i })).toBeVisible();
    await page.getByRole("button", { name: "Page and text" }).click();
    await page.getByRole("radio", { name: "Night" }).click();
    await expect(page.locator("[data-reader-theme='night']")).toBeVisible();
    await page.getByRole("radio", { name: "Large", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Large", exact: true })).toHaveAttribute("aria-checked", "true");
    const saved = page.waitForResponse((r) => r.url().includes("/api/v1/books/") && r.request().method() === "PATCH");
    await page.keyboard.press("ArrowRight");
    await saved;

    // Back on the shelf it is the book to continue; opening it returns to chapter 3 on the same paper.
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: /Back to/ }).click();
    await expect(page).toHaveURL(/\/books$/);
    const again = page.getByRole("link", { name: /Continue reading/ });
    await expect(again).toContainText("The Harbour at First Light");
    await again.click();
    await expect(page.frameLocator("iframe").first().getByText(/^3\.\d+ The harbour woke/).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-reader-theme='night']")).toBeVisible();
    await page.goto("/books");

    // A PDF without real text (like a scan) reads page by page; a Word document is set as pages of plain text.
    await page.getByRole("link", { name: /Read A Field Guide/ }).click();
    await expect(page.getByRole("img", { name: "Page 1 of 5" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.getByRole("img", { name: "Page 2 of 5" })).toBeVisible();
    await page.goto("/books");
    await page.getByRole("link", { name: /Read Notes from the Seawall/ }).click();
    await expect(page.getByRole("heading", { name: "Notes from the Seawall", level: 2 })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/^Page 1 of \d+$/).first()).toBeVisible();

    // Rename and remove from the cover's menu.
    await page.goto("/books");
    await page.getByRole("button", { name: "More for Notes from the Seawall" }).click();
    await page.getByRole("menuitem", { name: "Title and author" }).click();
    await page.getByRole("textbox", { name: "Title" }).fill("Seawall Notes");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("link", { name: "Read Seawall Notes, by Cara Lim" })).toBeVisible();
    await page.getByRole("button", { name: "More for Seawall Notes" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("link", { name: /Seawall Notes/ })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("list").filter({ has: page.getByRole("link", { name: /^Read / }) }).getByRole("listitem")).toHaveCount(2);
  });

  test("a shelf is private, Send to Kindle needs no setup, and emailing is set once in Settings", async ({ page, creator: _creator, openContext, consoleGuard }) => {
    consoleGuard.allow(/40[34] \(|503 \(/); // the other person's refused requests; sending with no mailbox
    await page.goto("/books");
    await add(page, [{ name: "harbour.epub", buffer: Buffer.from(makeEpub()) }]);
    const link = page.getByRole("link", { name: /Read The Harbour at First Light/ });
    await expect(link).toBeVisible({ timeout: 30_000 });
    const href = await link.getAttribute("href");

    // Someone else can't open the book or its API.
    const other = await openContext("other");
    await newCreator(other.page);
    await other.page.goto(href!);
    await expect(other.page.getByRole("heading", { name: "We couldn't find that" })).toBeVisible();
    expect((await other.page.request.patch(`/api/v1${href}`, { data: { title: "Mine now" } })).status()).toBe(404);
    expect((await other.page.request.post(`/api/v1${href}/kindle`)).status()).toBeGreaterThanOrEqual(400);
    expect((await other.page.request.get(`/api/v1${href}/file`)).status()).toBe(404);

    // Send to Kindle works for everyone with nothing to set up: on a computer, download and Amazon's own page.
    await page.getByRole("button", { name: /More for The Harbour/ }).click();
    await page.getByRole("menuitem", { name: "Send to Kindle" }).click();
    const sheet = page.getByRole("dialog", { name: "Send to Kindle" });
    await expect(sheet.getByRole("button", { name: "Download and open Amazon" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: /Or email it/ })).toHaveCount(0);
    expect((await page.request.get(`/api/v1${href}/file`)).ok()).toBe(true);
    await page.keyboard.press("Escape");
    // No setup invitation on the shelf: emailing is an option that lives in Settings.
    await expect(page.getByRole("link", { name: /Kindle settings/ })).toHaveCount(0);

    // The Kindle address for emailing lives in Settings; only a real one is taken.
    await page.goto("/settings?section=kindle");
    await page.getByLabel("Your Kindle address").fill("reader@gmail.com");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "doesn't look like a Kindle address" })).toBeVisible();
    await page.getByLabel("Your Kindle address").fill("Reader_1@Kindle.com");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved. New books will go to this Kindle.")).toBeVisible();
    // No mailbox is connected in tests: the page says so instead of pretending.
    await expect(page.getByText("Sending to Kindle isn’t connected.")).toBeVisible();

    await page.goto("/books");
    await expect(page.getByRole("link", { name: /Kindle settings/ })).toContainText("reader_1@kindle.com");
    // With an address but no mailbox, the sheet still offers Amazon's own way and doesn't offer email.
    await page.getByRole("button", { name: /More for The Harbour/ }).click();
    await page.getByRole("menuitem", { name: "Send to Kindle" }).click();
    await expect(page.getByRole("dialog", { name: "Send to Kindle" }).getByRole("button", { name: "Download and open Amazon" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Or email it/ })).toHaveCount(0);
  });
});

test.describe("Books on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Send to Kindle opens the share menu with the book attached", async ({ page, creator: _creator }) => {
    // A phone browser's share menu, faked: it records what it was handed.
    await page.addInitScript(() => {
      const w = window as unknown as { shared?: { name: string; type: string; size: number }[] };
      Object.defineProperty(navigator, "canShare", { configurable: true, value: (d: { files?: File[] }) => !!d.files?.length });
      Object.defineProperty(navigator, "share", { configurable: true, value: async (d: { files: File[] }) => void (w.shared = d.files.map((f) => ({ name: f.name, type: f.type, size: f.size }))) });
    });
    await page.goto("/books");
    await add(page, [{ name: "harbour.epub", buffer: Buffer.from(makeEpub()) }]);
    await expect(page.getByRole("link", { name: /Read The Harbour at First Light/ })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /More for The Harbour/ }).click();
    await page.getByRole("menuitem", { name: "Send to Kindle" }).click();
    const sheet = page.getByRole("dialog", { name: "Send to Kindle" });
    await sheet.getByRole("button", { name: "Open the share menu" }).click();
    await expect(sheet.getByText(/If you chose Kindle and tapped Send/)).toBeVisible();
    const shared = await page.evaluate(() => (window as unknown as { shared?: { name: string; type: string; size: number }[] }).shared);
    expect(shared).toEqual([expect.objectContaining({ name: "The Harbour at First Light.epub", type: "application/epub+zip" })]);
    expect(shared![0].size).toBeGreaterThan(0);
  });
});
