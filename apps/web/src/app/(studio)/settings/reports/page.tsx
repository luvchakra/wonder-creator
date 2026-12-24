import { EmptyNote, PageTitle } from "@wonder/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { RelativeTime } from "@/components/client-time";
import { PaletteScope } from "@/components/creative-palette";
import { ReportActions } from "@/components/moderation/report-actions";
import { EmailNote, InboxTabs, PersonName, pageNumber } from "@/components/moderation/tabs";
import { alertsByEmail } from "@/lib/admin-mail";
import { REMOVABLE, REPORT_ABOUT, REPORT_REASON_LABEL, REPORT_STATUS_LABEL } from "@/lib/moderation/options";
import { reports } from "@/lib/moderation/service";
import { platformAdminEmail } from "@/lib/platform-admin";
import { platformEnv } from "@/lib/platform-connections";
import { requireSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";

export const metadata = { title: "Reports", robots: { index: false, follow: false } };

/**
 * Settings › Reports (platform administrators only; docs/moderation.md): what people reported, the item itself, and what to
 * do about it. Anyone else gets "not found". Everyone's words are shown as plain text, never as links or markup.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db } = await requireSession();
  if (!(await platformAdminEmail(db))) notFound();
  const sp = await searchParams;
  const settled = sp.show === "done";
  const page = pageNumber(sp.page);
  const [{ items, more }, env] = await Promise.all([reports(serviceClient(), settled, page), platformEnv()]);
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Reports" } }} />
      <div className="mx-auto max-w-3xl">
        <BackLink home="/settings" homeLabel="Settings" />
        <PageTitle title="Reports" subtitle="People and posts someone asked you to look at. Nobody is told who reported them." className="mb-2 sm:mb-3" />
        <EmailNote on={alertsByEmail(env)} what="You’re emailed when a new report comes in." />
        <InboxTabs path="/settings/reports" param="done" open="Waiting" done="Dealt with" showDone={settled} />
        {items.length ? (
          <ul className="mt-2 divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5">
            {items.map((r) => {
              const thing = REPORT_ABOUT[r.about] ?? "item";
              return (
                <li key={r.id} className="py-3 [overflow-wrap:anywhere]">
                  <p className="text-sm font-medium text-ink">
                    {REPORT_REASON_LABEL[r.reason] ?? r.reason} · {thing}
                    {settled ? <span className="font-normal text-ink-muted"> · {REPORT_STATUS_LABEL[r.status]}</span> : null}
                  </p>
                  <p className="text-[12.5px] text-ink-muted">
                    {r.person ? (
                      <>
                        {r.content ? "By" : "About"} <PersonName person={r.person} /> ·{" "}
                      </>
                    ) : null}
                    reported by <PersonName person={r.reporter} /> · <RelativeTime iso={r.createdAt} />
                  </p>
                  {r.details ? <p className="mt-1.5 whitespace-pre-line text-sm text-ink">{r.details}</p> : null}
                  {r.content ? (
                    <div className="mt-2 border-l-2 border-border-soft pl-3 text-[13px] text-ink">
                      {r.content.removed ? <p className="font-medium text-danger">Removed: only its writer still sees it.</p> : null}
                      {r.content.title ? <p className="font-medium">{r.content.title}</p> : null}
                      {r.content.text ? <p className="whitespace-pre-line">{r.content.text}</p> : null}
                      {r.content.pictures.length ? (
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {r.content.pictures.map((p) => (
                            // eslint-disable-next-line @next/next/no-img-element -- a signed address, for administrators only
                            <img key={p.url} src={p.url} alt={p.title} width={160} height={160} loading="lazy" decoding="async" className="size-40 rounded-xl object-cover" />
                          ))}
                        </div>
                      ) : null}
                      {r.content.attached.length ? <p className="mt-1 text-ink-muted">Attached: {r.content.attached.join(", ")}</p> : null}
                    </div>
                  ) : r.gone ? (
                    <p className="mt-1.5 text-[13px] text-ink-muted">The {thing} isn’t there any more.</p>
                  ) : r.about === "huddle" ? (
                    <p className="mt-1.5 text-[13px] text-ink-muted">Huddles aren’t kept, so there’s nothing to show.</p>
                  ) : null}
                  <ReportActions id={r.id} thing={thing} undo={!!REMOVABLE[r.about]?.undo} canRemove={r.canRemove} canRestore={r.canRestore} open={!settled} />
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyNote className="mt-3">{settled ? "Nothing dealt with yet." : "No reports waiting. They appear here as soon as someone sends one."}</EmptyNote>
        )}
        {more ? (
          <Link href={`/settings/reports?${settled ? "show=done&" : ""}page=${page + 1}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent-ink underline-offset-4 hover:underline">
            Older reports
          </Link>
        ) : null}
      </div>
    </>
  );
}
