import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { brandingNow } from "@/lib/branding-admin";
import { requireAdminSession } from "@/lib/session";
import { BrandingForm } from "./branding-form";

export const metadata = { title: "Branding", robots: { index: false, follow: false } };

/** Platform admin › Branding (platform administrators only; docs/branding.md): the app's name, logo, icon, words and colours. */
export default async function BrandingPage() {
  await requireAdminSession();
  const { values, logo, icon } = await brandingNow();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Branding" } }} />
      <div>
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Branding" subtitle="The app’s name, logo and colours, for everyone: every page, email and shared link." />
        <BrandingForm initial={{ values, logo, icon }} />
      </div>
    </>
  );
}
