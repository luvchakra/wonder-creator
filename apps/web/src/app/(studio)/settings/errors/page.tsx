import { EmptyNote, PageTitle, chipBase, cn } from "@wonder/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarkFixed } from "@/components/app-errors/mark-fixed";
import { TestAlert } from "@/components/app-errors/test-alert";
import { BackLink } from "@/components/back-link";
import { RelativeTime } from "@/components/client-time";
import { PaletteScope } from "@/components/creative-palette";
import { failureTitle } from "@/lib/app-errors/describe";
import { alertsByEmail } from "@/lib/app-errors/report";
import { appErrors } from "@/lib/app-errors/service";
import { platformAdminEmail } from "@/lib/platform-admin";
import { platformEnv } from "@/lib/platform-connections";
import { requireSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";

export const metadata = { title: "App errors", robots: { index: false, follow: false } };

/** Settings › App errors (platform administrators only; docs/app-errors.md). Anyone else gets "not found". */
export default async function AppErrorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { db } = await requireSession();
  if (!(await platformAdminEmail(db))) notFound();
  const fixed = (await searchParams).show === "fixed";
  const [items, env] = await Promise.all([appErrors(serviceClient(), fixed), platformEnv()]);
  const tabs = [
    { label: "Open", href: "/settings/errors", on: !fixed },
    { label: "Fixed", href: "/settings/errors?show=fixed", on: fixed },
  ];
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "App errors" } }} />
      <div className="mx-auto max-w-3xl">
        <BackLink home="/settings" homeLabel="Settings" />
        <PageTitle title="App errors" subtitle="What broke for people using Wonder Creator. Never who, or what they wrote." className="mb-2 sm:mb-3" />
        <p className="text-[13px] text-ink-muted">
          {alertsByEmail(env) ? (
            <>
              You’re emailed when something new breaks, then at most once a day while it goes on. <TestAlert />
            </>
          ) : (
            <>
              Alerts aren’t emailed yet: no mailbox is connected.{" "}
              <Link href="/settings/connections" className="font-medium text-accent-ink underline underline-offset-4">
                Connect one
              </Link>
            </>
          )}
        </p>
        <nav aria-label="Show" className="flex gap-1.5 py-1.5">
          {tabs.map((t) => (
            <Link key={t.label} href={t.href} aria-current={t.on ? "true" : undefined} className={cn(chipBase, t.on ? "bg-accent-soft font-medium text-accent-ink" : "bg-surface text-ink-muted hover:text-ink")}>
              {t.label}
            </Link>
          ))}
        </nav>
        {items.length ? (
          <ul className="mt-2 divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5">
            {items.map((e) => {
              const title = failureTitle(e.event, e.detail);
              return (
                <li key={e.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="text-sm font-medium text-ink">{title}</p>
                    <p className="text-[12.5px] text-ink-muted">
                      {e.route ? `${e.route} · ` : ""}
                      {e.seen === 1 ? "once" : `${e.seen} times`} · <RelativeTime iso={e.lastSeenAt} />
                    </p>
                    {e.detail ? <p className="mt-1 text-[13px] text-ink">{e.detail}</p> : null}
                    {e.ref ? <p className="mt-0.5 text-[12px] text-ink-muted">Log reference {e.ref}</p> : null}
                  </div>
                  {fixed ? null : <MarkFixed id={e.id} what={`${title}${e.route ? `, ${e.route}` : ""}`} />}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyNote className="mt-3">{fixed ? "Nothing marked fixed yet." : "Nothing has broken. Errors appear here as they happen."}</EmptyNote>
        )}
      </div>
    </>
  );
}
