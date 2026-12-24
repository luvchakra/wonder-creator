import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rpc = vi.fn();
const due = vi.fn();
const attempt = vi.fn();
vi.mock("./supabase/service", () => ({ serviceClient: () => ({ rpc }) }));
vi.mock("@wonder/creator-studio", () => ({ duePublications: () => due(), attemptPublication: (_: unknown, id: string) => attempt(id) }));
const { publicationTimerAuthorized, sendDuePublications } = await import("./scheduled-publications");
const call = (authorization?: string) => ({ headers: new Headers(authorization ? { authorization } : {}) });

beforeEach(() => {
  rpc.mockReset();
  due.mockReset();
  attempt.mockReset();
});

describe("the publication timer's pass", () => {
  it("never asks the database about something that can't be a pass", async () => {
    for (const h of [undefined, "Bearer ", "Bearer nope", `Basic ${"a".repeat(64)}`]) expect(await publicationTimerAuthorized(call(h))).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("is accepted only when the database redeems it", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null }).mockResolvedValueOnce({ data: null, error: { code: "XX000" } });
    const h = `Bearer ${"a".repeat(64)}`;
    expect(await publicationTimerAuthorized(call(h))).toBe(true);
    expect(await publicationTimerAuthorized(call(h))).toBe(false);
    expect(await publicationTimerAuthorized(call(h))).toBe(false);
  });
});

describe("sending what is due", () => {
  it("carries on past one that fails", async () => {
    due.mockResolvedValue([{ id: "p1", creator_id: "c1" }, { id: "p2", creator_id: "c2" }]);
    attempt.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ id: "p2", status: "published" });
    expect(await sendDuePublications("https://app.example")).toEqual([{ id: "p2", status: "published" }]);
  });
});
