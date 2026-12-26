import { BYOK_PROVIDERS } from "@wonder/creator-brain";
import { PageTitle } from "@wonder/ui";
import { providerFor } from "@/lib/brain";
import { listKeys } from "@/lib/byok";
import { platformReadiness } from "@/lib/platform-ai";
import { requireSession } from "@/lib/session";
import { serviceConfigured } from "@/lib/supabase/service";
import { AiProviders } from "./ai-providers";
import { PaletteScope } from "@/components/creative-palette";
import { BackLink } from "@/components/back-link";
import { brandText } from "@/lib/branding";

export const metadata = { title: "Your AI keys" };

function sevenDaysAgo(): string {
  return new Date(Date.now() - 7 * 86400_000).toISOString();
}

export default async function AiProvidersPage() {
  const { db, creator } = await requireSession();
  const rename = await brandText();
  const [keys, inUse, platform, failures] = await Promise.all([
    listKeys(db),
    providerFor(creator.id),
    platformReadiness(),
    db.from("ai_runs").select("failure_code, completed_at, provider").eq("status", "failed").in("failure_code", ["provider_unavailable", "provider_failed", "rate_limited"]).gte("started_at", sevenDaysAgo()).order("started_at", { ascending: false }).limit(1),
  ]);
  const lastFailure = failures.data?.[0] ?? null;
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: "Your AI keys" } }} />
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <BackLink home="/settings" homeLabel="Settings" />
        <PageTitle title="Your AI keys" subtitle="Optional. Connect a key of your own and CreativeMind runs on your account instead of ours. Only you use it." />
        <AiProviders
          providers={BYOK_PROVIDERS.map((p) => ({ id: p.id, name: p.name, keyLabel: p.keyLabel, keyHelp: p.keyHelp, dataUse: rename(p.dataUse), caution: p.caution }))}
          initialKeys={keys}
          includedLive={platform.live}
          inUse={inUse.source === "own_key" ? { source: "own_key", provider: inUse.keyProvider } : { source: "platform", provider: null }}
          lastFailure={lastFailure ? { code: lastFailure.failure_code ?? "provider_failed", at: lastFailure.completed_at } : null}
          byokAvailable={serviceConfigured()}
        />
      </div>
    </>
  );
}
