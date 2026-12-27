import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static assets, image optimization, stable media links (they carry their own permission; no session) and the
    // few addresses that are the same for everyone.
    "/((?!_next/static|_next/image|api/v1/media/|api/version$|brand-files/|manifest\\.webmanifest$|robots\\.txt$|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
