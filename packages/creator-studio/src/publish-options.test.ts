import { describe, expect, it } from "vitest";
import { DEFAULT_OVERLAY, DEFAULT_TRANSFORM } from "./carousel";
import { creationStanding, descriptorFor, experiencesFor, manifestFor, slugify, withoutObjects, type PublishedSnapshot } from "./publish-options";

const snap = (over: Partial<PublishedSnapshot> = {}): PublishedSnapshot => ({ title: "T", description: null, typeLabel: "Poem", artifactType: "poem", versionNumber: 1, content: "", ...over });

describe("CreatorPublish experiences (§4–5)", () => {
  it("infers the experience from the type, and offers only what the work can honestly be", () => {
    expect(experiencesFor("poem", snap({ content: "line" }))).toEqual(["read"]);
    const slides = [{ objectId: null, text: "a", overlay: DEFAULT_OVERLAY, transform: DEFAULT_TRANSFORM }];
    expect(experiencesFor("carousel", snap({ content: "a", slides }))[0]).toBe("swipe");
    // A photo essay of words and pictures is a Journey; one shaped on the Images page (pictures) is viewed, pictures first.
    expect(experiencesFor("photo_essay", snap({ content: "p", blocks: [{ kind: "image", objectId: "o", alt: "" }, { kind: "text", text: "p" }], images: [{ objectId: "o", alt: "" }] }))[0]).toBe("journey");
    const shaped = { objectId: "o", caption: "", edits: { aspect: "4:5" as const, zoom: 1, focalX: 0.5, focalY: 0.5, filter: "none" as const, brightness: 1, contrast: 1, blurBehind: false, frame: "none" as const }, words: { ...DEFAULT_OVERLAY, enabled: false } };
    expect(experiencesFor("photo_essay", snap({ content: "p", blocks: [{ kind: "image", objectId: "o", alt: "" }], images: [{ objectId: "o", alt: "" }], pictures: [shaped] }))[0]).toBe("view");
    expect(experiencesFor("short_film", snap({ media: { kind: "video", objectId: "v", title: "t", durationSeconds: 272 } }))[0]).toBe("watch");
    // A short film with no film yet is read as its words.
    expect(experiencesFor("short_film", snap({ content: "treatment" }))).toEqual(["read"]);
    expect(experiencesFor("spoken_word", snap({ content: "w", media: { kind: "audio", objectId: "a", title: "t" } }))[0]).toBe("listen");
    // A Presentation is viewed as its slides, and says how many.
    const deck = { theme: "paper" as const, slides: [{ title: "Hello", body: "", objectId: null }, { title: "Why", body: "- a", objectId: "o" }] };
    expect(experiencesFor("presentation", snap({ content: "## Hello", deck }))[0]).toBe("view");
    expect(descriptorFor("presentation", "view", snap({ content: "## Hello", deck }))).toBe("Presentation · 2 slides");
  });

  it("describes a work the way its card should (§17)", () => {
    const slides = Array.from({ length: 5 }, () => ({ objectId: null, text: "a", overlay: DEFAULT_OVERLAY, transform: DEFAULT_TRANSFORM }));
    expect(descriptorFor("carousel", "swipe", snap({ slides }))).toBe("Visual story · 5 slides");
    expect(descriptorFor("spoken_word", "listen", snap({ media: { kind: "audio", objectId: "a", title: "t", durationSeconds: 134 } }))).toBe("Spoken Word · 2:14");
    expect(descriptorFor("poem", "read", snap({ content: "short" }))).toBe("Poem");
  });

  it("keeps a chosen experience only if it fits, and picks the experience's first treatment otherwise", () => {
    const s = snap({ content: "words", images: [{ objectId: "o", alt: "" }] });
    expect(manifestFor("essay", s, { experience: "watch" }).experience).toBe("read");
    expect(manifestFor("essay", s, { experience: "view", treatment: "museum" })).toMatchObject({ experience: "view", treatment: "museum", allowZoom: true });
    expect(manifestFor("poem", snap({ content: "gone" }), { treatment: "nonsense" })).toMatchObject({ poem: true, treatment: "page", theme: "paper" });
    expect(manifestFor("short_film", snap({ media: { kind: "video", objectId: "v", title: "t" } }), {}).theme).toBe("cinematic");
  });

  it("makes stable, URL-safe addresses", () => {
    expect(slugify("A Life in Moments!")).toBe("a-life-in-moments");
    expect(slugify("Café · Nuit")).toBe("cafe-nuit");
    expect(slugify("चाँद अमावस")).toBe("work");
  });
});

