import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { platformConnectionsView } from "@/lib/platform-connections";
import { requireAdminSession } from "@/lib/session";
import { ConnectionsForm } from "./connections-form";

export const metadata = { title: "Platform connections", robots: { index: false, follow: false } };

/**
 * Platform admin › Platform connections (platform administrators only): the app's own Gemini keys, the keys behind making Reels from what's trending,
 * and the outgoing mailbox (Send to Kindle, Contact).
 * Anyone else gets "not found". Secrets are shown only as a mask; saving and clearing are audited.
 */
export default async function PlatformConnectionsPage() {
  const { adminEmail } = await requireAdminSession();
  const connections = await platformConnectionsView();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Platform connections" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Platform connections" subtitle="The app's own Gemini keys, the keys behind making Reels from what's trending, and the mailbox that sends email. They apply to everyone." />
        <ConnectionsForm initial={connections} adminEmail={adminEmail} />
      </div>
    </>
  );
}
