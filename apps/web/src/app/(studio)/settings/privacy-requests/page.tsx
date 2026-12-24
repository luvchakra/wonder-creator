import { REQUEST_LABEL, REQUEST_STATUS_LABEL } from "@wonder/creator-identity/privacy-options";
import { EmptyNote, PageTitle } from "@wonder/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { RelativeTime } from "@/components/client-time";
import { PaletteScope } from "@/components/creative-palette";
import { AnswerRequest } from "@/components/moderation/answer-request";
import { EmailNote, InboxTabs, PersonName, pageNumber } from "@/components/moderation/tabs";
import { alertsByEmail } from "@/lib/admin-mail";
import { platformAdminEmail } from "@/lib/platform-admin";
import { platformEnv } from "@/lib/platform-connections";
import { privacyRequests } from "@/lib/privacy-requests/service";
import { requireSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";

export const metadata = { title: "Privacy requests", robots: { index: false, follow: false } };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/**
 * Settings › Privacy requests (platform administrators only; docs/compliance/privacy.md): what people asked about their
 * data, soonest due first, and the answer they get. Anyone else gets "not found". Their words are shown as plain text.
 */
export default async function PrivacyRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db } = await requireSession();
  if (!(await platformAdminEmail(db))) notFound();
  const sp = await searchParams;
  const closed = sp.show === "answered";
  const page = pageNumber(sp.page);
  const [{ items, more }, env] = await Promise.all([privacyRequests(serviceClient(), closed, page), platformEnv()]);
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Privacy requests" } }} />
      <div className="mx-auto max-w-3xl">
        <BackLink home="/settings" homeLabel="Settings" />
        <PageTitle title="Privacy requests" subtitle="What people asked about their data. Each is promised an answer within 30 days." className="mb-2 sm:mb-3" />
        <EmailNote on={alertsByEmail(env)} what="You’re emailed when one comes in, and daily once an answer is due within a week." />
        <InboxTabs path="/settings/privacy-requests" param="answered" open="Waiting" done="Answered" showDone={closed} />
        {items.length ? (
          <ul className="mt-2 divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5">
            {items.map((r) => (
              <li key={r.id} className="py-3 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium text-ink">
                  {REQUEST_LABEL[r.kind]}
                  <span className="font-normal text-ink-muted"> · {REQUEST_STATUS_LABEL[r.status]}</span>
                </p>
                <p className="text-[12.5px] text-ink-muted">
                  <PersonName person={r.from} /> · asked <RelativeTime iso={r.createdAt} /> ·{" "}
                  {r.closedAt ? `answered ${day(r.closedAt)}` : r.overdue ? <span className="font-medium text-danger">late: was due {day(r.dueAt)}</span> : `answer by ${day(r.dueAt)}`}
                </p>
                {r.details ? <p className="mt-1.5 whitespace-pre-line text-sm text-ink">{r.details}</p> : null}
                {r.response ? <p className="mt-2 whitespace-pre-line border-l-2 border-border-soft pl-3 text-[13px] text-ink">{r.response}</p> : null}
                {closed ? null : <AnswerRequest id={r.id} started={r.status === "in_progress"} />}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote className="mt-3">{closed ? "Nothing answered yet." : "No privacy requests waiting. They appear here as soon as someone sends one."}</EmptyNote>
        )}
        {more ? (
          <Link href={`/settings/privacy-requests?${closed ? "show=answered&" : ""}page=${page + 1}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent-ink underline-offset-4 hover:underline">
            More requests
          </Link>
        ) : null}
      </div>
    </>
  );
}
