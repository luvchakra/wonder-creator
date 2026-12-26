import type { MailBody } from "./mail-layout";

/**
 * The words of the emails about signing in: a new account, a forgotten password, a new sign-in address. The app writes and
 * sends them (auth-mail.ts); `supabase/templates` holds the same words for when Supabase has to send them itself.
 */
export const SIGN_IN_MAILS = ["signup", "recovery", "email_change"] as const;
export type SignInMail = (typeof SIGN_IN_MAILS)[number];

export function signInMail(kind: SignInMail, { token, from, to }: { token: string; from: string; to: string }): { subject: string; body: MailBody } {
  // The page takes the one-time token, so the link works in any browser (docs/sign-in-emails.md).
  const path = `/auth/confirm?token_hash=${token}&type=${kind}`;
  switch (kind) {
    case "signup":
      return {
        subject: "Confirm your email address",
        body: {
          title: "Confirm your email address",
          lines: ["Welcome to Wonder Creator. Confirm this email address to finish signing up."],
          action: { label: "Confirm email address", path },
          note: "The button works once and expires in an hour. If you didn’t sign up, you can ignore this email.",
        },
      };
    case "recovery":
      return {
        subject: "Reset your password",
        body: {
          title: "Reset your password",
          lines: ["We received a request to reset your Wonder Creator password. Choose a new one here."],
          action: { label: "Reset password", path },
          note: "The button works once and expires in an hour. If you didn’t ask for this, you can ignore this email.",
        },
      };
    case "email_change":
      return {
        subject: "Confirm your new sign-in email",
        body: {
          title: "Confirm your new sign-in email",
          lines: ["We received a request to change the sign-in email of your Wonder Creator account."],
          facts: [["From", from], ["To", to]],
          action: { label: "Confirm the change", path },
          note: "We sent this to both addresses, and both need confirming. The button works once and expires in an hour. If you didn’t ask for this, don’t press it: nothing changes without it.",
        },
      };
  }
}
