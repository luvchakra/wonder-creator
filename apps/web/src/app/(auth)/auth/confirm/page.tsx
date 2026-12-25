import type { EmailOtpType } from "@supabase/supabase-js";
import { ConfirmForm } from "./confirm-form";

export const metadata = { title: "Confirm it's you", robots: { index: false, follow: false } };

const KINDS = ["signup", "recovery", "email_change"] as const satisfies readonly EmailOtpType[];

/**
 * Where the links in sign-up, password reset and email change messages open (docs/sign-in-emails.md). The link carries its own
 * one-time token, so it works in any browser, not only the one that asked for it. Nothing is spent by opening the page:
 * mail scanners follow links, and only the button uses the token.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token_hash: token, type } = await searchParams;
  const kind = KINDS.find((k) => k === type);
  return <ConfirmForm token={typeof token === "string" && token ? token : null} kind={kind ?? null} />;
}
