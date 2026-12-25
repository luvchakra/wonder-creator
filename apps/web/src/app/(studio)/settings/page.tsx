import { getAutonomy, getBoundaries, getBrandProfile, getCollaborationProfile, getIdentity, getVoice } from "@wonder/creator-identity";
import { selectMediaProvider } from "@wonder/creator-huddle/media";
import { paymentsConfigFromEnv, paymentsReadiness } from "@wonder/creator-payments";
import { PageTitle } from "@wonder/ui";
import { avatarUrls } from "@/lib/avatars";
import { openReportCount } from "@/lib/moderation/service";
import { isPlatformAdminEmail, platformAdminEmail } from "@/lib/platform-admin";
import { platformReadiness } from "@/lib/platform-ai";
import { openPrivacyRequestCount } from "@/lib/privacy-requests/service";
import { requireSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import type { Db } from "@wonder/db";
import { SettingsView } from "./settings-view";
import { PaletteScope } from "@/components/creative-palette";
import { getKindleSettings } from "@/lib/books/service";
import { flagOn } from "@/lib/features";

export const metadata = { title: "Settings" };

/** What waits for a platform administrator; null for everyone else. */
async function adminWaiting(db: Db): Promise<{ reports: number; privacy: number } | null> {
  if (!(await platformAdminEmail(db))) return null;
  const service = serviceClient();
  const [reports, privacy] = await Promise.all([openReportCount(service), openPrivacyRequestCount(service)]);
  return { reports, privacy };
}

/** An address waiting to be confirmed as the new sign-in email. The links last an hour, so an older request is over. */
function pendingEmail(user: { new_email?: string; email_change_sent_at?: string } | null): string | null {
  if (!user?.new_email || !user.email_change_sent_at) return null;
  return Date.now() - new Date(user.email_change_sent_at).getTime() < 60 * 60_000 ? user.new_email : null;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const { db, creator } = await requireSession();
  const sp = await searchParams;
  const [identity, voice, boundaries, autonomy, blocks, avatars, { data: user }, collaboration, brand, kindle, waiting, hasPassword, ai] = await Promise.all([
    getIdentity(db, creator.id),
    getVoice(db, creator.id),
    getBoundaries(db, creator.id),
    getAutonomy(db, creator.id),
    db.from("creator_blocks").select("blocked_creator_id, creators!creator_blocks_blocked_creator_id_fkey(display_name, handle)").eq("blocker_creator_id", creator.id),
    avatarUrls(db, [creator.id]),
    db.auth.getUser(),
    getCollaborationProfile(db, creator.id),
    getBrandProfile(db, creator.id),
    flagOn("books_enabled") ? getKindleSettings(db, creator.id).catch(() => null) : null,
    adminWaiting(db),
    db.rpc("account_has_password"),
    platformReadiness(),
  ]);
  return (
    <>
      <PaletteScope context={{ page: "settings" }} />
      <div>
        <PageTitle title="Settings" />
        <SettingsView
          section={sp.section ?? "profile"}
          email={user.user?.email ?? ""}
          hasPassword={hasPassword.data ?? true}
          pendingEmail={pendingEmail(user.user)}
          avatarUrl={avatars[creator.id] ?? null}
          profile={{
            displayName: creator.display_name,
            handle: creator.handle ?? "",
            bio: creator.bio ?? "",
            location: creator.location ?? "",
            showLocation: creator.show_location,
            visibility: creator.visibility,
            collaborationAvailability: creator.collaboration_availability as "open",
            languages: identity.languages,
          }}
          identity={{ disciplines: identity.disciplines, skills: identity.skills, interests: identity.interests }}
          voice={{
            tones: voice?.tones ?? [],
            writingStyle: voice?.writing_style ?? null,
            formality: voice?.formality ?? null,
            visualStyles: voice?.visual_styles ?? [],
            recurringThemes: voice?.recurring_themes ?? [],
            narrativeStyle: voice?.narrative_style ?? "",
            vocabulary: voice?.vocabulary ?? "",
            codeSwitching: voice?.code_switching ?? false,
            experimentation: (voice?.experimentation as "balanced") ?? "balanced",
          }}
          boundaries={boundaries}
          autonomy={autonomy}
          collaboration={collaboration}
          brand={brand}
          blocked={(blocks.data ?? []).map((b) => ({ id: b.blocked_creator_id, name: (b.creators as { display_name: string } | null)?.display_name ?? "Creator", handle: (b.creators as { handle: string | null } | null)?.handle ?? null }))}
          readiness={{ ai, mediaConfigured: selectMediaProvider().configured, payments: paymentsReadiness(paymentsConfigFromEnv()) }}
          platformAdmin={isPlatformAdminEmail(user.user?.email)}
          waiting={waiting}
          kindle={kindle}
        />
      </div>
    </>
  );
}
