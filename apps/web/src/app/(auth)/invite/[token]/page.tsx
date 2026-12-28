import Link from "@/components/link";
import { Suspense } from "react";
import { googleSignInEnabled } from "@/lib/auth-providers";
import { inviteState } from "@/lib/pilot-invites";
import { ENDED } from "@/lib/pilot-options";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";
import { AuthForm } from "../../auth-form";

export const metadata = { title: "Your invite", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** Where a pilot user's invite link opens (docs/coming-soon.md › Pilot users): the ordinary sign-up, while the invite works. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [google, state] = await Promise.all([googleSignInEnabled(), serviceConfigured() ? inviteState(serviceClient(), token) : ("off" as const)]);
  if (state !== "ok")
    return (
      <div className="space-y-4">
        <h1 className="font-display text-3xl text-ink">Your invite</h1>
        <p className="text-ink-muted">{ENDED[state]}</p>
        <Link href="/" className="inline-flex min-h-11 items-center font-medium text-accent-ink underline-offset-4 hover:underline">
          Go to the home page
        </Link>
      </div>
    );
  return (
    <Suspense>
      <AuthForm mode="sign-up" google={google} invite={token} />
    </Suspense>
  );
}
