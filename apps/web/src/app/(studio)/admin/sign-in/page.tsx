import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { doors } from "@/lib/doors-server";
import { requireAdminSession } from "@/lib/session";
import { DoorList } from "./door-list";

export const metadata = { title: "Sign-in and sign-up", robots: { index: false, follow: false } };

/** Platform admin › Sign-in and sign-up (platform administrators only; docs/coming-soon.md). Anyone else gets "not found". */
export default async function DoorsPage() {
  await requireAdminSession();
  const open = await doors();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Sign-in and sign-up" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Sign-in and sign-up" subtitle="While one is off, its buttons are grey and say Coming soon, and nobody but administrators and pilot users gets through." className="mb-3" />
        <DoorList initial={open} />
      </div>
    </>
  );
}
