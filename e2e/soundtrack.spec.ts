import { expect, test } from "./fixtures";

test.describe("CreativeRadio", () => {
  test.beforeEach(async ({ page, creator }) => {
    void creator;
    // No real audio in tests: play() resolves and nothing is fetched (the licensed files are exercised in the DB suite).
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () {
        this.dispatchEvent(new Event("play"));
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function () {
        this.dispatchEvent(new Event("pause"));
      };
      Object.defineProperty(HTMLMediaElement.prototype, "src", {
        configurable: true,
        get() {
          return (this as HTMLMediaElement).dataset.fakeSrc ?? "";
        },
        set(v: string) {
          (this as HTMLMediaElement).dataset.fakeSrc = v;
        },
      });
    });
  });

  test("set the mood from the Palette, play, and keep playing across pages", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open Creative Palette" }).click();
    await page
      .getByRole("dialog", { name: "Creative Palette" })
      .getByRole("button", { name: /Set the mood/ })
      .click();

    const panel = page.getByRole("dialog", { name: "CreativeRadio" });
    await expect(panel.getByRole("radiogroup", { name: "Mood" }).getByRole("radio", { name: /Calm/ })).toHaveAttribute("aria-checked", "true");
    const calm = panel.getByRole("list", { name: "Songs for Calm" });
    await expect(calm.getByRole("listitem").first()).toBeVisible();

    await panel.getByRole("radio", { name: /Focus/ }).click();
    const focus = panel.getByRole("list", { name: "Songs for Focus" });
    const first = focus.getByRole("button", { name: /^Play / }).first();
    const title = ((await first.getAttribute("aria-label")) ?? "").replace(/^Play /, "");
    await first.click();

    // Song details carry the license and credit.
    await focus.getByRole("button", { name: `More for ${title}` }).click();
    await page.getByRole("menuitem", { name: "Song details" }).click();
    await expect(panel.getByRole("region", { name: "Song details" })).toContainText(/CC BY 4\.0|CC0/);
    await page.keyboard.press("Escape");

    // The mini player docks right-middle as a slim tab (awareness + expand); it opens leftward from there.
    const esc = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tab = page.getByRole("button", { name: new RegExp(`^Open audio player — (playing|paused): ${esc}$`) });
    const mini = page.getByRole("region", { name: "CreativeRadio" });
    await expect(page.getByRole("button", { name: `Open audio player — playing: ${title}` })).toBeVisible();
    await expect(mini).toHaveCount(0);
    const box = (await tab.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(Math.abs(box.y + box.height / 2 - vp.height / 2)).toBeLessThan(vp.height * 0.1); // vertically centred
    expect(vp.width - (box.x + box.width)).toBeLessThanOrEqual(1); // tucked into the right edge
    await tab.click();
    await expect(mini).toContainText(title);
    await expect(mini.getByRole("button", { name: `Pause ${title}` })).toBeVisible();

    // Navigation doesn't stop it or change its state; the Palette says what's playing.
    await page.goto("/materials?tab=ideas");
    await expect(mini).toContainText(title);
    await page.getByRole("button", { name: "Open Creative Palette" }).click();
    await expect(page.getByRole("dialog", { name: "Creative Palette" }).getByRole("button", { name: new RegExp(`Focus · ${esc}`) })).toBeVisible();
    await page.keyboard.press("Escape");

    // Up next lives under More; favourites persist on the server.
    await mini.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Up next" }).click();
    await expect(panel.getByRole("tab", { name: /Up next/ })).toHaveAttribute("aria-selected", "true");
    await panel.getByRole("tab", { name: /Songs for/ }).click();
    await panel
      .getByRole("button", { name: `Favourite ${title}` })
      .first()
      .click();
    await expect.poll(async () => ((await (await page.request.get("/api/v1/soundtrack")).json()) as { favorites: string[] }).favorites.length).toBe(1);
    await page.keyboard.press("Escape");

    // Collapsing tucks it back into the tab and never stops the music; Escape collapses too; the state is remembered.
    await mini.getByRole("button", { name: "Collapse player" }).click();
    await expect(mini).toHaveCount(0);
    await expect(tab).toBeVisible();
    await tab.click();
    await mini.focus();
    await page.keyboard.press("Escape");
    await expect(tab).toBeVisible();
    // A reload doesn't stop the music (owner, 29 Sep 2026): it carries on from the same song.
    await page.reload();
    await expect(page.getByRole("button", { name: `Open audio player — playing: ${title}` })).toBeVisible();
    await expect(mini).toHaveCount(0);

    // In the Creative Studio (an immersive screen) it starts tucked in, but a tap still opens it (owner, 29 Sep 2026).
    const art = (await (await page.request.post("/api/v1/artifacts", { data: { artifactType: "carousel", title: "Monsoon" } })).json()).artifact as { id: string };
    await page.goto(`/creations/${art.id}/studio`);
    await page.getByRole("button", { name: /^Open audio player — / }).click();
    await expect(mini).toContainText(title);
    await mini.getByRole("button", { name: "Collapse player" }).click();
    await expect(mini).toHaveCount(0);
  });

  for (const arrival of ["at once", "after the player opened"]) test(`the open player never covers the page's primary action, and keeps clear of the Palette (page arrives ${arrival})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Open Creative Palette" }).click();
    await page
      .getByRole("dialog", { name: "Creative Palette" })
      .getByRole("button", { name: /Set the mood/ })
      .click();
    await page
      .getByRole("dialog", { name: "CreativeRadio" })
      .getByRole("button", { name: /^Play / })
      .first()
      .click();
    await page.keyboard.press("Escape");
    // A slow page: its placeholder shows first, and its buttons arrive under the already open player.
    const late = arrival !== "at once";
    let release = () => {};
    if (late) {
      const held = new Promise<void>((r) => (release = r));
      await page.route(/\/rooms\?.*_rsc=/, async (route) => {
        if (!route.request().headers()["next-router-prefetch"]) await held;
        await route.continue();
      });
    }
    // Home is a menu with no primary button (owner, 12 Dec 2026): carry the music to Creative Rooms, whose empty state
    // has one (New Creative Room), through Home's own row.
    const rooms = page.getByRole("navigation", { name: "Your captures, Scrapbook, Creations and Creative Rooms" }).getByRole("link", { name: /Creative Rooms/ });
    if (late) {
      // The placeholder is fetched when the pointer reaches the link, not before (components/link.tsx).
      const placeholder = page.waitForResponse((r) => new URL(r.url()).pathname === "/rooms" && Boolean(r.request().headers()["next-router-prefetch"]));
      await rooms.hover();
      await (await placeholder).finished();
    }
    await rooms.click();
    await expect(page).toHaveURL(/\/rooms$/);
    // The page's primary action (in its header and in the empty state).
    const ctas = page.getByRole("main").getByRole("button", { name: "New Creative Room" });
    if (!late) await expect(ctas.first()).toBeVisible();
    await page.getByRole("button", { name: /^Open audio player/ }).click();
    const mini = page.getByRole("region", { name: "CreativeRadio" });
    await expect(mini).toBeVisible();
    if (late) {
      await expect(ctas).toHaveCount(0); // still the loading placeholder
      release();
      await expect(ctas.first()).toBeVisible();
    }
    await page.waitForTimeout(400); // placement settles on the next frame
    const p = (await mini.boundingBox())!;
    for (const b of await ctas.all()) {
      const cta = (await b.boundingBox())!;
      const overlaps = p.x < cta.x + cta.width && p.x + p.width > cta.x && p.y < cta.y + cta.height && p.y + p.height > cta.y;
      expect(overlaps).toBe(false);
    }
    const palette = (await page.getByRole("button", { name: "Open Creative Palette" }).boundingBox())!;
    expect(palette.y - (p.y + p.height)).toBeGreaterThanOrEqual(72);
  });

  test("the Palette and the player tab can be moved anywhere and stay docked to the nearest side", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Open Creative Palette" });
    const drag = async (el: typeof trigger, to: { x: number; y: number }) => {
      const b = (await el.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
    };

    // Drop the Palette on the left, a third of the way down: it docks to the left edge at that height.
    await drag(trigger, { x: 120, y: 300 });
    await expect(trigger).toHaveAttribute("data-dock-side", "left");
    let b = (await trigger.boundingBox())!;
    expect(b.x).toBeLessThan(24);
    expect(Math.abs(b.y + b.height / 2 - 300)).toBeLessThanOrEqual(2);
    // A drag isn't a tap: the Palette didn't open.
    await expect(page.getByRole("dialog", { name: "Creative Palette" })).toHaveCount(0);

    // It stays there across pages and reloads, and from up here the fan opens downward, below the trigger, its nearest
    // leaf starting in the trigger's column (the arc of starts, mirrored for the left dock).
    await page.reload();
    b = (await trigger.boundingBox())!;
    expect(b.x).toBeLessThan(24);
    await trigger.click();
    const first = page.getByRole("dialog", { name: "Creative Palette" }).locator("[data-palette-item]").first();
    // Opened this soon after a reload, the general leaves can still be giving way to the page's own.
    await expect(async () => {
      const f = (await first.boundingBox())!;
      expect(f.y).toBeGreaterThanOrEqual(b.y + b.height - 2);
      expect(Math.abs(f.x - b.x)).toBeLessThanOrEqual(12);
    }).toPass({ timeout: 5000 });
    // The X closes it (and doesn't reopen it).
    await page.getByRole("button", { name: "Close Creative Palette" }).click();
    await expect(page.getByRole("dialog", { name: "Creative Palette" })).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(page.getByRole("dialog", { name: "Creative Palette" })).toHaveCount(0);

    // Keyboard: Shift + arrow keys move it without dragging.
    await trigger.focus();
    await page.keyboard.press("Shift+ArrowRight");
    await expect(trigger).toHaveAttribute("data-dock-side", "right");

    // The player tab moves the same way and opens away from its edge.
    await trigger.click();
    await page
      .getByRole("dialog", { name: "Creative Palette" })
      .getByRole("button", { name: /Set the mood/ })
      .click();
    await page
      .getByRole("dialog", { name: "CreativeRadio" })
      .getByRole("button", { name: /^Play / })
      .first()
      .click();
    await page.keyboard.press("Escape");
    const tab = page.getByRole("button", { name: /^Open audio player/ });
    await drag(tab, { x: 60, y: 560 });
    await expect(tab).toHaveAttribute("data-dock-side", "left");
    const t = (await tab.boundingBox())!;
    expect(t.x).toBeLessThanOrEqual(1);
    expect(Math.abs(t.y + t.height / 2 - 560)).toBeLessThanOrEqual(2);
    await tab.click();
    const mini = page.getByRole("region", { name: "CreativeRadio" });
    await expect(mini).toBeVisible();
    expect((await mini.boundingBox())!.x).toBeLessThan(16);
    await mini.getByRole("button", { name: "Collapse player" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: /^Open audio player/ })).toHaveAttribute("data-dock-side", "left");
  });

  test("a chosen mood sticks: the current song and everything up next belong to it, across reloads", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open Creative Palette" }).click();
    await page
      .getByRole("dialog", { name: "Creative Palette" })
      .getByRole("button", { name: /Set the mood/ })
      .click();
    const panel = page.getByRole("dialog", { name: "CreativeRadio" });
    await panel
      .getByRole("list", { name: "Songs for Calm" })
      .getByRole("button", { name: /^Play / })
      .first()
      .click();

    // Moods of every track, and what the player has saved.
    const library = (await (await page.request.get("/api/v1/soundtrack")).json()) as { tracks: Array<{ id: string; moods: string[] }> };
    const moodOf = (id: string) => library.tracks.find((t) => t.id === id)!.moods[0];
    const saved = async () => (await page.evaluate(() => JSON.parse(localStorage.getItem("wc.soundtrack.v1") ?? "{}"))) as { trackId: string; mood: string; queue: string[] };

    await expect.poll(async () => moodOf((await saved()).trackId)).toBe("calm");
    // Choosing Nature while a Calm song plays: it moves to a Nature song now, and Up next is all Nature.
    await panel.getByRole("radio", { name: /Nature/ }).click();
    await expect.poll(async () => (await saved()).mood).toBe("nature");
    await expect.poll(async () => moodOf((await saved()).trackId)).toBe("nature");
    let s = await saved();
    expect(s.queue.length).toBeGreaterThan(0);
    expect(s.queue.every((id) => moodOf(id) === "nature")).toBe(true);

    // Next keeps to the mood, and so does a reload.
    await panel.getByRole("button", { name: "Next" }).first().click();
    await expect.poll(async () => moodOf((await saved()).trackId)).toBe("nature");
    await page.reload();
    s = await saved();
    expect(s.mood).toBe("nature");
    expect(moodOf(s.trackId)).toBe("nature");
    expect(s.queue.every((id) => moodOf(id) === "nature")).toBe(true);
  });

  test("music survives a reload and a locked phone: same song, same spot; paused stays paused; lock-screen play never pauses", async ({ page }) => {
    // Capture the lock-screen handlers the page registers.
    await page.addInitScript(() => {
      const handlers: Record<string, () => void> = {};
      (window as unknown as { __ms: typeof handlers }).__ms = handlers;
      if (navigator.mediaSession) navigator.mediaSession.setActionHandler = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => void (h ? (handlers[a] = h as () => void) : delete handlers[a]);
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Open Creative Palette" }).click();
    await page.getByRole("dialog", { name: "Creative Palette" }).getByRole("button", { name: /Set the mood/ }).click();
    const panel = page.getByRole("dialog", { name: "CreativeRadio" });
    const first = panel.getByRole("list", { name: "Songs for Calm" }).getByRole("button", { name: /^Play / }).first();
    const title = ((await first.getAttribute("aria-label")) ?? "").replace(/^Play /, "");
    await first.click();
    await page.keyboard.press("Escape");
    const playing = page.getByRole("button", { name: `Open audio player — playing: ${title}` });
    await expect(playing).toBeVisible();

    // The spot is kept as the page goes away, and the reload picks up there, still playing.
    await page.evaluate(() => {
      const el = document.querySelector("audio")!;
      Object.defineProperty(el, "currentTime", { configurable: true, value: 42, writable: true });
    });
    await page.reload();
    await expect(playing).toBeVisible();
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem("wc.soundtrack.v1") ?? "{}") as { position: number }).position)).toBe(42);

    // Lock screen: "play" while playing never pauses; "pause" pauses and "play" plays.
    await page.evaluate(() => (window as unknown as { __ms: Record<string, () => void> }).__ms.play!());
    await expect(playing).toBeVisible();
    await page.evaluate(() => (window as unknown as { __ms: Record<string, () => void> }).__ms.pause!());
    await expect(page.getByRole("button", { name: `Open audio player — paused: ${title}` })).toBeVisible();
    // Paused stays paused across a reload.
    await page.reload();
    await expect(page.getByRole("button", { name: `Open audio player — paused: ${title}` })).toBeVisible();
    await page.evaluate(() => (window as unknown as { __ms: Record<string, () => void> }).__ms.play!());
    await expect(playing).toBeVisible();

    // A song ending on a locked phone: the next one is loaded and started inside the ended event itself.
    const started = await page.evaluate(() => {
      const el = document.querySelector("audio")!;
      const before = el.dataset.trackId;
      let played = false;
      const orig = el.play.bind(el);
      el.play = () => {
        played = true;
        return orig();
      };
      el.dispatchEvent(new Event("ended"));
      return { changed: el.dataset.trackId !== before, played };
    });
    expect(started).toEqual({ changed: true, played: true });
  });

  test("a browser that wants a tap first: the music carries on with the first tap after a reload", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open Creative Palette" }).click();
    await page.getByRole("dialog", { name: "Creative Palette" }).getByRole("button", { name: /Set the mood/ }).click();
    const first = page.getByRole("dialog", { name: "CreativeRadio" }).getByRole("list", { name: "Songs for Calm" }).getByRole("button", { name: /^Play / }).first();
    const title = ((await first.getAttribute("aria-label")) ?? "").replace(/^Play /, "");
    await first.click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: `Open audio player — playing: ${title}` })).toBeVisible();
    // After the reload, sound is refused until a tap.
    await page.addInitScript(() => {
      let tapped = false;
      document.addEventListener("pointerdown", () => (tapped = true), true);
      HTMLMediaElement.prototype.play = function () {
        if (!tapped) return Promise.reject(new DOMException("needs a tap", "NotAllowedError"));
        this.dispatchEvent(new Event("play"));
        return Promise.resolve();
      };
    });
    await page.reload();
    await expect(page.getByRole("button", { name: `Open audio player — paused: ${title}` })).toBeVisible();
    await page.mouse.click(10, 300);
    await expect(page.getByRole("button", { name: `Open audio player — playing: ${title}` })).toBeVisible();
  });
});
