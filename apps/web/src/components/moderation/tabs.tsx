import { chipBase, cn } from "@wonder/ui";
import Link from "@/components/link";

/** Waiting or dealt with: the two lists of an administrators' inbox. */
export function InboxTabs({ path, param, open, done, showDone }: { path: string; param: string; open: string; done: string; showDone: boolean }) {
  return (
    <nav aria-label="Show" className="flex gap-1.5 py-1.5">
      {[
        { label: open, href: path, on: !showDone },
        { label: done, href: `${path}?show=${param}`, on: showDone },
      ].map((t) => (
        <Link key={t.label} href={t.href} aria-current={t.on ? "true" : undefined} className={cn(chipBase, t.on ? "bg-accent-soft font-medium text-accent-ink" : "bg-surface text-ink-muted hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** Whether new ones are emailed, said honestly. */
export function EmailNote({ on, what }: { on: boolean; what: string }) {
  return (
    <p className="text-[13px] text-ink-muted">
      {on ? (
        what
      ) : (
        <>
          New ones aren’t emailed to you yet: no mailbox is connected.{" "}
          <Link href="/admin/connections" className="font-medium text-accent-ink underline underline-offset-4">
            Connect one
          </Link>
        </>
      )}
    </p>
  );
}

export function PersonName({ person }: { person: { name: string; handle: string | null } | null }) {
  if (!person) return <span className="font-medium text-ink">someone whose account is gone</span>;
  return person.handle ? (
    <Link href={`/creators/${person.handle}`} className="font-medium text-ink underline-offset-4 hover:underline">
      {person.name}
    </Link>
  ) : (
    <span className="font-medium text-ink">{person.name}</span>
  );
}

/** The page number from an address; anything else is the first page. */
export function pageNumber(raw: string | string[] | undefined): number {
  return typeof raw === "string" && /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : 0;
}
