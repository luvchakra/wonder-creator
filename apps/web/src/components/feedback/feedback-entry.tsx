"use client";
import { AppName, cn } from "@wonder/ui";
import { MessageSquareHeart } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFeature } from "@/components/features";
import { ROW_CLASS, RowContent } from "@/components/home/home-row";
import { FREE_AFTER, FREE_TITLE } from "@/lib/free-period";

/**
 * The ways into Give feedback (docs/feedback.md), one in view at each width: a labelled button in the top bar, and on a
 * phone, where the bar is full, a card on Home and the account menu's first item. All of them go when a platform
 * administrator switches feedback off.
 */

/** Where Give feedback opens, carrying the page they're on so "this is confusing" says where. Null while it's off. */
export function useFeedbackHref(): string | null {
  const pathname = usePathname();
  if (!useFeature("feedback_enabled")) return null;
  return pathname === "/feedback" ? "/feedback" : `/feedback?from=${encodeURIComponent(pathname)}`;
}

/** In the top bar from 768px up. A 36px pill inside a 44px target. */
export function FeedbackButton() {
  const href = useFeedbackHref();
  const here = usePathname() === "/feedback";
  if (!href) return null;
  return (
    <Link href={href} aria-label="Give feedback" aria-current={here ? "page" : undefined} className="group hidden min-h-11 items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent md:inline-flex">
      <span className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border border-accent/25 px-3 text-[13px] font-medium text-accent-ink transition-colors group-hover:bg-accent-soft motion-reduce:transition-none", here ? "bg-accent-soft" : "bg-accent-softer")}>
        <MessageSquareHeart className="size-4 text-accent" aria-hidden /> Feedback
      </span>
    </Link>
  );
}

/**
 * On Home, one tinted card between the creator's own work and the other places: while the app is free, that it is and
 * until when (`lib/free-period.ts`), then the way into Give feedback, below 768px only (wider, it's in the top bar).
 */
export function HomeFeedback({ free }: { free: boolean }) {
  const href = useFeedbackHref();
  if (!href && !free) return null;
  return (
    <div className={cn("divide-y divide-accent/15 overflow-hidden rounded-2xl border border-accent/25 bg-accent-softer shadow-[var(--shadow-card)]", !free && "md:hidden")}>
      {free ? (
        <div className="px-3 py-2.5">
          <p className="font-display text-[16px] leading-snug text-ink">{FREE_TITLE}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">
            {FREE_AFTER} Until then, enjoy <AppName />{href ? " and tell us what you think" : ""}.
          </p>
        </div>
      ) : null}
      {href ? (
        <Link href={href} className={cn(ROW_CLASS, "hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent md:hidden")}>
          <RowContent icon={<MessageSquareHeart className="size-5 text-accent" aria-hidden />} title="Give feedback" hint="Tell us what works and what doesn’t" />
        </Link>
      ) : null}
    </div>
  );
}
