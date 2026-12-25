import type { Page } from "@playwright/test";
import sharp from "sharp";
import { PLATFORM_ADMIN_EMAIL, expect, newCreator, test } from "./fixtures";

// Platform admin › Branding (docs/branding.md). The brand is the whole app's, so whatever happens it is put back at the end.
const NAME = "Muse & Makers";
const ORIGINAL = "Wonder Creator";
const nothing = { name: "", shortName: "", tagline: "", description: "", mainColor: "", highlightColor: "", backgroundColor: "", textColor: "" };

/** The old name anywhere a person, a screen reader or a search engine would meet it. */
const leftovers = (page: Page) =>
  page.evaluate((old) => {
    const seen = [document.title, document.body.innerText];
    for (const el of document.querySelectorAll("[aria-label],[alt],[title],[placeholder],meta[content]")) for (const a of ["aria-label", "alt", "title", "placeholder", "content"]) seen.push(el.getAttribute(a) ?? "");
    return seen.flatMap((s) => s.split("\n")).filter((s) => s.toLowerCase().includes(old.toLowerCase()));
  }, ORIGINAL);
const color = (page: Page, token: string) => page.evaluate((t) => getComputedStyle(document.documentElement).getPropertyValue(t).trim(), token);

test("renaming, recolouring and a new logo reach every page, and putting it back leaves no trace", async ({ page, browser, consoleGuard }) => {
  // The file that isn't a picture is refused.
  consoleGuard.allow(/415/);
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  const visitor = await (await browser.newContext()).newPage();
  const put = (data: object) => page.request.put("/api/v1/admin/branding", { data });
  try {
    // Before anything is set: the app as it always was, on pages built ahead of time too.
    await visitor.goto("/legal/terms");
    await expect(visitor).toHaveTitle(`Terms of Service · ${ORIGINAL}`);
    expect(await color(visitor, "--color-accent")).toBe("#6d5bf5");
    await expect(visitor.getByRole("img", { name: ORIGINAL }).first()).toHaveAttribute("src", /wonder-creator-logo-no-tagline/);

    await page.goto("/admin");
    await page.getByRole("link", { name: "Branding" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Branding" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await page.getByLabel("Name", { exact: true }).fill(NAME);
    await page.getByLabel("Tagline").fill("Make Something Wonderful.");
    await page.getByLabel("Main", { exact: true }).fill("#0a7d4f");
    await page.getByLabel("Page background", { exact: true }).fill("#101010");
    await expect(page.getByText("The page background needs to be a light colour")).toBeVisible();
    await page.getByLabel("Page background", { exact: true }).fill("#f1f8f3");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved. Pages and emails use it from now on.")).toBeVisible();
    // The page it was saved on wears it at once.
    await expect(page.getByRole("link", { name: `${NAME} home` })).toBeVisible();
    await expect(page).toHaveTitle(`Branding · ${NAME}`);

    for (const path of ["/welcome", "/about", "/legal/terms", "/legal/privacy", "/contact", "/sign-in", "/sign-up", "/account-help"]) {
      await visitor.goto(path);
      await expect(visitor, path).toHaveTitle(new RegExp(NAME));
      expect(await leftovers(visitor), path).toEqual([]);
      expect(await color(visitor, "--color-accent"), path).toBe("#0a7d4f");
      expect(await color(visitor, "--color-cream"), path).toBe("#f1f8f3");
    }
    await visitor.goto("/sign-in");
    await expect(visitor.getByText("Make Something Wonderful.").filter({ visible: true })).toBeVisible();
    for (const path of ["/", "/help", "/settings", "/settings?section=privacy", "/settings/ai", "/memory", "/admin", "/admin/feedback", "/admin/errors"]) {
      await page.goto(path);
      await expect(page.locator("#main")).toBeVisible();
      expect(await leftovers(page), path).toEqual([]);
    }
    const manifest = await (await visitor.request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({ name: NAME, short_name: "Muse", theme_color: "#f1f8f3" });

    // Pictures: a real file each; anything that isn't a picture is refused and changes nothing.
    await page.goto("/admin/branding");
    await page.getByLabel("Logo picture").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
    await expect(page.getByText("Use a PNG, WebP or JPEG picture.")).toBeVisible();
    await page.getByLabel("Logo picture").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await sharp({ create: { width: 900, height: 200, channels: 4, background: "#0a7d4f" } }).png().toBuffer() });
    await expect(page.getByText("The new logo is in use.")).toBeVisible();
    await page.getByLabel("Icon picture").setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: await sharp({ create: { width: 600, height: 600, channels: 4, background: "#0a7d4f" } }).png().toBuffer() });
    await expect(page.getByText("The new icon is in use.")).toBeVisible();
    await visitor.goto("/legal/terms");
    const logo = visitor.getByRole("img", { name: NAME }).first();
    await expect(logo).toHaveAttribute("src", /^\/brand-files\/logo-[0-9a-f]{16}\.png$/);
    expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    const icons = (await (await visitor.request.get("/manifest.webmanifest")).json()).icons as Array<{ src: string }>;
    expect(icons).toHaveLength(4);
    for (const { src } of [...icons, { src: "/favicon.ico" }]) {
      const file = await visitor.request.get(src);
      expect([file.status(), file.headers()["content-type"]], src).toEqual([200, "image/png"]);
    }
    expect((await visitor.request.get("/brand-files/logo-..%2F..%2Fsecret.png")).status()).toBe(404);
    expect((await put({ ...nothing, mainColor: "red}body{display:none" })).status()).toBe(422);

    await page.getByRole("button", { name: "Put everything back to the original" }).click();
    await page.getByRole("button", { name: "Put it back", exact: true }).click();
    await expect(page.getByText("The original branding is back.")).toBeVisible();
    await visitor.goto("/legal/terms");
    await expect(visitor).toHaveTitle(`Terms of Service · ${ORIGINAL}`);
    expect(await color(visitor, "--color-accent")).toBe("#6d5bf5");
    await expect(visitor.getByRole("img", { name: ORIGINAL }).first()).toHaveAttribute("src", /wonder-creator-logo-no-tagline/);
  } finally {
    await put(nothing);
    for (const kind of ["logo", "icon"]) await page.request.delete("/api/v1/admin/branding/picture", { data: { kind } });
    await visitor.context().close();
  }
});
