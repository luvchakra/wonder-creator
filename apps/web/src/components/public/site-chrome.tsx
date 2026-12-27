import { AppName, cn, DEFAULT_APP_NAME, Logo } from "@wonder/ui";
import Link from "@/components/link";
import { Suspense } from "react";
import { NavMemory } from "@/components/nav-memory";
import { FreeNote } from "@/components/free-note";
import { flagsFor } from "@/lib/features";
import { careersOffered } from "@/lib/careers/wonderjobs";
import { brandText } from "@/lib/branding";

/**
 * The public site's header and footer (landing, About, Contact, legal pages, and Help for signed-in creators). Signed-out
 * pages: one quiet Sign in in the header, and a compact footer whose links go only to pages a visitor can open — Account
 * help, not Help, which is behind sign-in (docs/help.md). Help passes `signedIn`, so the header offers a way back into the
 * studio and the footer links to Help itself.
 */
export async function SiteHeader({ signedIn = false }: { signedIn?: boolean }) {
  const rename = await brandText();
  return (
    <header className="relative z-20">
      <div className={cn("mx-auto flex items-center justify-between gap-3 px-4 pt-[max(env(safe-area-inset-top),1rem)] sm:px-6", signedIn ? "max-w-7xl" : "max-w-6xl")}>
        <Link href="/" aria-label={rename("Wonder Creator home")} className="inline-flex min-h-11 items-center">
          <Logo height={34} />
        </Link>
        {signedIn ? (
          <Link href="/" className="inline-flex min-h-11 items-center rounded-full px-3 text-[14px] font-medium text-ink hover:bg-white/60">
            Open <AppName />
          </Link>
        ) : (
          <Link href="/sign-in" className="inline-flex min-h-11 items-center rounded-full px-3 text-[14px] font-medium text-ink hover:bg-white/60">
            Sign in
          </Link>
        )}
      </div>
      <NavMemory />
    </header>
  );
}

const COLUMNS: Array<{ label: string; title: string; links: Array<[string, string]> }> = [
  {
    label: DEFAULT_APP_NAME,
    title: DEFAULT_APP_NAME,
    links: [
      ["/sign-up", "Start Creating"],
      ["/sign-in", "Sign in"],
      ["/about", "About"],
      ["/careers", "Careers"],
      ["/account-help", "Account help"],
      ["/contact", "Contact"],
    ],
  },
  {
    label: "Legal",
    title: "Trust",
    links: [
      ["/legal/privacy", "Privacy notice"],
      ["/legal/security", "Security"],
      ["/legal/terms", "Terms"],
      ["/legal/subprocessors", "Data & subprocessors"],
    ],
  },
];

function FooterLink({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <Link href={href} className="inline-flex min-h-9 items-center text-ink-muted hover:text-ink hover:underline">
        {label}
      </Link>
    </li>
  );
}

/** Only once jobs can be listed (docs/careers.md): until a key is saved, there is nothing behind the link. */
async function CareersLink() {
  return (await careersOffered()) ? <FooterLink href="/careers" label="Careers" /> : null;
}

export async function SiteFooter({ signedIn = false }: { signedIn?: boolean }) {
  const [rename, on] = await Promise.all([brandText(), flagsFor("users")]);
  return (
    <footer className="relative z-10 border-t border-border-soft/80 bg-cream">
      <div className={cn("mx-auto grid gap-6 px-4 py-8 sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6", signedIn ? "max-w-7xl" : "max-w-6xl")}>
        <div>
          <Logo height={28} />
          <p className="mt-2 max-w-xs text-[13px] leading-snug text-ink-muted">Keep your ideas, make something from them, and share it when you’re ready.</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.label} aria-label={rename(c.label)} className="text-[13px]">
            <p className="font-medium text-ink">{rename(c.title)}</p>
            <ul className="mt-1">
              {c.links.map(([h, l]) => (signedIn && h === "/account-help" ? ["/help", "Help"] : [h, l])).map(([href, label]) =>
                href === "/careers" ? (
                  <Suspense key={href} fallback={null}>
                    <CareersLink />
                  </Suspense>
                ) : (
                  <FooterLink key={href} href={href} label={label} />
                ),
              )}
            </ul>
          </nav>
        ))}
      </div>
      <div className={cn("mx-auto space-y-1 px-4 pb-[max(env(safe-area-inset-bottom),1.5rem)] text-[12px] text-ink-subtle sm:px-6", signedIn ? "max-w-7xl" : "max-w-6xl")}>
        <FreeNote feedback={on.feedback_enabled} />
        <p>© {new Date().getFullYear()} <AppName /></p>
      </div>
    </footer>
  );
}

/** A configured contact (mailto: or https:, or a bare email address) as a link target and a readable label. */
export function contactLink(value: string | undefined): { href: string; label: string } | null {
  const v = value?.trim();
  if (!v) return null;
  if (/^mailto:/i.test(v)) return { href: v, label: v.replace(/^mailto:/i, "") };
  if (/^https:\/\//i.test(v)) return { href: v, label: v.replace(/^https:\/\//i, "").replace(/\/$/, "") };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { href: `mailto:${v}`, label: v };
  return null;
}
