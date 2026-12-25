import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { platformConnectionsView } from "@/lib/platform-connections";
import { requireAdminSession } from "@/lib/session";
import { ConnectionsForm } from "../connections/connections-form";

export const metadata = { title: "Legal details", robots: { index: false, follow: false } };

/** Platform admin › Legal details (platform administrators only): what the public legal pages say about who to turn to. */
export default async function LegalDetailsPage() {
  const { adminEmail } = await requireAdminSession();
  const connections = await platformConnectionsView();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Legal details" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Legal details" subtitle="What the public legal pages say about who to turn to." />
        <ConnectionsForm page="legal" initial={connections.filter((c) => c.name === "grievance_officer")} adminEmail={adminEmail} />
      </div>
    </>
  );
}
