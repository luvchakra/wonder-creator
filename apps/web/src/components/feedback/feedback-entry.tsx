"use client";
import { cn } from "@wonder/ui";
import { MessageSquareHeart } from "lucide-react";
import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { useFeature } from "@/components/features";
import { FEEDBACK_NAME } from "@/lib/feedback/options";
import { ROW_CLASS, RowContent } from "@/components/home/home-row";

/**
 * The ways into Feedback / complaints (docs/feedback.md), one in view at each width: a labelled button in the top bar, and on a
 * phone, where the bar is full, a card on Home and the account menu's first item. All of them go when a platform
 * administrator switches feedback off.
 */

/** Where Feedback / complaints opens, carrying the page they're on so "this is confusing" says where. Null while it's off. */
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
    <Link href={href} aria-current={here ? "page" : undefined} className="group hidden min-h-11 items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent md:inline-flex">
      <span className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border border-accent/25 whitespace-nowrap px-3 text-[13px] font-medium text-accent-ink transition-colors group-hover:bg-accent-soft motion-reduce:transition-none", here ? "bg-accent-soft" : "bg-accent-softer")}>
        <MessageSquareHeart className="size-4 text-accent" aria-hidden /> {FEEDBACK_NAME}
      </span>
    </Link>
  );
}

/** On Home, below 768px only: one tinted row between the creator's own work and the other places. */
export function HomeFeedback() {
  const href = useFeedbackHref();
  if (!href) return null;
  return (
    <Link href={href} className={cn(ROW_CLASS, "rounded-2xl border border-accent/25 bg-accent-softer shadow-[var(--shadow-card)] hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent md:hidden")}>
      <RowContent icon={<MessageSquareHeart className="size-5 text-accent" aria-hidden />} title={FEEDBACK_NAME} hint="Tell us what works and what doesn’t" />
    </Link>
  );
}
