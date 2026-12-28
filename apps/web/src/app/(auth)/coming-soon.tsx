import { AppName } from "@wonder/ui";
import Link from "@/components/link";
import { BackLink } from "@/components/back-link";
import { ClosedButton } from "@/components/public/closed-button";
import { WaitlistForm } from "@/components/public/waitlist-form";
import { ADMIN_SIGN_IN, COMING_SOON, SIGN_IN_CLOSED } from "@/lib/doors";
import { PILOT_SIGN_IN } from "@/lib/pilot-options";
import { withWayBack } from "@/lib/asked-path";

/** What stands where a form was while its door is closed: the buttons, grey, and the administrators' own way in. */
export function ComingSoon({ mode, google, signIn, next, refused = false }: { mode: "sign-in" | "sign-up"; google: boolean; signIn: boolean; next?: string | null; refused?: boolean }) {
  return (
    <div className="space-y-4">
      <BackLink plain home="/" homeLabel="Home" className="-mb-2" />
      <div>
        <h1 className="font-display text-3xl text-ink">{COMING_SOON}</h1>
        <p className="mt-1.5 text-ink-muted">
          {mode === "sign-up" ? "New accounts aren’t open yet." : "Sign-in isn’t open yet."} <AppName /> is almost ready for you.
        </p>
      </div>
      {refused ? (
        <p role="alert" className="text-sm text-danger">
          {SIGN_IN_CLOSED}
        </p>
      ) : null}
      {google ? <ClosedButton className="w-full">Continue with Google</ClosedButton> : null}
      <ClosedButton className="w-full">{mode === "sign-up" ? "Create an account" : "Sign in"}</ClosedButton>
      <WaitlistForm primary />
      <p className="text-center text-sm text-ink-muted">
        {signIn ? (
          <>
            Already have an account?{" "}
            <Link href="/sign-in" className="inline-flex min-h-11 items-center font-medium text-accent-ink underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <span className="flex flex-wrap justify-center gap-x-5">
            <Link href={withWayBack(PILOT_SIGN_IN, next ?? null)} className="inline-flex min-h-11 items-center font-medium text-accent-ink underline-offset-4 hover:underline">
              Pilot sign-in
            </Link>
            <Link href={withWayBack(ADMIN_SIGN_IN, next ?? null)} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
              Administrator sign-in
            </Link>
          </span>
        )}
      </p>
    </div>
  );
}
