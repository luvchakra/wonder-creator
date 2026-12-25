import "server-only";
import { DomainError, log } from "@wonder/core";
import { auditAdmin } from "./admin-audit";
import { serviceClient, serviceConfigured } from "./supabase/service";
import { FEATURE_SWITCHES, isSwitchable } from "./feature-switches";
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
 * `feature_flags`, wins over the environment; `WONDERCREATOR_OPTIONAL_FEATURES=on` starts them all on (development and
 * the end-to-end tests).
 */
export const features = {
  market: () => process.env.WONDERCREATOR_FEATURE_MARKET === "on",
};

export function rolloutStage(): RolloutStage {
  const s = (process.env.WONDERCREATOR_ROLLOUT_STAGE ?? "E").trim().toUpperCase();
  return (ROLLOUT_STAGES as readonly string[]).includes(s) ? (s as RolloutStage) : "E";
}

type Switches = Partial<Record<Flag, boolean>>;
const TTL_MS = 30_000;
/** Kept on `globalThis`: pages and route handlers are bundled apart, and a switch must reach both at once. */
const memory = ((globalThis as { __wonderSwitches?: { lastRead: Switches; cached: { value: Promise<Switches>; until: number } | null } }).__wonderSwitches ??= { lastRead: {}, cached: null });

async function readSwitches(): Promise<Switches> {
  if (!serviceConfigured()) return {};
  const { data, error } = await serviceClient().from("feature_flags").select("name, enabled").limit(100);
  if (error) {
    // Unreadable isn't "nothing switched on": carry on with what was last known.
    log("warn", "feature_flags.unreadable", { code: error.code ?? "unknown" });
    return memory.lastRead;
  }
  return (memory.lastRead = Object.fromEntries((data ?? []).filter((r) => isSwitchable(r.name)).map((r) => [r.name, r.enabled])));
}

/** What administrators switched, remembered on this instance for half a minute (each read is a database round trip). */
function switches(): Promise<Switches> {
  if (!memory.cached || memory.cached.until <= Date.now()) memory.cached = { value: readSwitches().catch(() => memory.lastRead), until: Date.now() + TTL_MS };
  return memory.cached.value;
}

export async function flags(): Promise<Flags> {
  const overrides: Partial<Record<Flag, boolean>> = {};
  for (const f of FLAGS) {
    const v = process.env[`WONDERCREATOR_FLAG_${f.toUpperCase()}`]?.trim().toLowerCase();
    if (v === "on" || v === "true") overrides[f] = true;
    else if (v === "off" || v === "false") overrides[f] = false;
  }
  return flagsForStage(rolloutStage(), { ...overrides, ...(await switches()) }, process.env.WONDERCREATOR_OPTIONAL_FEATURES?.trim().toLowerCase() === "on");
}

export const flagOn = async (f: Flag): Promise<boolean> => (await flags())[f];

/** Every switchable feature as it is now, read afresh (Platform admin). */
export async function switchableFeatures(): Promise<Array<{ name: Flag; enabled: boolean }>> {
  memory.cached = null;
  const all = await flags();
  return FEATURE_SWITCHES.map(({ name }) => ({ name, enabled: all[name] }));
}

/** Switches one for everyone. The caller has checked that this is a platform administrator. */
export async function switchFeature(adminCreatorId: string, name: Flag, enabled: boolean): Promise<void> {
  const service = serviceClient();
  const { error } = await service.from("feature_flags").upsert({ name, enabled, updated_by: adminCreatorId, updated_at: new Date().toISOString() });
  memory.cached = null;
  if (error) {
    log("error", "feature_flags.save_failed", { name, code: error.code ?? "unknown" });
    throw new DomainError("provider_unavailable", "It couldn't be saved. Please try again.");
  }
  await auditAdmin(service, adminCreatorId, "admin.feature_switched", "feature_flag", null, { feature: name, enabled });
}

/** For routes behind a flag: while it's off, the route doesn't exist. */
export function requireFeature(on: boolean) {
  if (!on) throw new DomainError("not_found", "That isn't available.");
}
