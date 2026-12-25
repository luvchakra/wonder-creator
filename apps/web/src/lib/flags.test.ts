import { describe, expect, it } from "vitest";
import { FEATURE_SWITCHES } from "./feature-switches";
import { apiFeature, flagsForStage, linkOn, OPTIONAL_FLAGS } from "./flags";

describe("rollout flags (Phase 05 §19–20)", () => {
  it("each stage turns on its own flags and every earlier one", () => {
    const a = flagsForStage("A", {}, true);
    expect(a.moments_enabled && a.dejavu_enabled && a.home_orchestration_enabled).toBe(true);
    expect(a.community_enabled || a.ask_community_enabled || a.semantic_connections_enabled).toBe(false);
    const c = flagsForStage("C");
    expect(c.community_enabled && c.ask_community_enabled && c.external_image_sources_enabled).toBe(true);
    expect(c.conversation_summaries_enabled).toBe(false);
    expect(Object.values(flagsForStage("E", {}, true)).every(Boolean)).toBe(true);
  });
  it("a single flag can be forced either way", () => {
    expect(flagsForStage("E", { ask_community_enabled: false }).ask_community_enabled).toBe(false);
    expect(flagsForStage("A", { semantic_connections_enabled: true }, true).semantic_connections_enabled).toBe(true);
  });
});

describe("optional features (docs/feature-flags.md)", () => {
  const off = flagsForStage("E");
  const on = flagsForStage("E", {}, true);

  it("are off until switched on, while everything else stays on", () => {
    for (const f of OPTIONAL_FLAGS) expect(off[f], f).toBe(false);
    for (const f of ["home_orchestration_enabled", "quick_capture_voice_enabled", "community_enabled", "communities_enabled", "moments_enabled", "video_books_enabled", "trends_enabled"] as const) expect(off[f], f).toBe(true);
    expect(flagsForStage("E", { books_enabled: true }).books_enabled).toBe(true);
  });

  it("take what depends on them along", () => {
    expect(off.semantic_connections_enabled || off.dejavu_ai_suggestions_enabled).toBe(false);
    expect(flagsForStage("E", { dejavu_enabled: true }).semantic_connections_enabled).toBe(true);
  });

  it("each have a switch in Platform admin, named once", () => {
    const names = FEATURE_SWITCHES.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const f of OPTIONAL_FLAGS) expect(names, f).toContain(f);
  });

  it("links to them only while they are on", () => {
    const off = flagsForStage("E", { trends_enabled: false, video_books_enabled: false });
    for (const href of ["/trends", "/trends/1", "/video-books", "/books?open=1", "/settings?section=kindle", "/dejavu/1", "/sources", "/creators/ana/album", "/publishing", "/creations/1/derivatives", "/campaigns", "/business"]) {
      expect(linkOn(off, href), href).toBe(false);
      expect(linkOn(on, href), href).toBe(true);
    }
    for (const href of ["/", "/materials", "/rooms", "/pulse", "/creations/1/publish", "/creators/ana", "/settings?section=privacy", "/booksellers"]) expect(linkOn(off, href), href).toBe(true);
  });

  it("closes their addresses in the API, but never a payment report or cancelling a post", () => {
    expect(apiFeature("/api/v1/trend-runs", "POST")).toBe("trends_enabled");
    expect(apiFeature("/api/v1/campaigns/1", "GET")).toBe("brand_work_enabled");
    expect(apiFeature("/api/v1/artifacts/1/publications", "POST")).toBe("destinations_enabled");
    expect(apiFeature("/api/v1/artifacts/1/licenses", "GET")).toBe("licensing_enabled");
    expect(apiFeature("/api/v1/artifacts/1/publications", "GET")).toBeNull();
    expect(apiFeature("/api/v1/publications/1", "DELETE")).toBeNull();
    expect(apiFeature("/api/v1/payments/webhooks/stripe", "POST")).toBeNull();
    expect(apiFeature("/api/v1/artifacts/1", "PATCH")).toBeNull();
  });
});
