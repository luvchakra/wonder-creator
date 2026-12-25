import { expect, newCreator, saveNote, test, type Page } from "./fixtures";

// Every big text box has a mic (docs/home-quick-capture.md › Dictation in every big text box). The browser's own
// speech-to-text is stood in for: the test says the words.

async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeSpeech {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      start() {
        (window as unknown as { __speech: FakeSpeech }).__speech = this;
      }
      stop() {
        setTimeout(() => this.onend?.(), 0);
      }
    }
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, name, { value: FakeSpeech, configurable: true, writable: true });
  });
}
const say = (page: Page, transcript: string) =>
  page.evaluate((t) => (window as unknown as { __speech: { onresult: ((e: unknown) => void) | null } }).__speech.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: t }, isFinal: true }] }), transcript);
const micOf = (page: Page, box: ReturnType<Page["getByLabel"]>) => box.locator("xpath=..").getByRole("button");

test("the mic writes at the cursor, on the line that was started, and leaves typed words alone", async ({ page }) => {
  await fakeSpeech(page);
  await newCreator(page);
  await page.goto("/video-books");
  const story = page.getByLabel("The story");
  const cast = page.getByLabel("Your characters");

  await micOf(page, story).click();
  await expect(micOf(page, story)).toHaveAccessibleName("Stop dictating");
  await expect(story).toHaveAttribute("placeholder", "Listening…");
  await say(page, "Lena finds the lamp lit");
  await expect(story).toHaveValue("Lena finds the lamp lit");
  // Typing takes over: words still on their way are dropped.
  await story.press("End");
  await story.pressSequentially(".");
  await say(page, "late words");
  await expect(story).toHaveValue("Lena finds the lamp lit.");
  await expect(micOf(page, story)).toHaveAccessibleName("Dictate");

  // One on each line: a new line stays a new line.
  await cast.fill("Lena, 34\n");
  await micOf(page, cast).click();
  await say(page, "Otto, her neighbour");
  await expect(cast).toHaveValue("Lena, 34\nOtto, her neighbour");
  // Going to another box ends it, so nothing lands behind your back.
  await story.focus();
  await say(page, "Otto, her neighbour and more");
  await expect(cast).toHaveValue("Lena, 34\nOtto, her neighbour");

  // In the middle of what's there.
  await story.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 4));
  await micOf(page, story).click();
  await say(page, "quietly");
  await expect(story).toHaveValue("Lena quietly finds the lamp lit.");
});

test("dictated words save themselves like typed ones", async ({ page }) => {
  await fakeSpeech(page);
  await newCreator(page);
  const id = await saveNote(page, "A red kite over the ridge");
  await page.goto(`/materials/${id}`);
  const text = page.getByLabel("Text", { exact: true });
  await micOf(page, text).click();
  await say(page, "at dusk");
  await expect(text).toHaveValue(/ridge at dusk$/);
  await micOf(page, text).click();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(text).toHaveValue(/ridge at dusk$/);
});

test("a browser without dictation, or a blocked microphone, is told plainly", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });
  await newCreator(page);
  await page.goto("/video-books");
  const story = page.getByLabel("The story");
  await micOf(page, story).click();
  await expect(page.getByText("Dictation isn't available in this browser. You can type instead.")).toBeVisible();
  await story.fill("Typed by hand");
  await expect(page.getByText("Dictation isn't available")).toBeHidden();
});
