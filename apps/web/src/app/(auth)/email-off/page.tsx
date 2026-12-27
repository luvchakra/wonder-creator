import type { Metadata } from "next";
import Link from "@/components/link";
import { turnOffTokenValid } from "@/lib/people-mail";
import { isPeopleMailKind } from "@/lib/people-mail-options";
import { TurnOff } from "./turn-off";

export const metadata: Metadata = { title: "Turn off emails", robots: { index: false, follow: false }, referrer: "no-referrer" };

const SETTINGS = "/settings?section=privacy";

/** Where the link in an email leads (docs/people-emails.md). Opening it changes nothing: mail scanners open links too. */
export default async function EmailOffPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const [c, k, t] = [q.c, q.k, q.t].map((v) => (typeof v === "string" ? v : "")) as [string, string, string];
  const works = isPeopleMailKind(k) && turnOffTokenValid(c, k, t);
  const about = k === "messages" ? "messages" : "invitations and licence requests";
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl text-ink">{works ? `Turn off emails about ${about}?` : "This link doesn’t work"}</h1>
      {works ? (
        <TurnOff query={new URLSearchParams({ c, k, t }).toString()} about={about} />
      ) : (
        <p className="text-[15px] text-ink-muted">It may be incomplete, or too old. You can turn these emails off in Settings instead.</p>
      )}
      <Link href={SETTINGS} className="inline-flex min-h-11 items-center text-[15px] font-medium text-accent-ink hover:underline">
        Open Settings
      </Link>
    </div>
  );
}
