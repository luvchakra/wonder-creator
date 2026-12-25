import { expect, newCreator, test, uid } from "./fixtures";

test.describe("Scrapbook", () => {
  test("post, see it chronologically, reply, change who can reply, report, delete; private stays private", async ({ page: a, creator: creatorA, openContext }) => {
    test.setTimeout(120_000);
    const thought = `What do tides remember? ${uid()}`;
    const secret = `Not ready to share ${uid()}`;

    await a.goto("/");
    await a.getByRole("button", { name: "Your account" }).click();
    await a.getByRole("menuitem", { name: "Scrapbook" }).click();
    await expect(a).toHaveURL(/\/scrapbook$/);
    await expect(a.getByText("Newest first, no likes, no rankings.")).toBeVisible();
    const composer = a.getByRole("form", { name: "Share to your Scrapbook" });
    // One line until you write in it; then who can see it is said beside Share, and opens to change it.
    await expect(composer.getByRole("button", { name: "Share" })).toBeHidden();
    await composer.getByLabel("What's on your mind?").fill(thought);
    await expect(composer.getByLabel("Who can see it")).toBeHidden();
    await composer.getByRole("button", { name: "On your profile" }).click();
    await composer.getByLabel("What it is").selectOption("reflection");
    await composer.getByRole("button", { name: "Share" }).click();
    const posts = a.getByRole("list", { name: "Posts" });
    await expect(posts.getByRole("article").first()).toContainText(thought);
    await composer.getByLabel("What's on your mind?").fill(secret);
    await composer.getByRole("button", { name: "On your profile" }).click();
    await composer.getByLabel("Who can see it").selectOption("private");
    await expect(composer.getByLabel("Who can reply")).toBeDisabled();
    await expect(composer.getByRole("button", { name: "Only you" })).toBeVisible();
    await composer.getByRole("button", { name: "Keep", exact: true }).click();
    await expect(posts.getByRole("article").first()).toContainText(secret);
    await expect(posts.getByRole("article").first()).toContainText("Only you");

    // B sees the public post (not the private one), with no counts, and replies.
    const { page: b } = await openContext("B");
    const creatorB = await newCreator(b, { name: `Ravi ${uid()}` });
    await b.goto("/scrapbook");
    const card = b.getByRole("article").filter({ hasText: thought });
    await expect(card).toContainText("Reflection");
    await expect(b.getByText(secret)).toHaveCount(0);
    await card.getByRole("link", { name: "Open and reply" }).click();
    await b.getByLabel("Your reply").fill("Every shoreline it touched.");
    await b.getByRole("button", { name: "Reply", exact: true }).click();
    await expect(b.getByRole("region", { name: "Replies" }).getByText("Every shoreline it touched.")).toBeVisible();

    // A turns replies off; B can no longer reply.
    await a.goto(`${b.url().replace(/^https?:\/\/[^/]+/, "")}`);
    await expect(a.getByText("Every shoreline it touched.")).toBeVisible();
    await expect(a.getByText(creatorB.name)).toBeVisible();
    await a.getByLabel("Who can reply").selectOption("none");
    await expect(a.getByLabel("Who can reply")).toHaveValue("none");
    await b.reload();
    await expect(b.getByText("Replies are off for this post.")).toBeVisible();
    await expect(b.getByLabel("Your reply")).toHaveCount(0);

    // B reports the post.
    await b.getByRole("button", { name: "More actions for this post" }).click();
    await b.getByRole("menuitem", { name: "Report this post" }).click();
    const report = b.getByRole("dialog", { name: "Report this post" });
    await report.getByRole("button", { name: "Send report" }).click();
    await expect(report.getByText("Thank you. We'll review it.")).toBeVisible();
    await b.keyboard.press("Escape");

    // The post shows on A's profile; A deletes it.
    await a.goto(`/creators/${creatorA.handle}?tab=moments`);
    await expect(a.getByRole("list", { name: "Moments" }).getByText(thought)).toBeVisible();
    await a.goBack();
    await a.getByRole("button", { name: "Delete post" }).click();
    await a.getByRole("dialog", { name: "Delete this post?" }).getByRole("button", { name: "Delete" }).click();
    await expect(a).toHaveURL(/\/scrapbook$/);
    await b.goto("/scrapbook");
    await expect(b.getByText(thought)).toHaveCount(0);
  });

  test("a writer's draft survives leaving, Mine holds only their own, and a scrap goes on as a Writing", async ({ page: a, creator: _creator, openContext }) => {
    test.setTimeout(120_000);
    const { page: b } = await openContext("B");
    await newCreator(b, { name: `Ravi ${uid()}` });
    const theirs = `Someone else's line ${uid()}`;
    expect((await b.request.post("/api/v1/scrapbook", { data: { body: theirs } })).ok()).toBe(true);

    const line = `The harbour kept its lamps on ${uid()}`;
    await a.goto("/scrapbook");
    await expect(a.getByText(theirs)).toBeVisible();
    const box = a.getByLabel("What's on your mind?");
    await box.fill(line);
    await expect(a.getByText("Draft kept on this device")).toBeVisible();

    // Leaving and coming back finds the words; so does moving to Mine, which shows nobody else's.
    await a.goto("/materials");
    await a.goto("/scrapbook");
    await expect(box).toHaveValue(line);
    await a.getByRole("navigation", { name: "Scrapbook feeds" }).getByRole("link", { name: "Mine" }).click();
    await expect(a).toHaveURL(/tab=mine/);
    await expect(a.getByText(theirs)).toHaveCount(0);
    await expect(box).toHaveValue(line);

    // Shared: the draft is gone, the post is there.
    await a.getByRole("button", { name: "Share", exact: true }).click();
    const card = a.getByRole("article").filter({ hasText: line });
    await expect(card).toBeVisible();
    await a.reload();
    await expect(card).toBeVisible();
    await expect(box).toHaveValue("");

    await card.getByRole("button", { name: "Keep writing" }).click();
    await expect(a).toHaveURL(/\/creations\/[0-9a-f-]{36}/);
    await expect(a.getByText(line).or(a.locator("textarea").filter({ hasText: line })).first()).toBeVisible();
  });
});
