import { Suspense } from "react";
import { googleSignInEnabled } from "@/lib/auth-providers";
import { canJoin } from "@/lib/doors";
import { doors } from "@/lib/doors-server";
import { AuthForm } from "../auth-form";
import { ComingSoon } from "../coming-soon";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [google, open, { next, error }] = await Promise.all([googleSignInEnabled(), doors(), searchParams]);
  if (!open.sign_in) return <ComingSoon mode="sign-in" google={google} signIn={false} next={typeof next === "string" ? next : null} refused={error === "closed"} />;
  return (
    <Suspense>
      <AuthForm mode="sign-in" google={google} joining={canJoin(open)} />
    </Suspense>
  );
}
