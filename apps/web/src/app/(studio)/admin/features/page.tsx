import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { switchableFeatures } from "@/lib/features";
import { requireAdminSession } from "@/lib/session";
import { FeatureList } from "./feature-list";

export const metadata = { title: "Feature flags", robots: { index: false, follow: false } };

/**
 * Platform admin › Feature flags (platform administrators only; docs/feature-flags.md): the features kept out of the app
 * until someone here switches them on, for everyone at once. Anyone else gets "not found".
 */
export default async function FeatureFlagsPage() {
  await requireAdminSession();
  const features = await switchableFeatures();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Feature flags" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Feature flags" subtitle="Switch a feature on or off for everyone. While one is off, nobody sees it, and anything already made with it is kept for when it comes back." className="mb-3" />
        <FeatureList initial={features} />
      </div>
    </>
  );
}
