"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isInvitation, joinSource, keepJoinSource, keptJoinSource } from "@/lib/member-source";

/**
 * Keeps where a visit came from in this tab until someone joins, then sends it once (docs/member-sources.md). Shows nothing.
 * An email sign-up sends it with the form instead (auth-form.tsx), so what is left here is a first Google sign-in; the server
 * ignores it for an account that already has a record or is more than a day old.
 */
export function JoinSourceKeeper({ on }: { on: boolean }) {
  const pathname = usePathname();
  useEffect(() => {
    if (!on) return keepJoinSource(null);
    const kept = keptJoinSource();
    // Supabase's session cookie is readable here; what it holds isn't looked at.
    if (!/(^|; )sb-[^=]*-auth-token(\.\d+)?=/.test(document.cookie)) {
      if (kept && pathname !== "/sign-in") return;
      const here = joinSource(window.location.href, document.referrer);
      if (here && (!kept || isInvitation(here))) keepJoinSource(kept ? { ...here, landing: kept.landing } : here);
      return;
    }
    // Not before they have read and agreed to the Privacy notice, which says this is saved.
    // Nor on the sign-in pages: while the two-step code is still to come, the server refuses everything.
    if (!kept || pathname === "/consent" || pathname.startsWith("/sign-in")) return;
    fetch("/api/v1/account/source", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(kept) })
      .then((r) => {
        if (r.status < 500 && r.status !== 429 && r.status !== 401) keepJoinSource(null);
      })
      .catch(() => undefined);
  }, [on, pathname]);
  return null;
}
