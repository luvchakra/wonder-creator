import sharp from "sharp";
import { expect, newCreator, test } from "./fixtures";

// Teasers & videos (docs/video-books.md): a story and its characters in, a reference book out. AI is offline here, so
// the cards are added by hand and the page says so.

const picture = (background: string) => sharp({ create: { width: 800, height: 600, channels: 3, background } }).jpeg().toBuffer();

test("plan a teaser: characters, pictures, a shot that uses them, and the finished book", async ({ page, openContext, creator: _creator, consoleGuard }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Teasers & videos/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Teasers & videos" })).toBeVisible();
  await page.getByText("Trailer", { exact: true }).click();
  await page.getByText("Teaser", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /^Teaser/ })).toBeChecked();
  await page.getByLabel("Title").fill("The Lamp");
  await page.getByLabel("The story").fill("Lena finds the old lamp already lit.");
  await page.getByLabel("Your characters").fill("Lena, 34, keeps the lighthouse\nOtto, her neighbour");
  await page.getByRole("button", { name: "Make my reference book" }).click();
  await expect(page).toHaveURL(/\/video-books\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "The Lamp" })).toBeVisible();
  const url = page.url();

  // The characters are cards already. Add two pictures to the first and choose the second as the master.
  await page.getByRole("button", { name: /C1.*Lena/ }).click();
  const sheet = page.getByRole("dialog", { name: "C1 · Lena" });
  await expect(sheet.getByText("Image generation isn’t connected", { exact: false })).toBeVisible();
  await sheet.getByLabel("Add pictures").last().setInputFiles([
    { name: "front.jpg", mimeType: "image/jpeg", buffer: await picture("#7c5cf0") },
    { name: "side.jpg", mimeType: "image/jpeg", buffer: await picture("#e58a6b") },
  ]);
  await expect(sheet.getByRole("img", { name: "side" })).toBeVisible({ timeout: 30_000 });
  await sheet.getByRole("button", { name: "Make this the master" }).click();
  await expect(sheet.getByRole("button", { name: "This is the master" })).toHaveCount(1);
  const saved = page.waitForResponse((r) => r.url().includes("/api/v1/video-book-items/") && r.request().method() === "PATCH");
  await sheet.getByLabel("How they look: face, hair, build, clothes").fill("Grey wool coat, short dark hair");
  await saved;
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // A shot carries what is in it into its prompt.
  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: /^Shots/ }).click();
  await page.getByLabel("New shot").fill("Lena climbs the stair");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const shot = page.getByRole("dialog", { name: "SH1 · Lena climbs the stair" });
  const linked = page.waitForResponse((r) => r.url().includes("/api/v1/video-book-items/") && r.request().method() === "PATCH" && (r.request().postData() ?? "").includes('"seconds":4'));
  await shot.getByRole("button", { name: "C1 Lena" }).click();
  await shot.getByLabel("Seconds").fill("4");
  await linked;
  await expect(shot.getByText(/Character Lena: Grey wool coat, short dark hair/)).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(shot).toBeHidden();

  // It is all still there after a reload, and laid out in the finished book.
  await page.reload();
  await expect(page.getByText("1 of 3 cards have a reference", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Open the reference book" }).click();
  await expect(page.getByRole("heading", { name: /C1\s*Lena/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /SH1\s*Lena climbs the stair/ })).toBeVisible();
  await expect(page.getByText("In it: Lena")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();

  // Nobody else can open it.
  const stranger = await openContext("stranger");
  await newCreator(stranger.page);
  consoleGuard.allow(/404 \(Not Found\)/);
  await stranger.page.goto(url);
  await expect(stranger.page.getByRole("heading", { name: "We couldn't find that" })).toBeVisible();
  expect((await stranger.page.request.get(url.replace("/video-books", "/api/v1/video-books"))).status()).toBe(404);

  // The shots become a storyboard on the Video page; the book can be deleted, and the Creation stays.
  await page.goto(url);
  await page.getByRole("button", { name: "More for this book" }).click();
  await page.getByRole("menuitem", { name: "Start a Video Creation" }).click();
  await expect(page).not.toHaveURL(/video-books/, { timeout: 30_000 });
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("The Lamp", { timeout: 30_000 });
  await page.goto(url);
  await page.getByRole("button", { name: "More for this book" }).click();
  const saving = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Save a copy" }).click();
  const copy = await saving;
  expect(copy.suggestedFilename()).toBe("The Lamp.zip");
  await page.getByRole("button", { name: "More for this book" }).click();
  await page.getByRole("menuitem", { name: "Delete this book" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/video-books$/);
  await expect(page.getByRole("button", { name: "Make my reference book" })).toBeVisible();

  // The saved copy brings it all back as a new book: words, pictures, the master, and who is in the shot.
  const bring = page.locator('input[type="file"][accept*="zip"]');
  await bring.setInputFiles({ name: "notes.zip", mimeType: "application/zip", buffer: Buffer.from("not a zip at all") });
  await expect(page.getByText("That file isn’t a saved reference book.")).toBeVisible();
  await bring.setInputFiles(await copy.path());
  await expect(page).toHaveURL(/\/video-books\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  expect(page.url()).not.toBe(url);
  await expect(page.getByText("1 of 3 cards have a reference", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /C1.*Lena/ }).click();
  await expect(sheet.getByRole("img", { name: "side" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "This is the master" })).toHaveCount(1);
  await expect(sheet.getByLabel("How they look: face, hair, build, clothes")).toHaveValue("Grey wool coat, short dark hair");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Open the reference book" }).click();
  await expect(page.getByText("In it: Lena")).toBeVisible();
});
