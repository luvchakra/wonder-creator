import { AUTONOMY_DOMAINS, clampLevel, decideAutonomy, type AutonomyDomain, type AutonomyLevel } from "@wonder/creator-identity";
import type { Db } from "@wonder/db";
import { describe, expect, it } from "vitest";
import { authorizeTool, claimProposal, editProposal, resolveProposal, TOOLS, type ToolName } from "./governance";

const LEVELS: AutonomyLevel[] = ["never", "observe", "suggest", "draft", "execute_with_approval", "auto_execute"];
const tools = Object.entries(TOOLS) as Array<[ToolName, (typeof TOOLS)[ToolName]]>;

describe("what CreativeMind may do alone", () => {
  it("rights, commerce and deletion never run by themselves, whatever the creator chose", () => {
    const guarded = tools.filter(([, t]) => ["rights", "commerce", "destructive_actions"].includes(t.domain));
    expect(guarded.map(([n]) => n).sort()).toEqual(["change_rights", "commerce", "delete"]);
    for (const [, t] of guarded) for (const level of LEVELS) expect(decideAutonomy(t.domain, level, t.action).outcome).not.toBe("allowed");
  });
  it("Never means never, for every tool", () => {
    for (const [, t] of tools) expect(decideAutonomy(t.domain, "never", t.action).outcome).toBe("denied");
  });
  it("lowering a level never allows more", () => {
    const freedom = { denied: 0, needs_approval: 1, allowed: 2 };
    for (const { domain } of AUTONOMY_DOMAINS)
      for (const action of ["analyze", "suggest", "draft", "execute"] as const) {
        const got = LEVELS.map((l) => freedom[decideAutonomy(domain, l, action).outcome]);
        expect(got, `${domain} ${action}`).toEqual([...got].sort((a, b) => a - b));
      }
  });
  it("a level nobody has heard of is refused, not allowed", () => {
    for (const bad of ["", "AUTO_EXECUTE", "always", undefined, null]) for (const action of ["analyze", "suggest", "draft", "execute"] as const) expect(decideAutonomy("research", bad as AutonomyLevel, action).outcome).toBe("denied");
  });
  it("the ceiling only lowers", () => {
    for (const { domain } of AUTONOMY_DOMAINS) for (const l of LEVELS) expect(LEVELS.indexOf(clampLevel(domain as AutonomyDomain, l))).toBeLessThanOrEqual(LEVELS.indexOf(l));
  });
});

/** Just enough of a database: one proposal, whose status moves only when the filter matches, as in Postgres. */
function proposals(row: Record<string, unknown>) {
  const inserted: Array<{ table: string; row: Record<string, unknown> }> = [];
  const db = {
    from: (table: string) => {
      const q = { patch: null as Record<string, unknown> | null, tests: [] as Array<() => boolean> };
      const ok = () => q.tests.every((t) => t()); // checked when the statement runs, as a database does
      const result = () => {
        if (table !== "ai_proposals") return { data: [], error: null };
        if (q.patch) {
          if (!ok()) return { data: [], error: null };
          Object.assign(row, q.patch);
        }
        return { data: [{ ...row }], error: null };
      };
      const api: Record<string, unknown> = {
        select: () => api,
        eq: (k: string, v: unknown) => (q.tests.push(() => row[k] === v), api),
        in: (k: string, v: unknown[]) => (q.tests.push(() => v.includes(row[k])), api),
        update: (p: Record<string, unknown>) => ((q.patch = p), api),
        insert: (r: Record<string, unknown>) => (inserted.push({ table, row: r }), { select: () => ({ single: async () => ({ data: { id: "new", ...r }, error: null }) }), then: (f: (v: unknown) => unknown) => f({ data: null, error: null }) }),
        maybeSingle: async () => ({ data: ok() ? { ...row } : null, error: null }),
        then: (f: (v: unknown) => unknown) => Promise.resolve(result()).then(f),
      };
      return api;
    },
    rpc: async () => ({ data: null, error: null }),
  };
  return { db: db as unknown as Db, inserted };
}
const pending = (over = {}) => ({ id: "p1", status: "pending", expires_at: new Date(Date.now() + 60_000).toISOString(), action: "create_artifact", domain: "creative_generation", payload: { artifactType: "poem", instruction: "old", materialIds: ["m1"] }, understood: "u", plan: "p", impact: "i", ...over });

describe("approving a proposal", () => {
  it("many approvals at once: it is claimed exactly once", async () => {
    const { db } = proposals(pending());
    const all = await Promise.allSettled(Array.from({ length: 10 }, () => claimProposal(db, "p1")));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of all) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "conflict" });
  });
  it("an expired one can't be approved, and is marked so", async () => {
    const row = pending({ expires_at: new Date(Date.now() - 1).toISOString() });
    await expect(claimProposal(proposals(row).db, "p1")).rejects.toThrow("expired");
    expect(row.status).toBe("expired");
  });
  it.each(["approved", "executed", "failed", "rejected", "cancelled", "expired"])("one already %s can't be approved again", async (status) => {
    await expect(claimProposal(proposals(pending({ status })).db, "p1")).rejects.toMatchObject({ code: "conflict" });
  });
  it("an approved one can't be declined afterwards, nor a declined one carried out", async () => {
    await expect(resolveProposal(proposals(pending({ status: "approved" })).db, "p1", "rejected")).rejects.toMatchObject({ code: "conflict" });
    await expect(resolveProposal(proposals(pending({ status: "rejected" })).db, "p1", "executed")).rejects.toMatchObject({ code: "conflict" });
  });
  it("editing makes a new proposal with only the two editable things changed, and closes the old one", async () => {
    const row = pending();
    const p = proposals(row);
    await editProposal(p.db, "c1", "p1", { instruction: "  new  ", artifactType: "lyrics", materialIds: ["stolen"] } as never);
    const made = p.inserted.find((i) => i.table === "ai_proposals")!.row;
    expect(made).toMatchObject({ creator_id: "c1", action: "create_artifact", supersedes: "p1", payload: { artifactType: "lyrics", instruction: "new", materialIds: ["m1"] } });
    expect(row.status).toBe("cancelled");
  });
  it("a proposal to publish or delete can't be edited, and an unknown kind of Creation is refused", async () => {
    for (const action of ["publish", "delete", "commerce", "change_rights"]) await expect(editProposal(proposals(pending({ action })).db, "c1", "p1", { instruction: "x" })).rejects.toMatchObject({ code: "validation" });
    await expect(editProposal(proposals(pending()).db, "c1", "p1", { artifactType: "__proto__" })).rejects.toMatchObject({ code: "validation" });
  });
});

describe("asking to use a tool", () => {
  it("a refusal to record the decision stops the action", async () => {
    const db = {
      from: (t: string) => (t === "ai_tool_calls" ? { insert: async () => ({ error: { code: "42501" } }) } : { select: () => ({ eq: async () => ({ data: [{ domain: "research", level: "auto_execute" }], error: null }) }) }),
    } as unknown as Db;
    await expect(authorizeTool(db, "c1", "research", null)).rejects.toMatchObject({ code: "forbidden" });
  });
});
