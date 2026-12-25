/** The emails people get about each other, as they appear in Settings and on the turn-off page (docs/people-emails.md). */
export const PEOPLE_MAIL_KINDS = ["messages", "invitations"] as const;
export type PeopleMailKind = (typeof PEOPLE_MAIL_KINDS)[number];

export const PEOPLE_MAIL_LABEL: Record<PeopleMailKind, string> = {
  messages: "Email me about new messages",
  invitations: "Email me about invitations and licence requests",
};
export const PEOPLE_MAIL_HINT: Record<PeopleMailKind, string> = {
  messages: "When someone writes to you and you haven't read it. One email per conversation until you do.",
  invitations: "When someone invites you to join in, adds you to a Creation, or asks for or answers a licence.",
};
export const isPeopleMailKind = (k: unknown): k is PeopleMailKind => (PEOPLE_MAIL_KINDS as readonly unknown[]).includes(k);

/** The words for one kind; licence requests are left out while licensing is switched off (docs/feature-flags.md). */
export function peopleMailWords(kind: PeopleMailKind, licensing: boolean): { label: string; hint: string } {
  if (kind === "invitations" && !licensing) return { label: "Email me about invitations", hint: "When someone invites you to join in, or adds you to a Creation." };
  return { label: PEOPLE_MAIL_LABEL[kind], hint: PEOPLE_MAIL_HINT[kind] };
}
