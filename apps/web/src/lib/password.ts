import "server-only";
import { DomainError, passwordProblem } from "@wonder/core";
import type { Db } from "@wonder/db";
import { serviceClient } from "./supabase/service";

/** How long after opening a reset link its session may choose a new password. */
const RESET_WINDOW_S = 60 * 60;

/** Whether this session was opened from an emailed link within the last hour. `amr` comes from the verified session token. */
export function openedFromRecentLink(amr: unknown, now = Date.now()): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((m: { method?: unknown; timestamp?: unknown } | null) => (m?.method === "otp" || m?.method === "recovery") && typeof m.timestamp === "number" && now / 1000 - m.timestamp < RESET_WINDOW_S);
}

/**
 * Sets the caller's password. Call it only once they've proved who they are: the database refuses any password change
 * without the permit written here (docs/security.md), including one asked of the auth server directly.
 */
export async function setPassword(db: Db, userId: string, next: string, current?: string): Promise<void> {
  const { data } = await db.auth.getUser();
  if (data.user?.id !== userId) throw new DomainError("unauthenticated", "Please sign in again.");
  const problem = passwordProblem(next, { email: data.user.email });
  if (problem) throw new DomainError("validation", problem);
  const permit = await serviceClient().rpc("account_allow_password_change", { p_user: userId });
  if (permit.error) throw new DomainError("internal", "We couldn't save your new password just now. Please try again.", { cause: permit.error });
  const { error } = await db.auth.updateUser({ password: next, ...(current ? { current_password: current } : {}) });
  if (!error) return;
  if (error.status && error.status < 500) throw new DomainError("validation", error.message);
  throw new DomainError("internal", "We couldn't save your new password just now. Please try again.", { cause: error });
}
