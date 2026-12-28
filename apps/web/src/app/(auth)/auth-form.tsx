"use client";
import { passwordProblem } from "@wonder/core";
import { NOTICE_VERSION } from "@wonder/creator-identity/privacy-options";
import { Button, Field, Input, useBrandText } from "@wonder/ui";
import Link from "@/components/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { doorClosed, SIGN_IN_CLOSED } from "@/lib/doors";
import { PILOT_SIGN_IN } from "@/lib/pilot-options";
import { api, errorMessage } from "@/lib/client";
import { enterApp } from "@/lib/enter-app";
import { keepJoinSource, keptJoinSource } from "@/lib/member-source";
import { recordSignUpConsent } from "@/lib/sign-up-consent";
import { createClient } from "@/lib/supabase/client";
import { GoogleButton } from "./google-button";
import { BackLink } from "@/components/back-link";

/** Why a redirect back to sign-in happened (set by /auth/callback). */
const RETURN_ERRORS: Record<string, string> = {
  oauth: "Google sign-in didn't finish. Try again, or use your email.",
  link: "That link has expired or was already used. Sign in again.",
  closed: SIGN_IN_CLOSED,
};

/**
 * `joining`: new accounts are open. `who`: the way in for administrators or pilot users while sign-in is closed. `invite`: a
 * pilot user's link, which lets one address create an account (docs/coming-soon.md).
 */
const CLOSED_DOOR = {
  admin: ["Administrator sign-in", "For the people who run this app. Everyone else can come in soon."],
  pilot: ["Pilot sign-in", "For people who joined by an invite link. Everyone else can come in soon."],
} as const;
export function AuthForm({ mode, google = false, joining = true, who, invite }: { mode: "sign-in" | "sign-up"; google?: boolean; joining?: boolean; who?: keyof typeof CLOSED_DOOR; invite?: string }) {
  const rename = useBrandText();
  const params = useSearchParams();
  const returnError = RETURN_ERRORS[params.get("error") ?? ""] ?? null;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(returnError);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Takes this address's place on the invite, so the auth server lets it join. */
  async function takePlace(): Promise<boolean> {
    if (!invite) return true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Type your email address first. With Google, use the address of your Google account.");
      return false;
    }
    try {
      await api("/api/v1/invites", { method: "POST", json: { token: invite, email } });
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const supabase = createClient();
    if (mode === "sign-up") {
      const problem = !agreed ? "Tick the box to agree before creating your account." : passwordProblem(password, { email });
      if (problem) {
        setError(problem);
        setBusy(false);
        return;
      }
      if (!(await takePlace())) return setBusy(false);
      // Goes with the sign-up itself: the emailed link may open in another browser (docs/member-sources.md).
      const from = keptJoinSource();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim(), agreed_notice: NOTICE_VERSION, ...(from ? { join_source: from } : {}) }, emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding` },
      });
      if (!error) keepJoinSource(null);
      if (error) setError(error.message);
      else if (!data.session) setNotice("Check your email and open the link to confirm your account.");
      else {
        await recordSecurityEvent("signed_up");
        // Proof of the notice they agreed to (GDPR Art. 7(1); DPDP §6). If this fails, /consent asks again.
        await recordSignUpConsent();
        return enterApp("/onboarding");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error?.code === "email_not_confirmed") {
        // Only said when the password was right, so it gives nothing away about someone else's account.
        const { error: resendError } = await supabase.auth.resend({ type: "signup", email });
        setNotice(resendError ? "Your email isn't confirmed yet. Open the link we emailed you, or try again in a minute for a new one." : "Your email isn't confirmed yet. We've emailed you a new link.");
      } else if (doorClosed(error?.message)) setError(SIGN_IN_CLOSED);
      else if (error) setError("That email and password don't match. Try again.");
      else {
        await recordSecurityEvent("signed_in");
        const safeNext = safeNextOf(params.get("next"));
        // Two-step verification set up: the code comes next.
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
          return enterApp(`/sign-in/verify?next=${encodeURIComponent(safeNext)}`);
        }
        return enterApp(safeNext);
      }
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <BackLink plain home={who ? "/sign-in" : "/"} homeLabel={who ? "Sign in" : "Home"} className="-mb-2" />
      <div>
        <h1 className="font-display text-3xl text-ink">{who ? CLOSED_DOOR[who][0] : invite ? "You’re invited" : mode === "sign-in" ? "Welcome back" : rename("Welcome to Wonder Creator")}</h1>
        <p className="mt-1.5 text-ink-muted">{who ? CLOSED_DOOR[who][1] : invite ? rename("Create your account and try Wonder Creator as a pilot user, before it opens to everyone.") : mode === "sign-in" ? "Pick up where you left off." : "A place to think, create and bring your creative ideas to life."}</p>
      </div>
      {google ? (
        <>
          <GoogleButton next={safeNextOf(params.get("next"))} onError={setError} before={invite ? takePlace : undefined} />
          {mode === "sign-up" ? <p className="-mt-2 text-center text-[12.5px] text-ink-muted">You&rsquo;ll be asked to agree to the Terms and Privacy notice next.</p> : null}
          <div className="flex items-center gap-3 text-[12.5px] text-ink-subtle" aria-hidden>
            <span className="h-px flex-1 bg-border-soft" />
            or with email
            <span className="h-px flex-1 bg-border-soft" />
          </div>
        </>
      ) : null}
      {mode === "sign-up" ? (
        <Field label="Your name" htmlFor="name">
          <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        </Field>
      ) : null}
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Password" htmlFor="password" hint={mode === "sign-up" ? "At least 10 characters, with letters and numbers." : undefined}>
        <Input id="password" type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      {mode === "sign-up" ? (
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" />
          <span>
            I&rsquo;m 18 or older and I agree to the{" "}
            <a href="/legal/terms" target="_blank" className="font-medium text-accent-ink underline underline-offset-2">Terms</a> and the{" "}
            <a href="/legal/privacy" target="_blank" className="font-medium text-accent-ink underline underline-offset-2">Privacy notice</a>.
          </span>
        </label>
      ) : null}
      {mode === "sign-in" ? (
        <p className="-mt-2 flex flex-wrap justify-end gap-x-4 text-sm">
          <Link href="/account-help" className="inline-flex min-h-11 items-center text-ink-muted underline-offset-4 hover:underline">
            Trouble signing in?
          </Link>
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-accent-ink underline-offset-4 hover:underline">
            Forgot your password?
          </Link>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-xl bg-accent-softer p-3 text-sm text-ink">
          {notice}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="w-full" loading={busy}>
        {mode === "sign-in" ? "Sign in" : "Let's begin →"}
      </Button>
      {who ? null : (
      <p className="text-center text-sm text-ink-muted">
        {mode === "sign-in" && !joining ? (
          <>
            New accounts are coming soon.{" "}
            <Link href="/sign-up" className="font-medium text-accent-ink underline-offset-4 hover:underline">
              Join the waitlist
            </Link>
          </>
        ) : mode === "sign-in" ? (
          <>
            New here?{" "}
            <Link href="/sign-up" className="font-medium text-accent-ink underline-offset-4 hover:underline">
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <Link href={invite ? PILOT_SIGN_IN : "/sign-in"} className="font-medium text-accent-ink underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        )}
      </p>
      )}
    </form>
  );
}

/** Adds the sign-in to the creator's security history; never blocks signing in. */
async function recordSecurityEvent(event: "signed_in" | "signed_up") {
  await fetch("/api/v1/account/security-events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event }) }).catch(() => undefined);
}

/** Only same-site paths are followed after signing in. */
function safeNextOf(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