describe("taking a file off a published page", () => {
  const over = { overlay: DEFAULT_OVERLAY, transform: DEFAULT_TRANSFORM };
  const full = snap({
    content: "words",
    coverObjectId: "gone",
    look: "cover",
    slides: [{ objectId: "gone", text: "says something", ...over }, { objectId: "gone", text: " ", ...over }, { objectId: "y", text: "", ...over }, { objectId: null, text: "", ...over }],
    images: [{ objectId: "gone", alt: "" }, { objectId: "y", alt: "" }],
    media: { kind: "video", objectId: "y", title: "t", posterObjectId: "gone" },
    voice: { objectId: "gone" },
    deck: { theme: "paper", slides: [{ title: "Hello", body: "", objectId: "gone" }, { title: "", body: "", objectId: "gone" }] },
    blocks: [{ kind: "text", text: "p" }, { kind: "image", objectId: "gone", alt: "" }, { kind: "video", objectId: "y", title: "f", posterObjectId: "gone" }],
  });

  it("removes it from everywhere it shows and leaves the rest", () => {
    const { snapshot: s, empty } = withoutObjects(full, ["gone"]);
    expect(JSON.stringify(s)).not.toContain('"gone"');
    expect(empty).toBe(false);
    expect(s).toMatchObject({ content: "words", coverObjectId: null, look: "paper", images: [{ objectId: "y" }], media: { objectId: "y", posterObjectId: null }, voice: null });
    expect(s.slides?.map((x) => [x.objectId, x.text])).toEqual([[null, "says something"], ["y", ""], [null, ""]]);
    expect(s.deck?.slides.map((x) => x.title)).toEqual(["Hello"]);
    expect(s.blocks?.map((b) => b.kind)).toEqual(["text", "video"]);
    // The published snapshot itself never changes.
    expect(full.coverObjectId).toBe("gone");
  });

  it("says when nothing is left to show", () => {
    expect(withoutObjects(snap({ images: [{ objectId: "gone", alt: "" }], coverObjectId: "gone" }), ["gone"]).empty).toBe(true);
    expect(withoutObjects(snap({ media: { kind: "audio", objectId: "gone", title: "t" } }), ["gone"]).empty).toBe(true);
    expect(withoutObjects(snap({ images: [{ objectId: "y", alt: "" }] }), ["gone"]).empty).toBe(false);
  });
});

describe("creationStanding", () => {
  const draft = { status: "draft", privacy: "creator_private" };
  it("a live page decides, whatever the working copy says", () => {
    expect(creationStanding(draft, { visibility: "public", path: "/p/a/b" })).toEqual({ published: true, audience: "Public" });
    expect(creationStanding(draft, { visibility: "unlisted", path: "/p/a/b" })).toEqual({ published: true, audience: "Anyone with the link" });
    // Archiving doesn't close the page, so it never reads as private.
    expect(creationStanding({ ...draft, status: "archived" }, { visibility: "public", path: "/p/a/b" })).toEqual({ published: false, audience: "Public" });
  });
  it("without one, only finished work set to public is public", () => {
    expect(creationStanding(draft, null)).toEqual({ published: false, audience: "Private" });
    expect(creationStanding({ status: "draft", privacy: "public" }, null).audience).toBe("Private");
    expect(creationStanding({ status: "final", privacy: "public" }, null).audience).toBe("Public");
    expect(creationStanding(draft, null, false).audience).toBe("Shared"); // someone on the piece is looking at it
  });
});
