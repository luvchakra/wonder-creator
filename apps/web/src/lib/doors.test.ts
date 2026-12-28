import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canJoin, doorClosed, SIGN_IN_CLOSED } from "./doors";

describe("closed doors", () => {
  it("knows the auth server's own words for them, and nothing else", () => {
    const sql = readFileSync(join(__dirname, "../../../../supabase/migrations/20261228000132_sign_in_doors.sql"), "utf8");
    const said = [...sql.matchAll(/'message', '([^']+)'/g)].map((m) => m[1]!);
    expect(said).toHaveLength(2);
    expect(said).toContain(SIGN_IN_CLOSED);
    for (const s of said) expect(doorClosed(s), s).toBe(true);
    for (const s of ["Invalid login credentials", "Coming soon", "", null, undefined]) expect(doorClosed(s)).toBe(false);
  });

  it("lets nobody join while sign-in is closed", () => {
    expect(canJoin({ sign_in: false, sign_up: true })).toBe(false);
    expect(canJoin({ sign_in: true, sign_up: true })).toBe(true);
  });
});
