import { describe, expect, it } from "vitest";
import { extractPage, parseYouTubeId, splitLinks } from "./links";
import { canTransition, stepIndex } from "./states";

describe("parseYouTubeId", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=10", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (url, id) => expect(parseYouTubeId(url)).toBe(id));
  it("rejects look-alikes", () => {
    expect(parseYouTubeId("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYouTubeId("https://www.youtube.com/watch?v=short")).toBeNull();
  });
});

describe("splitLinks", () => {
  it("pulls out multiple URLs and keeps the note", () => {
    const r = splitLinks("Some refs: https://a.example/x, https://b.example/y. And my thought.");
    expect(r.urls).toEqual(["https://a.example/x", "https://b.example/y"]);
    expect(r.hasWords).toBe(true);
  });
  it("says when there is nothing but links", () => {
    expect(splitLinks("https://a.example/x\n(https://b.example/y).").hasWords).toBe(false);
    expect(splitLinks("यह https://a.example/x").hasWords).toBe(true);
  });
  it("keeps a bracket or apostrophe that belongs to the link, not the sentence's", () => {
    expect(splitLinks("https://en.wikipedia.org/wiki/Tide_(band)").urls).toEqual(["https://en.wikipedia.org/wiki/Tide_(band)"]);
    expect(splitLinks("(see https://en.wikipedia.org/wiki/Tide_(band)).").urls).toEqual(["https://en.wikipedia.org/wiki/Tide_(band)"]);
    expect(splitLinks("[here](https://a.example/x) and 'https://a.example/y'").urls).toEqual(["https://a.example/x", "https://a.example/y"]);
    expect(splitLinks("https://a.example/Rubik's_Cube").urls).toEqual(["https://a.example/Rubik's_Cube"]);
  });
});

describe("extractPage", () => {
  it("reads metadata and text, ignoring scripts", () => {
    const html = `<html><head><title>Goa &amp; Light</title><meta property="og:description" content="Evening sea"><meta property="og:image" content="/img.jpg"><script>alert('x')</script></head><body><main><h1>Sunset</h1><p>Warm tones.</p></main></body></html>`;
    const p = extractPage(html, "https://example.com/post");
    expect(p.title).toBe("Goa & Light");
    expect(p.description).toBe("Evening sea");
    expect(p.image).toBe("https://example.com/img.jpg");
    expect(p.text).toContain("Warm tones.");
    expect(p.text).not.toContain("alert");
  });
  it("keeps apostrophes and quotes inside a title", () => {
    expect(extractPage(`<meta property="og:title" content="It's a wonderful tide">`, "https://e.com").title).toBe("It's a wonderful tide");
    expect(extractPage(`<meta property='og:title' content='The "last" tide'>`, "https://e.com").title).toBe('The "last" tide');
  });
  it("survives character numbers that don't exist, and decodes once", () => {
    expect(extractPage("<title>Tide &#99999999; &#xD800; &amp;lt; &#0;</title>", "https://e.com").title).toBe("Tide \ufffd \ufffd &lt; \ufffd");
  });
  it("drops javascript: image URLs", () => {
    expect(extractPage(`<meta property="og:image" content="javascript:alert(1)">`, "https://e.com").image).toBeNull();
  });
});

describe("intake states", () => {
  it("enforces transitions", () => {
    expect(canTransition("received", "validating")).toBe(true);
    expect(canTransition("quarantined", "ready")).toBe(false);
    expect(canTransition("failed", "extracting")).toBe(true);
    expect(stepIndex("understood")).toBe(3);
  });
});
