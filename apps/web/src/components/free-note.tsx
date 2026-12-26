import { cn } from "@wonder/ui";
import { FREE_AFTER, FREE_TITLE, freePeriodOn } from "@/lib/free-period";

/**
 * That the app is free for now, as one small line at the foot of a page: never a card, a banner or in the middle of the
 * content (Kunal, 26 Dec 2026). On the server only, so the date is the server's. `feedback` is whether it's switched on.
 */
export function FreeNote({ feedback, className }: { feedback: boolean; className?: string }) {
  if (!freePeriodOn()) return null;
  return (
    <p className={cn("text-[12px] leading-snug text-ink-subtle", className)}>
      {FREE_TITLE} {FREE_AFTER}
      {feedback ? " Feedback is welcome." : ""}
    </p>
  );
}
