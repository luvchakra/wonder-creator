import { redirect } from "next/navigation";
import { Suspense } from "react";
import { withWayBack } from "@/lib/asked-path";
import { googleSignInEnabled } from "@/lib/auth-providers";
import { doors, shareAdmins } from "@/lib/doors-server";
import { AuthForm } from "../../auth-form";

export const metadata = { title: "Administrator sign-in", robots: { index: false, follow: false } };

/**
 * The administrators' own way in while sign-in is closed (docs/coming-soon.md). It lets nobody else in: the auth server
 * refuses them here too. Opening it hands the auth server the current list, so a new administrator can come straight in.
 */
export default async function AdminSignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [google, open, { next }] = await Promise.all([googleSignInEnabled(), doors(), searchParams, shareAdmins()]);
  if (open.sign_in) redirect(withWayBack("/sign-in", typeof next === "string" ? next : null));
  return (
    <Suspense>
      <AuthForm mode="sign-in" google={google} admin />
    </Suspense>
  );
}
