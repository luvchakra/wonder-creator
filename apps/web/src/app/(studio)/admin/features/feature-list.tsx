"use client";
import { Switch } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { FEATURE_SWITCHES, type SwitchState } from "@/lib/feature-switches";
import type { Flag } from "@/lib/flags";

const AUDIENCES = [
  { key: "admins", label: "Admins" },
  { key: "users", label: "Users" },
] as const;
type Audience = (typeof AUDIENCES)[number]["key"];

/** The words, then a column for each switch: the headings above and the rows below share it. */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_3.25rem_3.25rem] items-center gap-x-2.5 px-3.5";

/** Two switches per feature. A switch saves as it moves, and goes back to what's saved if that fails. */
export function FeatureList({ initial }: { initial: SwitchState[] }) {
  const router = useRouter();
  const [states, setStates] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ name: Flag; message: string } | null>(null);
  const [said, setSaid] = useState("");

  const put = (name: Flag, audience: Audience, on: boolean) => setStates((all) => all.map((s) => (s.name === name ? { ...s, [audience]: on } : s)));

  async function change(name: Flag, title: string, audience: Audience, enabled: boolean) {
    put(name, audience, enabled);
    setBusy(true);
    setError(null);
    try {
      await api("/api/v1/admin/features", { method: "POST", json: { name, audience, enabled } });
      setSaid(`${title} is ${enabled ? "on" : "off"} for ${audience}.`);
      // The menus around this page follow the switch too.
      router.refresh();
    } catch (e) {
      put(name, audience, !enabled);
      setError({ name, message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-border-soft bg-surface">
        {/* Each switch says its own column, so the headings are for the eye only. */}
        <div aria-hidden className={`${COLUMNS} border-b border-border-soft py-2 text-[12.5px] font-medium text-ink-muted`}>
          <span>Feature</span>
          {AUDIENCES.map((a) => (
            <span key={a.key} className="text-center">
              {a.label}
            </span>
          ))}
        </div>
        <ul aria-label="Features" className="divide-y divide-border-soft">
          {FEATURE_SWITCHES.map((f) => {
            const state = states.find((s) => s.name === f.name);
            return (
              <li key={f.name} className="py-2.5">
                <div className={COLUMNS}>
                  <div className="min-w-0">
                    <h2 className="text-sm font-medium text-ink">{f.title}</h2>
                    <p className="text-[13px] text-ink-muted">{f.what}</p>
                    {f.note ? <p className="mt-0.5 text-[12.5px] text-ink-subtle">{f.note}</p> : null}
                  </div>
                  {AUDIENCES.map((a) => {
                    const on = state?.[a.key] ?? false;
                    return (
                      <div key={a.key} className="flex flex-col items-center gap-1">
                        <Switch checked={on} disabled={busy} onCheckedChange={(v) => void change(f.name, f.title, a.key, v)} label={`${f.title} for ${a.key}`} />
                        <span aria-hidden className="text-[12px] text-ink-muted">
                          {on ? "On" : "Off"}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {error?.name === f.name ? (
                  <p role="alert" className="mt-1 px-3.5 text-[13px] text-danger">
                    {error.message}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2 text-[13px] text-ink-muted">A change reaches everyone it’s for within about half a minute. Public pages always show what users see.</p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  );
}
