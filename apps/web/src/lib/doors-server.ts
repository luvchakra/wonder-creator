import "server-only";
import { DomainError, log } from "@wonder/core";
import { cache } from "react";
import { auditAdmin } from "./admin-audit";
import type { Door, Doors } from "./doors";
import { platformAdminEmails } from "./platform-admin";
import { serviceClient, serviceConfigured } from "./supabase/service";

/** Kept with the feature switches (docs/coming-soon.md); no row means open. */
const ROW = { sign_in: "sign_in_open", sign_up: "sign_up_open" } as const satisfies Record<Door, string>;
let last: Doors = { sign_in: true, sign_up: true };

/**
 * Which doors are open, read afresh once per page: a public page is built ahead and kept for an hour, so an old answer
 * would stay on it. Unreadable: what was last known. Only the buttons depend on this; the auth server asks for itself.
 */
export const doors = cache(async (): Promise<Doors> => {
  if (!serviceConfigured()) return last;
  const { data, error } = await serviceClient().from("feature_flags").select("name, enabled").in("name", Object.values(ROW));
  if (error) {
    log("warn", "doors.unreadable", { code: error.code ?? "unknown" });
    return last;
  }
  const open = (door: Door) => data.find((r) => r.name === ROW[door])?.enabled ?? true;
  return (last = { sign_in: open("sign_in"), sign_up: open("sign_up") });
});

/** Gives the auth server the list of platform administrators, who may always sign in. Writes nothing when it has it already. */
export async function shareAdmins(): Promise<boolean> {
  const emails = platformAdminEmails();
  if (!serviceConfigured() || emails.length === 0) return false;
  const { error } = await serviceClient().rpc("sign_in_admins_set", { p_emails: emails });
  if (error) log("error", "doors.admins_not_shared", { code: error.code ?? "unknown" });
  return !error;
}

/** Opens or closes one door. The caller has checked for a platform administrator. */
export async function setDoor(adminCreatorId: string, door: Door, open: boolean): Promise<void> {
  const failed = () => new DomainError("provider_unavailable", "It couldn't be saved. Please try again.");
  // Never close a door before the administrators' own way in is sure to work.
  if (!open && !(await shareAdmins())) throw failed();
  const service = serviceClient();
  const { error } = await service.from("feature_flags").upsert({ name: ROW[door], enabled: open, updated_by: adminCreatorId, updated_at: new Date().toISOString() }, { onConflict: "name" });
  if (error) {
    log("error", "doors.save_failed", { door, code: error.code ?? "unknown" });
    throw failed();
  }
  await auditAdmin(service, adminCreatorId, "admin.door_switched", "feature_flag", null, { door, open });
}
