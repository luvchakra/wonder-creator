import { selectMediaProvider } from "@wonder/creator-huddle/media";
import { paymentsConfigFromEnv, paymentsReadiness } from "@wonder/creator-payments";
import { Badge, PageTitle } from "@wonder/ui";
import { Briefcase, ChevronRight, DoorOpen, FileLock2, Flag, Inbox, Palette, Plug, Scale, TriangleAlert, Ticket, ToggleRight, UserPlus, type LucideIcon } from "lucide-react";
import Link from "@/components/link";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { openErrorCount } from "@/lib/app-errors/service";
import { smtpConfig } from "@/lib/contact-mail";
import { canJoin } from "@/lib/doors";
import { doors } from "@/lib/doors-server";
import { switchableFeatures } from "@/lib/features";
import { FEEDBACK_NAME } from "@/lib/feedback/options";
import { newFeedbackCount } from "@/lib/feedback/service";
import { openReportCount } from "@/lib/moderation/service";
import { platformReadiness } from "@/lib/platform-ai";
import { platformEnv } from "@/lib/platform-connections";
import { openPrivacyRequestCount } from "@/lib/privacy-requests/service";
import { requireAdminSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import { waitlistCount } from "@/lib/waitlist";
import { brandText } from "@/lib/branding";

export const metadata = { title: "Platform admin", robots: { index: false, follow: false } };

/**
 * Platform admin (docs/platform-admin.md): everything that runs Wonder Creator for everyone, apart from a creator's own
 * Settings. Platform administrators only; anyone else gets "not found".
 */
export default async function PlatformAdminPage() {
  await requireAdminSession();
  const rename = await brandText();
  const service = serviceClient();
  const [reports, privacy, feedback, errors, ai, env, features, open, waiting] = await Promise.all([openReportCount(service), openPrivacyRequestCount(service), newFeedbackCount(service), openErrorCount(service), platformReadiness(), platformEnv(), switchableFeatures(), doors(), waitlistCount(service)]);
  const off = features.filter((f) => !f.users).length;
  const payments = paymentsReadiness(paymentsConfigFromEnv());
  const media = selectMediaProvider().configured;
  const mail = !!smtpConfig(env);
  const services: Array<{ name: string; on: boolean; note: string }> = [
    { name: "CreativeMind (AI)", on: ai.live, note: ai.note },
    { name: "Email", on: mail, note: mail ? "Alerts, notes to creators and books to Kindle can be sent." : "No mailbox yet, so the app sends no email of its own." },
    { name: "Huddle voice & video", on: media, note: media ? "Voice and video are on." : "Huddles are text chat only." },
    { name: "Licence payments", on: payments.any, note: payments.any ? [payments.razorpay && "Razorpay", payments.stripe && "Stripe"].filter(Boolean).join(" · ") : "Fees are recorded but can’t be paid online." },
  ];
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Platform admin" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/" homeLabel="Home" />
        <PageTitle title="Platform admin" subtitle={rename("What runs Wonder Creator for everyone. Your own settings are in Settings.")} className="mb-3" />
        <div className="space-y-4">
          <Group title="Inboxes">
            <Row href="/admin/reports" icon={Flag} name="Reports" hint="People and posts someone asked you to look at" waiting={reports ? `${reports} waiting` : null} />
            <Row href="/admin/privacy-requests" icon={FileLock2} name="Privacy requests" hint="Questions about personal data, each with a date to answer by" waiting={privacy ? `${privacy} waiting` : null} />
            <Row href="/admin/feedback" icon={Inbox} name={`${FEEDBACK_NAME} inbox`} hint="What creators say about the app" waiting={feedback ? `${feedback} new` : null} />
            <Row href="/admin/waitlist" icon={UserPlus} name="Waitlist" hint="People to tell when sign-up opens" waiting={waiting ? `${waiting} waiting` : null} />
            <Row href="/admin/errors" icon={TriangleAlert} name="App errors" hint="What broke for people" waiting={errors ? `${errors} open` : null} />
          </Group>
          <Group title="Look and name">
            <Row href="/admin/branding" icon={Palette} name="Branding" hint="The app’s name, logo, icon, tagline and colours, everywhere at once" />
          </Group>
          <Group title="What’s in the app">
            <Row href="/admin/sign-in" icon={DoorOpen} name="Sign-in and sign-up" hint="Open them to everyone, or show Coming soon" waiting={canJoin(open) ? "Open" : open.sign_in ? "Sign-up closed" : "Coming soon"} />
            <Row href="/admin/invites" icon={Ticket} name="Pilot invites" hint="Links that let chosen people in while it says Coming soon" />
            <Row href="/admin/features" icon={ToggleRight} name="Feature flags" hint="Switch whole features on or off, for admins and for users" waiting={off ? `${off} off for users` : "All on"} />
          </Group>
          <Group title="Keys and connections">
            <Row href="/admin/connections" icon={Plug} name="Platform connections" hint="The app’s own Gemini, YouTube, Instagram, video and email details" />
            <Row href="/admin/careers" icon={Briefcase} name="Careers" hint="The WonderWorks key behind the public Careers page" />
          </Group>
          <Group title="Public pages">
            <Row href="/admin/legal" icon={Scale} name="Legal details" hint="The Grievance Officer named on the privacy notice and Contact page" />
          </Group>
          <Group title="What’s connected">
            {services.map((s) => (
              <li key={s.name} className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2">
                <span className="min-w-0">
                  <span className="block text-sm text-ink">{s.name}</span>
                  <span className="block text-[13px] text-ink-muted">{s.note}</span>
                </span>
                <Badge tone={s.on ? "success" : "neutral"} className="shrink-0">
                  {s.on ? "Connected" : "Not connected"}
                </Badge>
              </li>
            ))}
          </Group>
        </div>
      </div>
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 text-[15px] font-semibold text-ink">{title}</h2>
      <ul aria-label={title} className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface">
        {children}
      </ul>
    </section>
  );
}

function Row({ href, icon: Icon, name, hint, waiting }: { href: string; icon: LucideIcon; name: string; hint: string; waiting?: string | null }) {
  return (
    <li>
      <Link href={href} className="flex min-h-12 items-center gap-3 px-3.5 py-2 hover:bg-black/[0.02] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{name}</span>
          <span className="block text-[13px] text-ink-muted">{hint}</span>
        </span>
        {waiting ? <span className="shrink-0 text-[13px] font-medium text-accent-ink">{waiting}</span> : null}
        <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
      </Link>
    </li>
  );
}
