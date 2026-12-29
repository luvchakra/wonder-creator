import "server-only";
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { audit, DomainError } from "@wonder/core";
import type { Db } from "@wonder/db";
import { mailFailed, sendAppMail } from "./admin-mail";
import { checkBudget } from "./api";
import { smtpConfig } from "./contact-mail";
import { doorClosed } from "./doors";
import { platformEnv } from "./platform-connections";
import { serviceClient } from "./supabase/service";

/**
 * Step-up authentication for high-impact actions (account deletion, ownership transfer, activating a commercial
 * license, refunds, a new password or sign-in email): the creator proves it's them again. `proof` is their password or, for someone who
 * joined with Google and has none, the code we email them. Without a proof the answer is `step_up_required`, whose
 * details say which one to ask for; for a code, that first call is what sends it.
 */
export async function requireStepUp(db: Db, userId: string, proof: string | undefined, action: string): Promise<void> {
  const [{ data }, has] = await Promise.all([db.auth.getUser(), db.rpc("account_has_password")]);
  const email = data.user?.email;
  if (!email || data.user?.id !== userId) throw new DomainError("unauthenticated", "Please sign in again.");
  if (has.error) throw new DomainError("internal", "We couldn't check it's you just now. Please try again.", { cause: has.error });
  if (has.data) await checkPassword(db, email, proof, action);
  else await checkCode(db, userId, email, proof, action);
}

/** Confirmations, right or wrong, are part of the creator's security history. */
async function record(db: Db, ok: boolean, action: string, method: "password" | "code") {
  await audit(db, { action: ok ? "auth.step_up" : "auth.step_up_failed", objectType: "creator", objectId: null, metadata: { for: action, method } }).catch(() => undefined);
}

/** Checked on a separate, stateless client so the creator's own session and cookies are never replaced. */
async function checkPassword(db: Db, email: string, password: string | undefined, action: string) {
  const details = { method: "password" };
  if (!password) throw new DomainError("step_up_required", `Please confirm your password to ${action}.`, { details });
  const verifier = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const check = await verifier.auth.signInWithPassword({ email, password });
  // While sign-in is closed (docs/coming-soon.md) the auth server refuses the session, but only once the password is right.
  const ok = !check.error || doorClosed(check.error.message);
  await record(db, ok, action, "password");
  if (!ok) throw new DomainError("step_up_required", "That password isn't right.", { details });
  // End the verification session right away; it was only a proof of the password.
  await verifier.auth.signOut({ scope: "local" }).catch(() => undefined);
}

/** What is kept of a code: useless without the server's own key, and tied to one person and one action. */
export function codeHash(userId: string, action: string, code: string, key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ""): string {
  if (!key) throw new DomainError("internal", "We couldn't check it's you just now. Please try again.");
  return createHmac("sha256", key).update(`step-up:${userId}:${action}:${code}`).digest("hex");
}

/** "arjun@example.com" → "k•••@example.com": enough to know which inbox to open. */
export const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, "$1•••");

async function checkCode(db: Db, userId: string, email: string, proof: string | undefined, action: string) {
  const details = { method: "code" };
  if (!proof) {
    await sendCode(userId, email, action);
    throw new DomainError("step_up_required", `We emailed a 6-digit code to ${maskEmail(email)}. Enter it to ${action}.`, { details });
  }
  const code = proof.replace(/\s/g, "");
  const used = /^\d{6}$/.test(code) ? await serviceClient().rpc("step_up_code_use", { p_user: userId, p_action: action, p_hash: codeHash(userId, action, code) }) : { data: "wrong", error: null };
  if (used.error) throw new DomainError("internal", "We couldn't check that code just now. Please try again.", { cause: used.error });
  await record(db, used.data === "ok", action, "code");
  if (used.data === "ok") return;
  throw new DomainError("step_up_required", used.data === "expired" ? "That code no longer works. Send a new one." : "That code isn't right.", { details });
}

async function sendCode(userId: string, email: string, action: string) {
  const env = await platformEnv();
  if (!smtpConfig(env)) throw new DomainError("provider_unavailable", "We can't email you a code right now. Set a password with “Forgot your password?” on the sign-in page, then try again.");
  await checkBudget(`step-up-code:${userId}`, 10);
  const service = serviceClient();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const stored = await service.rpc("step_up_code_store", { p_user: userId, p_action: action, p_hash: codeHash(userId, action, code) });
  if (stored.error) throw new DomainError("internal", "We couldn't send you a code just now. Please try again.", { cause: stored.error });
  // One for the same thing went out in the last minute and still works.
  if (!stored.data) return;
  const sent = await sendAppMail(
    env,
    [email],
    // Different every time, like the sign-in emails: Gmail folds away a repeat.
    `Your confirmation code (request ${randomBytes(2).toString("hex")})`,
    {
      title: `Your code to ${action}`,
      code,
      lines: ["Enter it in Wonder Creator. It works once, for 10 minutes."],
      note: "If this wasn’t you, don’t share the code. Nothing happens without it, but someone may be using your account: set a new password with “Forgot your password?” on the sign-in page.",
    },
    mailFailed,
  );
  if (sent) return;
  await service.rpc("step_up_code_drop", { p_user: userId });
  throw new DomainError("provider_failed", "We couldn't email your code. Please try again in a few minutes.");
}
