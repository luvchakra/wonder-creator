/**
 * Privacy notice, consent purposes and data-principal request kinds (client-safe) — GDPR and India's DPDP Act 2023.
 * docs/compliance/privacy.md. Bump NOTICE_VERSION whenever the Privacy notice changes materially: every creator is then
 * asked again before continuing, in one line.
 */
export const NOTICE_VERSION = "2026-12-30";

/** When the Terms last changed materially. Bump it, and NOTICE_VERSION with it, to ask for the Terms again too. */
export const TERMS_VERSION = "2026-12-25";

export const CONSENT_PURPOSES = ["terms", "privacy_notice", "age_confirmation", "product_analytics", "product_emails"] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

/** Needed to use the service at all (contract + notice + the age declaration). */
export const REQUIRED_CONSENTS: readonly ConsentPurpose[] = ["terms", "privacy_notice", "age_confirmation"];

export const CONSENT_LABEL: Record<ConsentPurpose, string> = {
  terms: "Terms of Service",
  privacy_notice: "Privacy notice",
  age_confirmation: "I'm 18 or older",
  product_analytics: "Help improve Wonder Creator with usage measures",
  product_emails: "Occasional emails about new features",
};

export const CONSENT_HINT: Partial<Record<ConsentPurpose, string>> = {
  product_analytics: "Counts of what's used and how long things take — never your content. Off unless you turn it on.",
  product_emails: "No marketing from anyone else, ever. Off unless you turn it on.",
};

export const REQUEST_KINDS = ["access", "correction", "erasure", "portability", "objection", "consent_withdrawal", "nomination", "grievance"] as const;
export type PrivacyRequestKind = (typeof REQUEST_KINDS)[number];

export const REQUEST_LABEL: Record<PrivacyRequestKind, string> = {
  access: "A copy of my data / how it's used",
  correction: "Correct or complete my data",
  erasure: "Erase specific data",
  portability: "Move my data elsewhere",
  objection: "Object to or restrict a use",
  consent_withdrawal: "Withdraw a consent",
  nomination: "Nominate someone to act for me",
  grievance: "Raise a grievance",
};

export const REQUEST_STATUS_LABEL = { received: "Received", in_progress: "In progress", completed: "Completed", rejected: "Declined" } as const;

type Agreed = ReadonlyArray<{ purpose: string; notice_version: string; granted: boolean }>;

/** What must still be agreed to: "all" of it, only the Privacy "notice" (the Terms haven't changed since), or nothing. */
export function consentDue(current: Agreed): "all" | "notice" | null {
  const since = (purpose: ConsentPurpose, version: string) => current.some((c) => c.purpose === purpose && c.granted && c.notice_version >= version);
  if (!since("terms", TERMS_VERSION) || !since("age_confirmation", TERMS_VERSION)) return "all";
  return since("privacy_notice", NOTICE_VERSION) ? null : "notice";
}

/** True when the required consents are missing or were given for an older version. */
export function consentNeeded(current: Agreed): boolean {
  return consentDue(current) !== null;
}
