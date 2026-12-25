import sharp from "sharp";
import { expect, newCreator, test, uid } from "./fixtures";

// Creative Rooms are one feature with Communities (owner, 25 Dec 2026; docs/communities.md): one list, one page, and each
// Room is Private, Unlisted or Public.

test.describe("Creative Rooms open to others", () => {
  test("start a Public Room, find and join it, start a topic, reply, moderate and leave", async ({ page, creator, openContext }) => {
    void creator;
    const tag = uid();
    const name = `Poetry & Spoken Word ${tag}`;

    await page.goto("/rooms");
    await page.getByRole("button", { name: "New Creative Room" }).click();
    const sheet = page.getByRole("dialog", { name: "New Creative Room" });
    // Private unless they say so.
    await expect(sheet.getByRole("radio", { name: /Private/ })).toBeChecked();
    await expect(sheet.getByRole("radio", { name: /Unlisted/ })).toBeVisible();
    await sheet.getByRole("radio", { name: /Public/ }).check();
    await sheet.getByLabel("Name").fill(name);
    await sheet.getByLabel("Brief").fill("A place for people who write to be heard.");
    await sheet.getByRole("button", { name: "Create Creative Room" }).click();
    await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
    const roomUrl = page.url();
    const id = roomUrl.split("/").pop()!;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("button", { name: "Who can find this Creative Room: Public. Change" })).toBeVisible();
    // A Room others can find opens on its topics; the owner doesn't join or leave.
    const tabs = page.getByRole("navigation", { name: "Creative Room sections" });
    await expect(tabs.getByRole("link").first()).toHaveText("Topics");
    await expect(tabs.getByRole("link", { name: "Topics" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: /^Join$|Leave this Creative Room/ })).toHaveCount(0);

    // Someone else finds it by interest and looks before joining. Older community links lead to the same place.
    const { page: b } = await openContext("B");
    await newCreator(b);
    await b.goto(`/pulse?filter=communities&q=${encodeURIComponent(tag)}`);
    await expect(b).toHaveURL(/\/rooms\?q=/);
    await b.getByRole("link", { name }).click();
    await expect(b).toHaveURL(roomUrl);
    await expect(b.getByText("Public Creative Room")).toBeVisible();
    // From outside: its topics and members, never its work, tasks, chat or rights.
    await expect(b.getByRole("navigation", { name: "Creative Room" }).getByRole("link")).toHaveText(["Topics", "Members"]);
    await b.goto(`${roomUrl}?tab=rights`);
    await expect(b.getByRole("navigation", { name: "Creative Room" }).getByRole("link")).toHaveText(["Topics", "Members"]);
    await b.goto(`${roomUrl}?tab=members`);
    await expect(b.getByRole("list", { name: "Members" })).toContainText("Owner");
    await b.goto(roomUrl);
    await b.getByRole("button", { name: "Join", exact: true }).click();
    await expect(b.getByRole("button", { name: "Start a topic" })).toBeVisible();
    // It's now among their Creative Rooms, reached from Home.
    await b.goto("/");
    await b.getByRole("navigation", { name: "Your captures, Scrapbook, Creations and Creative Rooms" }).getByRole("link", { name: /Creative Rooms/ }).click();
    await b.getByRole("list", { name: "Your Creative Rooms" }).getByRole("link", { name: new RegExp(tag) }).click();
    await expect(b).toHaveURL(roomUrl);

    // A member starts a topic; it opens with the Room named above it.
    await b.getByRole("button", { name: "Start a topic" }).click();
    const topicSheet = b.getByRole("dialog", { name: "Start a topic" });
    await topicSheet.getByLabel("Topic").fill(`Reading aloud changes the line breaks ${tag}`);
    await topicSheet.getByLabel("First post").fill("When I read it out, the breaks move.");
    await topicSheet.getByRole("button", { name: "Start the topic" }).click();
    await expect(b).toHaveURL(/\/pulse\/conversations\/[0-9a-f-]{36}$/);
    const topicUrl = b.url();
    await expect(b.getByRole("link", { name: `In ${name}` })).toBeVisible();

    // The owner sees it and replies.
    await page.goto(roomUrl);
    await page.getByRole("list", { name: "Topics" }).getByRole("link", { name: new RegExp(`Reading aloud changes the line breaks ${tag}`) }).click();
    await page.getByLabel("Your reply").fill("I trust the page, then the breath.");
    await page.getByRole("button", { name: "Reply" }).click();
    await expect(page.getByRole("region", { name: "Replies" })).toContainText("then the breath");
    await expect(page.getByText(/likes?|followers|trending|karma/i)).toHaveCount(0);

    // Back among their Rooms, the member sees what was said and that it's new; reading it clears the mark.
    await b.goto("/rooms");
    const latest = b.getByRole("region", { name: "Latest in your Rooms" });
    await expect(latest.getByRole("link", { name: /Reading aloud changes the line breaks/ })).toContainText("I trust the page, then the breath.");
    await expect(latest.getByText("New", { exact: true })).toBeVisible();
    await expect(b.getByRole("list", { name: "Your Creative Rooms" }).getByRole("link", { name: new RegExp(tag) })).toContainText("New posts");
    const read = b.waitForResponse((r) => r.url().endsWith("/read") && r.ok());
    await latest.getByRole("link", { name: /Reading aloud changes the line breaks/ }).click();
    await read;
    await b.goto("/rooms");
    await expect(latest).toBeVisible();
    await expect(latest.getByText("New", { exact: true })).toHaveCount(0);

    // Only members add anything: after leaving, the topic offers Join instead of a reply box, and the API refuses.
    await b.goto(roomUrl);
    await b.getByRole("button", { name: "Leave this Creative Room" }).click();
    await b.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
    await expect(b.getByRole("button", { name: "Join", exact: true })).toBeVisible();
    await b.goto(topicUrl);
    await expect(b.getByText(`Join ${name} to reply.`)).toBeVisible();
    await expect(b.getByLabel("Your reply")).toHaveCount(0);
    const topicId = topicUrl.split("/").pop()!;
    expect((await b.request.post(`/api/v1/open-conversations/${topicId}/replies`, { data: { body: "Still here?" } })).ok()).toBe(false);
    expect((await b.request.post(`/api/v1/communities/${id}/topics`, { data: { title: "Sneaking a topic in" } })).ok()).toBe(false);
    await b.getByRole("button", { name: "Join", exact: true }).click();
    await expect(b.getByLabel("Your reply")).toBeVisible();

    // The owner takes the topic out of the Room; it stays with its author.
    await page.goto(roomUrl);
    await page.getByRole("button", { name: new RegExp(`More for “Reading aloud changes the line breaks ${tag}”`) }).click();
    await page.getByRole("menuitem", { name: "Remove from the Creative Room" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("No topics yet")).toBeVisible();
    await b.goto(topicUrl);
    await expect(b.getByRole("heading", { level: 1 })).toContainText("Reading aloud");

    // Unlisted: no longer listed or searchable, but its link still works.
    await page.goto(roomUrl);
    await page.getByRole("button", { name: /Who can find this Creative Room/ }).click();
    const privacy = page.getByRole("dialog", { name: "Who can find this Creative Room" });
    await privacy.getByRole("radio", { name: /Unlisted/ }).check();
    await privacy.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: /Who can find this Creative Room: Unlisted/ })).toBeVisible();
    // Its members still find it among their Rooms.
    await b.goto("/rooms");
    await expect(b.getByRole("list", { name: "Your Creative Rooms" }).getByRole("link", { name: new RegExp(tag) })).toContainText("Unlisted");
    const { page: c } = await openContext("C");
    await newCreator(c);
    await c.goto(`/rooms?q=${tag}`);
    await expect(c.getByText("No Creative Room matches that")).toBeVisible();
    await c.goto(`/communities/${id}?view=members`);
    await expect(c).toHaveURL(`${roomUrl}?tab=members`);
    await expect(c.getByRole("heading", { level: 1 })).toHaveText(name);
  });

  test("a Room is Private until its owner opens it, and takes only the people it invites", async ({ page, creator, openContext }) => {
    void creator;
    const tag = uid();
    const { project } = (await (await page.request.post("/api/v1/projects", { data: { title: `Coastal Voices ${tag}`, brief: "Our film.", status: "active" } })).json()) as { project: { id: string } };
    const { page: b } = await openContext("B");
    await newCreator(b);
    expect((await b.request.get(`/api/v1/communities/${project.id}`)).status()).toBe(404);
    expect((await b.request.post(`/api/v1/communities/${project.id}/join`)).status()).toBe(404);
    await b.goto(`/rooms?q=${tag}`);
    await expect(b.getByText("No Creative Room matches that")).toBeVisible();
    for (const p of [`/rooms/${project.id}`, `/communities/${project.id}`]) {
      await b.goto(p);
      await expect(b.getByRole("heading", { name: "We couldn't find that" })).toBeVisible();
    }

    // Opening it says what others will see; closing without saving changes nothing.
    await page.goto(`/rooms/${project.id}`);
    await page.getByRole("button", { name: "Who can find this Creative Room: Private. Change" }).click();
    const dialog = page.getByRole("dialog", { name: "Who can find this Creative Room" });
    await dialog.getByRole("radio", { name: /Public/ }).check();
    await expect(dialog.getByRole("status")).toContainText("including the topics already here");
    await page.keyboard.press("Escape");
    expect((await b.request.get(`/api/v1/communities/${project.id}`)).status()).toBe(404);

    // Invited, they see its outside and answer the invitation on its own page; then they're in, topics included.
    const { crew } = (await (await page.request.post(`/api/v1/projects/${project.id}/crew`, { data: {} })).json()) as { crew: { id: string } };
    const bId = ((await (await b.request.get("/api/v1/creators/me")).json()) as { identity: { creator: { id: string } } }).identity.creator.id;
    expect((await page.request.post(`/api/v1/crews/${crew.id}/members`, { data: { creatorId: bId } })).ok()).toBeTruthy();
    await b.goto(`/rooms/${project.id}`);
    await expect(b.getByRole("heading", { level: 1 })).toHaveText(`Coastal Voices ${tag}`);
    await expect(b.getByText("Private Creative Room")).toBeVisible();
    await expect(b.getByRole("link", { name: "View invitation" })).toHaveAttribute("href", `/crews/${crew.id}`);
    expect((await b.request.post(`/api/v1/communities/${project.id}/join`)).ok()).toBe(true);
    await b.goto(`/rooms/${project.id}?tab=topics`);
    await expect(b.getByRole("button", { name: "Start a topic" })).toBeVisible();
  });

  test("a Room started from a conversation leaves the conversation open to everyone", async ({ page, creator, openContext }) => {
    void creator;
    const tag = uid();
    const { conversation } = (await (await page.request.post("/api/v1/open-conversations", { data: { title: `Who records harbours? ${tag}`, intent: "ask", visibility: "community" } })).json()) as { conversation: { id: string } };
    expect((await page.request.post(`/api/v1/open-conversations/${conversation.id}/start-creative-room`)).ok()).toBe(true);
    const { page: b } = await openContext("B");
    await newCreator(b);
    await b.goto(`/pulse/conversations/${conversation.id}`);
    await expect(b.getByRole("heading", { level: 1 })).toContainText(tag);
    await expect(b.getByLabel("Your reply")).toBeVisible();
  });

  test("every Room has a picture: its hosts choose it, a monogram otherwise", async ({ page, creator, openContext }) => {
    void creator;
    const tag = uid();
    const name = `Night Trains ${tag}`;
    const { project } = (await (await page.request.post("/api/v1/projects", { data: { title: name, privacy: "public" } })).json()) as { project: { id: string } };
    await page.goto(`/rooms/${project.id}`);
    const top = page.getByRole("region", { name });
    await expect(top.getByText("N", { exact: true })).toBeVisible();
    await page.locator("#community-avatar-file").setInputFiles({ name: "new.png", mimeType: "image/png", buffer: await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 120, g: 90, b: 200 } } }).png().toBuffer() });
    await expect(top.locator("img.rounded-full")).toHaveCount(1);

    // Others see it in the list and on the page, without the camera.
    const { page: b } = await openContext("B");
    await newCreator(b);
    await b.goto(`/rooms?q=${encodeURIComponent(tag)}`);
    await expect(b.getByRole("link", { name }).locator("img.rounded-full")).toHaveCount(1);
    await b.getByRole("link", { name }).click();
    await expect(b.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(b.getByRole("button", { name: "Change the Creative Room's picture" })).toHaveCount(0);
  });
});
