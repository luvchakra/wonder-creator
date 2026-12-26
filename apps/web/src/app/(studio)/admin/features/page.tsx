import { PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { switchableFeatures } from "@/lib/features";
import { requireAdminSession } from "@/lib/session";
import { FeatureList } from "./feature-list";

export const metadata = { title: "Feature flags", robots: { index: false, follow: false } };

/**
 * Platform admin › Feature flags (platform administrators only; docs/feature-flags.md): the features kept out of the app
 * until someone here switches them on, for administrators, for everyone else, or both. Anyone else gets "not found".
 */
export default async function FeatureFlagsPage() {
  await requireAdminSession();
  const features = await switchableFeatures();
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Feature flags" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/admin" homeLabel="Platform admin" />
        <PageTitle title="Feature flags" subtitle="Each feature has two switches: Admins, for people who can open this page, and Users, for everyone else. Switch one on for Admins to try it first. Anything already made is kept while a feature is off." className="mb-3" />
        <FeatureList initial={features} />
      </div>
    </>
  );
}
