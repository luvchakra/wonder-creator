import { EmptyNote, PageTitle, buttonClasses } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { RelativeTime } from "@/components/client-time";
import { PaletteScope } from "@/components/creative-palette";
import Link from "@/components/link";
import { requireAdminSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import { WAITLIST_PAGE, waitlistPage } from "@/lib/waitlist";
import { RemoveButton } from "./remove-button";

export const metadata = { title: "Waitlist", robots: { index: false, follow: false } };

/** Platform admin › Waitlist (platform administrators only; docs/coming-soon.md). Anyone else gets "not found". */
export default async function WaitlistPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminSession();
  const asked = Number((await searchParams).page);
  const page = Number.isInteger(asked) && asked > 0 && asked < 10_000 ? asked : 1;
  const { people, total } = await waitlistPage(serviceClient(), page);
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Waitlist" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Waitlist" subtitle="People who asked to be told when sign-up opens. Nothing is emailed to them by itself." className="mb-3" />
        {total ? (
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm text-ink">{total === 1 ? "1 person" : `${total} people`}</p>
            {/* A file, not a page: the browser downloads it. */}
            <a href="/api/v1/admin/waitlist" download className={buttonClasses({ size: "sm", variant: "secondary" })}>
              Download list
            </a>
          </div>
        ) : null}
        {people.length ? (
          <ul aria-label="Waitlist" className="divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5">
            {people.map((p) => (
              <li key={p.email} className="flex min-h-12 items-center justify-between gap-3 py-1">
                <p className="min-w-0 text-sm text-ink [overflow-wrap:anywhere]">
                  {p.email} <span className="text-[12.5px] text-ink-muted">· <RelativeTime iso={p.created_at} /></span>
                </p>
                <RemoveButton email={p.email} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote>Nobody has joined yet.</EmptyNote>
        )}
        <p className="mt-3 flex gap-4 text-sm font-medium text-accent-ink">
          {page > 1 ? <Link href={`/admin/waitlist?page=${page - 1}`} className="inline-flex min-h-11 items-center hover:underline">Newer</Link> : null}
          {page * WAITLIST_PAGE < total ? <Link href={`/admin/waitlist?page=${page + 1}`} className="inline-flex min-h-11 items-center hover:underline">Older</Link> : null}
        </p>
      </div>
    </>
  );
}
