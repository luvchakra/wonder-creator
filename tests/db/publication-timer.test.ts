import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanupTestCreators, createTestCreator, loose, type TestCreator } from "./helpers";

const admin = loose(adminClient());
let a: TestCreator;
beforeAll(async () => {
  a = await createTestCreator("pubTimer");
});
afterAll(cleanupTestCreators);

/** The database's timer for scheduled publications (migration …120). */
describe("publication timer", () => {
  it("only the server can say where the app lives or redeem a pass", async () => {
    expect((await loose(a.client).rpc("publication_timer_origin", { p_origin: "https://elsewhere.example" })).error).not.toBeNull();
    expect((await loose(a.client).rpc("publication_timer_redeem", { p_pass: "0".repeat(64) })).error).not.toBeNull();
  });

  it("refuses a pass it didn't send", async () => {
    const res = await admin.rpc("publication_timer_redeem", { p_pass: "0".repeat(64) });
    expect(res.error).toBeNull();
    expect(res.data).toBe(false);
  });

  it("takes a bare web address only", async () => {
    for (const origin of ["ftp://app.example", "https://app.example/path", "app.example"]) {
      expect((await admin.rpc("publication_timer_origin", { p_origin: origin })).error?.code, origin).toBe("23514");
    }
  });
});
