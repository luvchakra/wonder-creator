import { redirect } from "next/navigation";
import { Suspense } from "react";
import { withWayBack } from "@/lib/asked-path";
import { googleSignInEnabled } from "@/lib/auth-providers";
import { doors, shareAdmins } from "@/lib/doors-server";
import { AuthForm } from "../auth-form";

/**
 * The way in for administrators and pilot users while sign-in is closed (docs/coming-soon.md). It lets nobody else in: the
 * auth server refuses them here too. The administrators' page hands it the current list, so a new one can come straight in.
 */
export async function ClosedDoorForm({ who, searchParams }: { who: "admin" | "pilot"; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [google, open, { next }] = await Promise.all([googleSignInEnabled(), doors(), searchParams, who === "admin" ? shareAdmins() : null]);
  if (open.sign_in) redirect(withWayBack("/sign-in", typeof next === "string" ? next : null));
  return (
    <Suspense>
      <AuthForm mode="sign-in" google={google} who={who} />
    </Suspense>
  );
}
