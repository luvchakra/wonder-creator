/**
 * "Coming soon" for sign-in and sign-up (docs/coming-soon.md). Client-safe: names and words only. The auth server itself
 * turns people away (migration 132); the greyed-out buttons only say so.
 */
export const DOORS = [
  { door: "sign_in", title: "Sign-in", what: "People who have an account can sign in, by email or Google." },
  { door: "sign_up", title: "Sign-up", what: "New people can create an account, by email or Google." },
] as const;
export type Door = (typeof DOORS)[number]["door"];
/** Which are open. As switched: nobody can join while sign-in is closed, whatever its own switch says (`canJoin`). */
export type Doors = Record<Door, boolean>;
export const canJoin = (d: Doors): boolean => d.sign_in && d.sign_up;

export const ADMIN_SIGN_IN = "/sign-in/admin";
export const COMING_SOON = "Coming soon";
export const SIGN_IN_CLOSED = "Coming soon. Sign-in isn’t open yet.";

/** Whether the auth server refused because a door is closed: its own words, from either function in the migration. */
export const doorClosed = (message: string | null | undefined): boolean => /^Coming soon\. (Sign-in isn’t|New accounts aren’t) open yet\.$/.test(message ?? "");
