import { EmptyNote, PageTitle, chipBase, cn } from "@wonder/ui";
import Link from "@/components/link";
import { BackLink } from "@/components/back-link";
import { RelativeTime } from "@/components/client-time";
import { PaletteScope } from "@/components/creative-palette";
import { StatusSelect } from "@/components/feedback/status-select";
import { FEEDBACK_KIND, FEEDBACK_KINDS, FEEDBACK_NAME, FEEDBACK_STATUSES, FEEDBACK_STATUS_LABEL } from "@/lib/feedback/options";
import { feedbackInbox, inboxQuery, type InboxQuery } from "@/lib/feedback/service";
import { requireAdminSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import { brandText } from "@/lib/branding";

export const metadata = { title: `${FEEDBACK_NAME} inbox`, robots: { index: false, follow: false } };

function href(q: Partial<InboxQuery>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  return `/admin/feedback${p.size ? `?${p}` : ""}`;
}

function Filters<T extends string>({ label, options, value, to }: { label: string; options: Array<{ value: T | null; label: string }>; value: T | null; to: (v: T | null) => string }) {
  return (
    <nav aria-label={label} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1.5 sm:mx-0 sm:px-0">
      {options.map((o) => (
        <Link key={o.label} href={to(o.value)} aria-current={value === o.value ? "true" : undefined} className={cn(chipBase, value === o.value ? "bg-accent-soft font-medium text-accent-ink" : "bg-surface text-ink-muted hover:text-ink")}>
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Platform admin › Feedback / complaints inbox (platform administrators only; docs/feedback.md): what creators said about Wonder Creator, and
 * where each piece stands. Anyone else gets "not found". The words are shown as plain text, never as links or markup.
 */
export default async function FeedbackInboxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminSession();
  const rename = await brandText();
  const q = inboxQuery(await searchParams);
  const { items, next } = await feedbackInbox(serviceClient(), q);
  const filtered = !!(q.id || q.kind || q.status || q.before);
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: `${FEEDBACK_NAME} inbox` } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title={`${FEEDBACK_NAME} inbox`} subtitle={rename("What creators say about Wonder Creator. They see the status you set.")} className="mb-2 sm:mb-3" />
        <Filters label="Status" value={q.status} to={(status) => href({ kind: q.kind, status })} options={[{ value: null, label: "Any status" }, ...FEEDBACK_STATUSES.map((s) => ({ value: s, label: FEEDBACK_STATUS_LABEL[s] }))]} />
        <Filters label="About" value={q.kind} to={(kind) => href({ kind, status: q.status })} options={[{ value: null, label: "Everything" }, ...FEEDBACK_KINDS.map((k) => ({ value: k, label: FEEDBACK_KIND[k].label }))]} />
        {items.length ? (
          <ul className="mt-2 divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5">
            {items.map((f) => (
              <li key={f.id} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 text-[12.5px] text-ink-muted [overflow-wrap:anywhere]">
                    {f.from.handle ? (
                      <Link href={`/creators/${f.from.handle}`} className="font-medium text-ink underline-offset-4 hover:underline">
                        {f.from.name}
                      </Link>
                    ) : (
                      <span className="font-medium text-ink">{f.from.name}</span>
                    )}{" "}
                    · {FEEDBACK_KIND[f.kind].label} · <RelativeTime iso={f.createdAt} />
                    {f.page ? ` · from ${f.page}` : ""}
                    {f.ticket ? ` · ticket ${f.ticket}` : ""}
                  </p>
                  <StatusSelect id={f.id} initial={f.status} from={f.from.name} />
                </div>
                <p className="mt-1.5 whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">{f.message}</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote className="mt-3">{filtered ? "Nothing matches these filters." : "No feedback or complaints yet. They appear here as soon as someone sends one."}</EmptyNote>
        )}
        {next ? (
          <Link href={href({ ...q, before: next })} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent-ink underline-offset-4 hover:underline">
            Older
          </Link>
        ) : null}
      </div>
    </>
  );
}
