"use client";
import { Avatar, ContextStrip, KIT, KitArt, Logo, cn, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, useBrandText } from "@wonder/ui";
import { Brain, FolderKanban, LifeBuoy, LogOut, Megaphone, MessageSquareHeart, ShieldCheck, Wallet, NotebookPen, Send, Settings } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useFeatures } from "./features";
import { useState } from "react";
import { useContextStrip } from "./creative-palette";
import { FEEDBACK_NAME } from "@/lib/feedback/options";
import { FeedbackButton, useFeedbackHref } from "./feedback/feedback-entry";
import { MessagesButton } from "./messages-button";
import { forgetTrail } from "./nav-memory";
import { NotificationsButton } from "./notifications";
import { NavSearch } from "./nav-search";
import { clearBookCache } from "@/lib/books/local-cache";

/**
 * The top bar (UI redesign §6): logo, the Context Strip, search, messages, notifications and your account — nothing else. There is no module tab
 * bar and no bottom navigation: destinations and actions live in the corner Creative Palette.
 */
export function AppNav({ me, admin }: { me: { name: string; handle: string | null; avatarUrl: string | null }; /** Shows the way to /admin; each page there checks for itself. */ admin: boolean }) {
  const rename = useBrandText();
  const router = useRouter();
  const features = useFeatures();
  const feedbackHref = useFeedbackHref();
  const [searchOpen, setSearchOpen] = useState(false);
  const strip = useContextStrip();
  const [signOutFailed, setSignOutFailed] = useState(false);

  async function signOut() {
    // Books kept on this device for fast opening go with the session. Unsaved recordings stay, for this account only
    // (lib/kept-recordings.ts): this device has the one copy.
    setSignOutFailed(false);
    await clearBookCache();
    const res = await fetch("/auth/sign-out", { method: "POST" }).catch(() => null);
    if (!res?.ok) return setSignOutFailed(true);
    forgetTrail();
    // A full load, not a route change: nothing this account had in memory is left for the next person on this device.
    window.location.replace("/sign-in");
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border-soft/70 bg-cream/85 backdrop-blur-md">
        <div className="relative mx-auto flex h-[var(--nav-height)] max-w-7xl items-center gap-2 px-4 sm:gap-4 sm:px-6">
          {/* While searching on a phone, the field takes the whole bar (logo and status step aside). */}
          <Link href="/" className={cn("inline-flex min-h-11 shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-accent", searchOpen && "hidden sm:inline-flex")} aria-label={rename("Wonder Creator home")}>
            <Logo height={46} className="hidden sm:block" />
            <Logo variant="mark" height={40} className="sm:hidden" />
          </Link>
          {/* The Context Strip (docs/ui-redesign/context-strip.md): what's happening here, in one quiet line. */}
          <ContextStrip primary={strip.primary} secondary={strip.secondary} LinkComponent={Link} className={cn(searchOpen && "hidden lg:flex")} />
          <div className={cn("flex shrink-0 items-center gap-1.5", searchOpen && "min-w-0 flex-1 justify-end lg:flex-none")}>
            <NavSearch open={searchOpen} onOpenChange={setSearchOpen} />
            <span className={cn("contents", searchOpen && "hidden sm:contents")}>
              <FeedbackButton />
              <MessagesButton />
              <NotificationsButton />
              <Menu>
                {/* Pressed: the avatar gains the accent ring while the menu is open (Radix sets data-state). */}
                <MenuTrigger
                  className="inline-flex size-11 items-center justify-center rounded-full transition-transform duration-150 active:scale-90 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none data-[state=open]:bg-accent-soft [&>*]:data-[state=open]:ring-2 [&>*]:data-[state=open]:ring-accent"
                  aria-label="Your account"
                >
                  <Avatar name={me.name} src={me.avatarUrl} size={36} />
                </MenuTrigger>
                {/* Your account (owner, 3 Oct 2026: match the rest of the app): who you are, then what's yours, then your work, then the
                    account itself. Destinations the Palette already offers (Home, Create, Materials, Huddles, Explore, Me) aren't repeated. */}
                <MenuContent className="w-64 scroll-pb-14">
                  <Link href={me.handle ? `/creators/${me.handle}` : "/me"} className="relative isolate flex items-center gap-2.5 overflow-hidden rounded-xl px-2.5 py-2 hover:bg-surface-muted focus-visible:outline-2">
                    <KitArt art={KIT.painted.leafSprigSage} sizes="4rem" className="pointer-events-none absolute -right-2 -top-3 -z-10 h-12 w-auto opacity-50" />
                    <Avatar name={me.name} src={me.avatarUrl} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-display text-[16px] leading-tight text-ink">{me.name}</span>
                      <span className="block truncate text-[12px] text-ink-subtle">{me.handle ? `@${me.handle} · ` : ""}View profile</span>
                    </span>
                  </Link>
                  {/* First and coloured on a phone, where the bar has no room for the Feedback button (docs/feedback.md). */}
                  {feedbackHref ? (
                    <MenuItem onSelect={() => router.push(feedbackHref)} className="mt-1 bg-accent-softer font-medium text-accent-ink md:hidden">
                      <MessageSquareHeart className="size-4 text-accent" aria-hidden /> {FEEDBACK_NAME}
                    </MenuItem>
                  ) : null}
                  <MenuSeparator />
                  <MenuLabel>Yours</MenuLabel>
                  <MenuItem onSelect={() => router.push("/scrapbook")}>
                    <NotebookPen className="size-4 text-ink-subtle" aria-hidden /> Scrapbook
                  </MenuItem>
                  <MenuItem onSelect={() => router.push("/memory")}>
                    <Brain className="size-4 text-ink-subtle" aria-hidden /> Creative Memory
                  </MenuItem>
                  <MenuItem onSelect={() => router.push("/rooms")}>
                    <FolderKanban className="size-4 text-ink-subtle" aria-hidden /> Creative Rooms
                  </MenuItem>
                  {features.destinations_enabled || features.brand_work_enabled ? <MenuLabel>Out in the world</MenuLabel> : null}
                  {features.destinations_enabled ? (
                    <MenuItem onSelect={() => router.push("/publishing")}>
                      <Send className="size-4 text-ink-subtle" aria-hidden /> Publishing
                    </MenuItem>
                  ) : null}
                  {features.brand_work_enabled ? (
                    <>
                      <MenuItem onSelect={() => router.push("/campaigns")}>
                        <Megaphone className="size-4 text-ink-subtle" aria-hidden /> Campaigns
                      </MenuItem>
                      <MenuItem onSelect={() => router.push("/business")}>
                        <Wallet className="size-4 text-ink-subtle" aria-hidden /> Business
                      </MenuItem>
                    </>
                  ) : null}
                  <MenuSeparator />
                  <MenuItem onSelect={() => router.push("/settings")}>
                    <Settings className="size-4 text-ink-subtle" aria-hidden /> Settings
                  </MenuItem>
                  {admin ? (
                    <MenuItem onSelect={() => router.push("/admin")}>
                      <ShieldCheck className="size-4 text-ink-subtle" aria-hidden /> Platform admin
                    </MenuItem>
                  ) : null}
                  <MenuItem onSelect={() => router.push("/help")}>
                    <LifeBuoy className="size-4 text-ink-subtle" aria-hidden /> Get help
                  </MenuItem>
                  {/* Always in view: on a short screen the rest of the menu scrolls behind it. */}
                  <div className="sticky -bottom-1.5 -mb-1.5 border-t border-border-soft bg-surface pb-1.5">
                    <MenuItem onSelect={signOut}>
                      <LogOut className="size-4 text-ink-subtle" aria-hidden /> Sign out
                    </MenuItem>
                  </div>
                </MenuContent>
              </Menu>
            </span>
          </div>
        </div>
        {signOutFailed ? (
          <p role="alert" className="border-t border-border-soft bg-surface px-4 py-2 text-center text-[13px] text-danger">
            You&rsquo;re still signed in. Check your connection and try signing out again.
          </p>
        ) : null}
      </header>
    </>
  );
}
