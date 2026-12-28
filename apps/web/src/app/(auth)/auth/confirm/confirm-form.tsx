"use client";
import { NOTICE_VERSION } from "@wonder/creator-identity/privacy-options";
import { Button } from "@wonder/ui";
import Link from "@/components/link";
import { useState } from "react";
import { doorClosed, SIGN_IN_CLOSED } from "@/lib/doors";
import { enterApp } from "@/lib/enter-app";
import { recordSignUpConsent } from "@/lib/sign-up-consent";
import { createClient } from "@/lib/supabase/client";

const COPY = {
  signup: {
    title: "Confirm your email",
    body: "One tap and your account is ready.",
    action: "Confirm my email",
    next: "/onboarding",
    expired: "This link has expired or was already used. If you've confirmed your email, sign in. If not, signing in sends you a new link.",
    retry: { href: "/sign-in", label: "Go to sign in" },
  },
  recovery: {
    title: "Reset your password",
    body: "Continue to choose a new password.",
    action: "Continue",
    next: "/reset-password",
    expired: "This link has expired or was already used. Ask for a new one.",
    retry: { href: "/forgot-password", label: "Send a new link" },
  },
  email_change: {
    title: "Confirm your new sign-in email",
    body: "One tap to confirm this address.",
    action: "Confirm this address",
    next: "/settings?section=privacy",
    expired: "This link has expired or was already used. You can ask for a new one in Settings.",
    retry: { href: "/settings?section=privacy", label: "Go to Settings" },
  },
} as const;

export function ConfirmForm({ token, kind }: { token: string | null; kind: keyof typeof COPY | null }) {
  const copy = COPY[kind ?? "signup"];
  const [problem, setProblem] = useState<"expired" | "retry" | "closed" | null>(token && kind ? null : "expired");
  const [busy, setBusy] = useState(false);
  const [halfway, setHalfway] = useState(false);

  async function confirm() {
    if (!token || !kind) return;
    setBusy(true);
    setProblem(null);
    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: token, type: kind });
    if (error) {
      if (doorClosed(error.message)) {
        setProblem("closed");
        return setBusy(false);
      }
      // The link is spent or too old, or (no status, busy, server trouble) it may still work in a moment.
      const spent = error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;
      setProblem(spent ? "expired" : "retry");
      setBusy(false);
      return;
    }
    // A new sign-in email is confirmed from both addresses; only the second link finishes it, and signs in.
    if (kind === "email_change" && !data.session) {
      setBusy(false);
      return setHalfway(true);
    }
    if (kind !== "recovery") {
      const event = kind === "signup" ? "signed_up" : "email_changed";
      await fetch("/api/v1/account/security-events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event }) }).catch(() => undefined);
    }
    // They ticked the box on the sign-up form, before there was a session to record it with. A newer notice is asked about again.
    if (kind === "signup" && data.user?.user_metadata?.agreed_notice === NOTICE_VERSION) await recordSignUpConsent();
    // Two-step verification set up: a password can only be changed after the code.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const needsCode = aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2";
    enterApp(needsCode ? `/sign-in/verify?next=${encodeURIComponent(copy.next)}` : copy.next);
  }

  if (halfway) {
    return (
      <div>
        <h1 className="font-display text-3xl text-ink">One more to go</h1>
        <p role="status" className="mt-1.5 text-ink-muted">
          This address is confirmed. Now open the link we sent to your other address to finish the change.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-ink">{copy.title}</h1>
        {problem === "expired" || problem === "closed" ? null : <p className="mt-1.5 text-ink-muted">{copy.body}</p>}
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem === "closed" ? SIGN_IN_CLOSED : problem === "expired" ? copy.expired : "That didn't work just now. Try again in a minute."}
        </p>
      ) : null}
      {problem === "closed" ? null : problem === "expired" ? (
        <Link href={copy.retry.href} className="inline-flex min-h-11 items-center font-medium text-accent-ink underline-offset-4 hover:underline">
          {copy.retry.label}
        </Link>
      ) : (
        <Button type="button" size="lg" className="w-full" loading={busy} onClick={() => void confirm()}>
          {copy.action}
        </Button>
      )}
    </div>
  );
}
