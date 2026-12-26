import "server-only";
import { DomainError, log } from "@wonder/core";
import { cache } from "react";
import { auditAdmin } from "./admin-audit";
import { serviceClient, serviceConfigured } from "./supabase/service";
import { isPlatformAdminEmail, platformAdminEmail } from "./platform-admin";
import { createClient } from "./supabase/server";
import { FEATURE_SWITCHES, isSwitchable, type SwitchState } from "./feature-switches";
import { FLAGS, flagsForStage, ROLLOUT_STAGES, type Flag, type Flags, type RolloutStage } from "./flags";

/**
 * Feature flags for work that isn't ready for everyone yet. Off unless the environment turns it on.
 * CreatorMarket (P1-18) stays off until the licensing/transaction path is production-ready (plan §39).
 *
 * The five-phase program rolls out by stage (Phase 05 §20): `WONDERCREATOR_ROLLOUT_STAGE` = A | B | C | D | E (default
 * E: everything shipped is on), and any single flag can be forced with `WONDERCREATOR_FLAG_<NAME>=on|off`
 * (e.g. `WONDERCREATOR_FLAG_ASK_COMMUNITY_ENABLED=off`). Read on every request, so a change needs no rebuild.
 *
 * Optional features (docs/feature-flags.md) are off by default. A platform administrator's switch, kept in
 * `feature_flags`, one for administrators and one for everyone else, wins over the environment; `WONDERCREATOR_OPTIONAL_FEATURES=on` starts them all on (development and
 * the end-to-end tests).
 */
export const features = {
  market: () => process.env.WONDERCREATOR_FEATURE_MARKET === "on",
};

export function rolloutStage(): RolloutStage {
  const s = (process.env.WONDERCREATOR_ROLLOUT_STAGE ?? "E").trim().toUpperCase();
  return (ROLLOUT_STAGES as readonly string[]).includes(s) ? (s as RolloutStage) : "E";
}

/** Who a switch is for: platform administrators, or everyone else (docs/feature-flags.md). */
export type Audience = "admins" | "users";
export const audienceOf = (email: string | null | undefined): Audience => (isPlatformAdminEmail(email) ? "admins" : "users");

type Switches = Record<Audience, Partial<Record<Flag, boolean>>>;
const TTL_MS = 30_000;
/** Kept on `globalThis`: pages and route handlers are bundled apart, and a switch must reach both at once. */
const memory = ((globalThis as { __wonderSwitches?: { lastRead: Switches; cached: { value: Promise<Switches>; until: number } | null } }).__wonderSwitches ??= { lastRead: { admins: {}, users: {} }, cached: null });

async function readSwitches(): Promise<Switches> {
  if (!serviceConfigured()) return { admins: {}, users: {} };
  const { data, error } = await serviceClient().from("feature_flags").select("name, enabled, enabled_for_admins").limit(100);
  if (error) {
    // Unreadable isn't "nothing switched on": carry on with what was last known.
    log("warn", "feature_flags.unreadable", { code: error.code ?? "unknown" });
    return memory.lastRead;
  }
  const rows = (data ?? []).filter((r) => isSwitchable(r.name));
  return (memory.lastRead = {
    admins: Object.fromEntries(rows.map((r) => [r.name, r.enabled_for_admins ?? r.enabled])),
    users: Object.fromEntries(rows.map((r) => [r.name, r.enabled])),
  });
}

/** What administrators switched, remembered on this instance for half a minute (each read is a database round trip). */
function switches(): Promise<Switches> {
  if (!memory.cached || memory.cached.until <= Date.now()) memory.cached = { value: readSwitches().catch(() => memory.lastRead), until: Date.now() + TTL_MS };
  return memory.cached.value;
}

/**
 * What is on for one audience. Use `"users"` for anything not made for the person signed in: public pages, pages built
 * ahead of time and background work.
 */
export async function flagsFor(audience: Audience): Promise<Flags> {
  const overrides: Partial<Record<Flag, boolean>> = {};
  for (const f of FLAGS) {
    const v = process.env[`WONDERCREATOR_FLAG_${f.toUpperCase()}`]?.trim().toLowerCase();
    if (v === "on" || v === "true") overrides[f] = true;
    else if (v === "off" || v === "false") overrides[f] = false;
  }
  return flagsForStage(rolloutStage(), { ...overrides, ...(await switches())[audience] }, process.env.WONDERCREATOR_OPTIONAL_FEATURES?.trim().toLowerCase() === "on");
}

/** The signed-in person's audience, from their verified session; once per page. */
const viewer = cache(async (): Promise<Audience> => {
  const db = await createClient();
  return (await platformAdminEmail(db)) ? "admins" : "users";
});

/** What is on for the person signed in. It reads their session, so never call it from a page built ahead of time. */
export async function flags(): Promise<Flags> {
  return flagsFor(await viewer());
}

export const flagOn = async (f: Flag): Promise<boolean> => (await flags())[f];

/** Every switchable feature as it is now for both audiences, read afresh (Platform admin). */
export async function switchableFeatures(): Promise<SwitchState[]> {
  memory.cached = null;
  const [admins, users] = await Promise.all([flagsFor("admins"), flagsFor("users")]);
  return FEATURE_SWITCHES.map(({ name }) => ({ name, admins: admins[name], users: users[name] }));
}

/** Moves one switch, for one audience; the other stays as it is. The caller has checked for a platform administrator. */
export async function switchFeature(adminCreatorId: string, name: Flag, audience: Audience, enabled: boolean): Promise<void> {
  const service = serviceClient();
  const now = (await switchableFeatures()).find((f) => f.name === name)!;
  const next = { ...now, [audience]: enabled };
  // Only the column that was switched changes on a saved row, so two switches moved at once can't undo each other.
  const change = { ...(audience === "admins" ? { enabled_for_admins: enabled } : { enabled }), updated_by: adminCreatorId, updated_at: new Date().toISOString() };
  const made = await service.from("feature_flags").upsert({ name, enabled: next.users, enabled_for_admins: next.admins, updated_by: adminCreatorId }, { onConflict: "name", ignoreDuplicates: true });
  const { error } = made.error ? made : await service.from("feature_flags").update(change).eq("name", name);
  memory.cached = null;
  if (error) {
    log("error", "feature_flags.save_failed", { name, code: error.code ?? "unknown" });
    throw new DomainError("provider_unavailable", "It couldn't be saved. Please try again.");
  }
  await auditAdmin(service, adminCreatorId, "admin.feature_switched", "feature_flag", null, { feature: name, audience, enabled });
}

/** For routes behind a flag: while it's off, the route doesn't exist. */
export function requireFeature(on: boolean) {
  if (!on) throw new DomainError("not_found", "That isn't available.");
}
