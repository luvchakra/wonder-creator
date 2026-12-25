import { describe, expect, it } from "vitest";
import { restCost, scriptsCost } from "./trend-costs";

describe("what Trend Kit's paid steps say", () => {
  it("says whose key pays for the scripts", () => {
    const own = scriptsCost({ source: "own_key", provider: "anthropic", chosenModel: false }, false);
    expect(own.paid).toBe(true);
    expect(own.lines).toHaveLength(1);
    expect(own.lines[0]).toMatch(/your own Anthropic AI key.*US\$0\.10 to US\$0\.50.*Anthropic bills you/);
    expect(scriptsCost({ source: "own_key", provider: "gemini", chosenModel: true }, false).lines[0]).toMatch(/Google.*depending on the model you chose/);

    const app = scriptsCost({ source: "platform", provider: "gemini", chosenModel: false }, false);
    expect(app.paid).toBe(true);
    expect(app.lines[0]).toMatch(/Wonder Creator's own AI.*you aren't charged/);
  });

  it("adds Reel 1 when it will be made, and it is paid even where the writing is free", () => {
    const offline = { source: "offline", provider: null, chosenModel: false } as const;
    expect(scriptsCost(offline, false).paid).toBe(false);
    expect(scriptsCost(offline, true).paid).toBe(true);
    expect(scriptsCost(offline, true).lines[1]).toMatch(/Reel 1/);
  });

  it("prices only what will really be made after the scripts", () => {
    expect(restCost({ video: false, thumbnails: false })).toEqual({ paid: false, lines: [] });
    expect(restCost({ video: false, thumbnails: true }).lines[0]).toMatch(/^Two pictures/);
    expect(restCost({ video: true, thumbnails: true }).lines[0]).toMatch(/videos.*thumbnails/);
    expect(restCost({ video: true, thumbnails: false }).lines[0]).not.toMatch(/thumbnails/);
  });
});
