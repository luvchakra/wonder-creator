import { describe, expect, it } from "vitest";
import { ownOrigin } from "./own-origin";

describe("ownOrigin", () => {
  it("comes from configuration only", () => {
    expect(ownOrigin({})).toBeNull();
    expect(ownOrigin({ WONDERCREATOR_APP_ORIGIN: "https://app.example.com/some/path" })).toBe("https://app.example.com");
    expect(ownOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "wonder.example.app" })).toBe("https://wonder.example.app");
    expect(ownOrigin({ WONDERCREATOR_APP_ORIGIN: "https://a.example", VERCEL_PROJECT_PRODUCTION_URL: "b.example" })).toBe("https://a.example");
  });

  it("allows plain http only on localhost, and refuses anything malformed", () => {
    expect(ownOrigin({ WONDERCREATOR_APP_ORIGIN: "http://localhost:3000" })).toBe("http://localhost:3000");
    expect(ownOrigin({ WONDERCREATOR_APP_ORIGIN: "http://app.example.com" })).toBeNull();
    expect(ownOrigin({ WONDERCREATOR_APP_ORIGIN: "not a url" })).toBeNull();
    expect(ownOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "evil.example/path?x" })).toBeNull();
    expect(ownOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "user@evil.example" })).toBeNull();
  });
});
