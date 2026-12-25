/**
 * Free to use until 31 March 2027 (Kunal, 25 Dec 2026): what the notice says, in one place. Client-safe. It shows on the
 * landing page, sign-up and Home, and goes by itself once the day is over everywhere, so it never promises a past date.
 */
export const FREE_TITLE = "Free to use until 31 March 2027";
export const FREE_AFTER = "Any payment plans will be published after that.";
const FREE_ENDS = Date.UTC(2027, 3, 1, 12); // the end of 31 March in the last time zone to reach it

export const freePeriodOn = (now: Date = new Date()): boolean => now.getTime() < FREE_ENDS;
