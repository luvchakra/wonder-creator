"use client";
import { Button } from "@wonder/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
} as const;

export function ConfirmForm({ token, kind }: { token: string | null; kind: keyof typeof COPY | null }) {
  const router = useRouter();
  const copy = COPY[kind ?? "signup"];
  const [problem, setProblem] = useState<"expired" | "retry" | null>(token && kind ? null : "expired");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!token || !kind) return;
    setBusy(true);
    setProblem(null);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: kind });
    if (error) {
      // The link is spent or too old, or (no status, busy, server trouble) it may still work in a moment.
      const spent = error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;
      setProblem(spent ? "expired" : "retry");
      setBusy(false);
      return;
    }
    if (kind === "signup") {
      await fetch("/api/v1/account/security-events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "signed_up" }) }).catch(() => undefined);
    }
    // Two-step verification set up: a password can only be changed after the code.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const needsCode = aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2";
    router.replace(needsCode ? `/sign-in/verify?next=${encodeURIComponent(copy.next)}` : copy.next);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-ink">{copy.title}</h1>
        {problem === "expired" ? null : <p className="mt-1.5 text-ink-muted">{copy.body}</p>}
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem === "expired" ? copy.expired : "That didn't work just now. Try again in a minute."}
        </p>
      ) : null}
      {problem === "expired" ? (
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
