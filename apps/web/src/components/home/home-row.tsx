import { cn } from "@wonder/ui";
import { ChevronRight } from "lucide-react";
import Link from "@/components/link";

/**
 * Home is a simple list of full-width rows (owner, 10 Dec 2026: "top 4 are good, make all other sections like this").
 * `HomeList` is one surface with dividers; `HomeRow` is one link: a small picture or icon, a title, one line of why,
 * a chevron. Same size everywhere on Home, so every section reads alike.
 */
export function HomeList({ label, className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <ul aria-label={label} className={cn("divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface/85 shadow-[var(--shadow-card)]", className)}>
      {children}
    </ul>
  );
}

export const ROW_CLASS = "group flex min-h-[52px] items-center gap-3 px-3 py-2 hover:bg-surface focus-visible:bg-surface";

export function RowContent({ icon, title, hint, titleClassName, hintClassName, chevron = true }: { icon: React.ReactNode; title: React.ReactNode; hint?: React.ReactNode; titleClassName?: string; hintClassName?: string; chevron?: boolean }) {
  return (
    <>
      <span className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-display text-[16px] leading-snug text-ink", titleClassName)}>{title}</span>
        {hint ? <span className={cn("block truncate text-[12.5px] text-ink-muted", hintClassName)}>{hint}</span> : null}
      </span>
      {chevron ? <ChevronRight className="size-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden /> : null}
    </>
  );
}

type RowProps = { href: string; icon: React.ReactNode; title: React.ReactNode; hint?: React.ReactNode; titleClassName?: string; hintClassName?: string };

export function HomeRow({ href, icon, title, hint, titleClassName, hintClassName }: RowProps) {
  return (
    <li>
      <Link href={href} className={ROW_CLASS}>
        <RowContent icon={icon} title={title} hint={hint} titleClassName={titleClassName} hintClassName={hintClassName} />
      </Link>
    </li>
  );
}

/** A soft round chip for an icon, the same size as the pictures. */
export function IconChip({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex size-8 items-center justify-center rounded-full bg-surface-muted">{children}</span>;
}
