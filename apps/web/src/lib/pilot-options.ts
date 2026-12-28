/** Invite links for pilot users (docs/coming-soon.md › Pilot users). Client-safe: names and words only. */
export type InviteAnswer = "ok" | "off" | "ended" | "full";
export const ENDED: Record<Exclude<InviteAnswer, "ok">, string> = {
  off: "This invite link doesn’t work any more. Ask whoever sent it for a new one.",
  ended: "This invite has ended. Ask whoever sent it for a new one.",
  full: "Everyone this invite was for has joined. Ask whoever sent it for a new one.",
};
export const PILOT_SIGN_IN = "/sign-in/pilot";
export const invitePath = (token: string) => `/invite/${token}`;

export interface Invite {
  id: string;
  token: string;
  name: string;
  maxPeople: number | null;
  endsAt: string | null;
  active: boolean;
  people: number;
}
export interface PilotUser {
  email: string;
  /** They have signed in; before that, they have only typed their address. */
  joined: boolean;
  name: string | null;
  handle: string | null;
  invite: string | null;
  since: string;
}
