import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const world = { email: null as string | null, rows: [] as Array<{ name: string; enabled: boolean; enabled_for_admins: boolean | null }> };
vi.mock("./supabase/server", () => ({ createClient: async () => ({ auth: { getClaims: async () => ({ data: world.email ? { claims: { email: world.email } } : null }) } }) }));
vi.mock("./supabase/service", () => ({ serviceConfigured: () => true, serviceClient: () => ({ from: () => ({ select: () => ({ limit: async () => ({ data: world.rows, error: null }) }) }) }) }));

import { flagOn, flagsFor, switchableFeatures } from "./features";

describe("switches for administrators and for users (docs/feature-flags.md)", () => {
  beforeEach(async () => {
    vi.stubEnv("WONDERCREATOR_PLATFORM_ADMIN_EMAILS", "admin@example.com");
    vi.stubEnv("WONDERCREATOR_OPTIONAL_FEATURES", "");
    world.email = null;
    world.rows = [
      { name: "books_enabled", enabled: false, enabled_for_admins: true },
      { name: "dejavu_enabled", enabled: true, enabled_for_admins: false },
      { name: "soundtrack_enabled", enabled: true, enabled_for_admins: null },
    ];
    await switchableFeatures(); // reads the switches afresh
  });
  afterEach(() => void vi.unstubAllEnvs());

  it("answers for whoever is signed in", async () => {
    world.email = "admin@example.com";
    expect([await flagOn("books_enabled"), await flagOn("dejavu_enabled")]).toEqual([true, false]);
    for (const email of [null, "someone@example.com"]) {
      world.email = email;
      expect([await flagOn("books_enabled"), await flagOn("dejavu_enabled")], String(email)).toEqual([false, true]);
    }
  });

  it("answers for users whoever is looking, when asked for users", async () => {
    world.email = "admin@example.com";
    expect((await flagsFor("users")).books_enabled).toBe(false);
  });

  it("follows the users' switch where administrators have none, and the default where nothing is saved", async () => {
    expect((await flagsFor("admins")).soundtrack_enabled).toBe(true);
    for (const a of ["admins", "users"] as const) {
      expect((await flagsFor(a)).photo_album_enabled).toBe(false);
      expect((await flagsFor(a)).video_books_enabled).toBe(true);
    }
  });
});
