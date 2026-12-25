import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let key: string | undefined = "k";
vi.mock("./platform-connections", () => ({ platformEnv: async () => ({ WONDERCREATOR_YOUTUBE_API_KEY: key }) }));
const { youtubePlayback } = await import("./youtube");

const answer = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => {
  vi.unstubAllGlobals();
  key = "k";
});

describe("youtubePlayback", () => {
  it("plays here only when YouTube says the video isn't made for children", async () => {
    answer({ items: [{ status: { madeForKids: false } }] });
    expect(await youtubePlayback("dQw4w9WgXcQ")).toBe("here");
    answer({ items: [{ status: { madeForKids: true } }] });
    expect(await youtubePlayback("dQw4w9WgXcQ")).toBe("children");
  });

  it("doesn't embed what it couldn't check", async () => {
    answer({ items: [] });
    expect(await youtubePlayback("dQw4w9WgXcQ")).toBe("unchecked");
    answer({}, 403);
    expect(await youtubePlayback("dQw4w9WgXcQ")).toBe("unchecked");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await youtubePlayback("dQw4w9WgXcQ")).toBe("unchecked");
    key = undefined;
    answer({ items: [{ status: { madeForKids: false } }] });
    expect(await youtubePlayback("dQw4w9WgXcQ")).toBe("unchecked");
    expect(fetch).not.toHaveBeenCalled();
  });
});
