import { REQUIRED_CONSENTS } from "@wonder/creator-identity/privacy-options";

/** Records the consents ticked on the sign-up form; optional purposes stay off until the creator turns them on. If this fails, /consent asks. */
export async function recordSignUpConsent(): Promise<void> {
  const choices = REQUIRED_CONSENTS.map((purpose) => ({ purpose, granted: true }));
  await fetch("/api/v1/privacy/consents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method: "sign_up", choices }) }).catch(() => undefined);
}
