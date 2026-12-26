import { Suspense } from "react";
import { googleSignInEnabled } from "@/lib/auth-providers";
import { FreeNote } from "@/components/free-note";
import { AuthForm } from "../auth-form";

export const metadata = { title: "Create your account" };

export default async function SignUpPage() {
  const google = await googleSignInEnabled();
  return (
    <Suspense>
      <AuthForm mode="sign-up" google={google} />
      <FreeNote feedback={false} className="mt-4 text-center" />
    </Suspense>
  );
}
