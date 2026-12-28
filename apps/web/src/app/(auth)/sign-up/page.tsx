import { Suspense } from "react";
import { googleSignInEnabled } from "@/lib/auth-providers";
import { canJoin } from "@/lib/doors";
import { doors } from "@/lib/doors-server";
import { FreeNote } from "@/components/free-note";
import { AuthForm } from "../auth-form";
import { ComingSoon } from "../coming-soon";

export const metadata = { title: "Create your account" };

export default async function SignUpPage() {
  const [google, open] = await Promise.all([googleSignInEnabled(), doors()]);
  if (!canJoin(open)) return <ComingSoon mode="sign-up" google={google} signIn={open.sign_in} />;
  return (
    <Suspense>
      <AuthForm mode="sign-up" google={google} />
      <FreeNote feedback={false} className="mt-4 text-center" />
    </Suspense>
  );
}
