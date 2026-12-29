import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { careersKeyView } from "@/lib/careers/wonderworks";
import { requireAdminSession } from "@/lib/session";
import { CareersKeyForm } from "./careers-key-form";

export const metadata = { title: "Careers", robots: { index: false, follow: false } };

/**
 * Platform admin › Careers (platform administrators only; docs/careers.md): the WonderWorks career-site key behind /careers.
 * Anyone else gets "not found". The key is shown only as a mask; saving and clearing are audited.
 */
export default async function CareersSettingsPage() {
  await requireAdminSession();
  const view = await careersKeyView();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Careers" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Careers" subtitle="The WonderWorks connection behind the public Careers page." />
        <CareersKeyForm initial={view} />
      </div>
    </>
  );
}
