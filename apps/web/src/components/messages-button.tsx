"use client";
import { MessageCircle } from "lucide-react";
import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { useUnread } from "@/lib/unread-count";
import { navIconClass } from "./nav-icon";

/**
 * Messages in the top bar (owner, 2 Oct 2026): one tap to your conversations, with a quiet dot-count when something is
 * unread (direct conversations and crew chats). The count comes with the bell's list (`lib/unread-count.ts`).
 */
export function MessagesButton() {
  const pathname = usePathname();
  const unread = useUnread();
  const here = pathname?.startsWith("/messages");
  return (
    <Link
      href="/messages"
      aria-label={unread ? `Messages, ${unread} unread` : "Messages"}
      aria-current={here ? "page" : undefined}
      className={navIconClass(here)}
    >
      <MessageCircle className="size-5" aria-hidden />
      {unread ? (
        <span aria-hidden className="absolute right-1 top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold leading-5 text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
