"use client";
import { Switch } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { FEATURE_SWITCHES } from "@/lib/feature-switches";
import type { Flag } from "@/lib/flags";

/** One switch per feature. A switch saves as it moves, and goes back to what's saved if that fails. */
export function FeatureList({ initial }: { initial: Array<{ name: Flag; enabled: boolean }> }) {
  const router = useRouter();
  const [on, setOn] = useState(() => new Set(initial.filter((f) => f.enabled).map((f) => f.name)));
  const [busy, setBusy] = useState<Flag | null>(null);
  const [error, setError] = useState<{ name: Flag; message: string } | null>(null);
  const [said, setSaid] = useState("");

  const put = (name: Flag, enabled: boolean) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (enabled) next.add(name);
      else next.delete(name);
      return next;
    });

  async function change(name: Flag, title: string, enabled: boolean) {
    put(name, enabled);
    setBusy(name);
    setError(null);
    try {
      await api("/api/v1/admin/features", { method: "POST", json: { name, enabled } });
      setSaid(`${title} is ${enabled ? "on" : "off"} for everyone.`);
      // The menus around this page follow the switch too.
      router.refresh();
    } catch (e) {
      put(name, !enabled);
      setError({ name, message: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <ul aria-label="Features" className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface">
        {FEATURE_SWITCHES.map((f) => (
          <li key={f.name} className="px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-sm font-medium text-ink">{f.title}</h2>
                <p className="text-[13px] text-ink-muted">{f.what}</p>
                {f.note ? <p className="mt-0.5 text-[12.5px] text-ink-subtle">{f.note}</p> : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span aria-hidden className="w-6 text-right text-[13px] text-ink-muted">
                  {on.has(f.name) ? "On" : "Off"}
                </span>
                <Switch checked={on.has(f.name)} disabled={busy !== null} onCheckedChange={(v) => void change(f.name, f.title, v)} label={f.title} />
              </div>
            </div>
            {error?.name === f.name ? (
              <p role="alert" className="mt-1 text-[13px] text-danger">
                {error.message}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[13px] text-ink-muted">A change reaches everyone within about half a minute.</p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  );
}
