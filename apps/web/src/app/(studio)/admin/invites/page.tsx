import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { pilotOverview } from "@/lib/pilot-invites";
import { requireAdminSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import { Invites } from "./invites";

export const metadata = { title: "Pilot invites", robots: { index: false, follow: false } };

/** Platform admin › Pilot invites (platform administrators only; docs/coming-soon.md › Pilot users). Anyone else gets "not found". */
export default async function PilotInvitesPage() {
  await requireAdminSession();
  const overview = await pilotOverview(serviceClient());
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Pilot invites" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Pilot invites" subtitle="Whoever opens a link can create an account and sign in later, while everyone else still sees Coming soon." className="mb-3" />
        <Invites {...overview} />
      </div>
    </>
  );
}
