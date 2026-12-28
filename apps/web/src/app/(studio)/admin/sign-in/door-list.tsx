"use client";
import { Switch } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PILOT_SIGN_IN } from "@/lib/pilot-options";
import { api, errorMessage } from "@/lib/client";
import { ADMIN_SIGN_IN, COMING_SOON, DOORS, type Door, type Doors } from "@/lib/doors";

/** One switch per door. It saves as it moves, and goes back to what's saved if that fails. */
export function DoorList({ initial }: { initial: Doors }) {
  const router = useRouter();
  const [open, setOpen] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ door: Door; message: string } | null>(null);
  const [said, setSaid] = useState("");

  async function change(door: Door, title: string, on: boolean) {
    setOpen((o) => ({ ...o, [door]: on }));
    setBusy(true);
    setError(null);
    try {
      await api("/api/v1/admin/doors", { method: "POST", json: { door, open: on } });
      setSaid(`${title} is ${on ? "open" : "closed"}.`);
      router.refresh();
    } catch (e) {
      setOpen((o) => ({ ...o, [door]: !on }));
      setError({ door, message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ul aria-label="Sign-in and sign-up" className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface">
        {DOORS.map(({ door, title, what }) => (
          <li key={door} className="px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-medium text-ink">{title}</h2>
                <p className="text-[13px] text-ink-muted">{what}</p>
                {door === "sign_up" && open.sign_up && !open.sign_in ? <p className="mt-0.5 text-[13px] text-ink">Still closed, because sign-in is off. Switch that on too.</p> : null}
              </div>
              <div className="flex w-20 shrink-0 flex-col items-center gap-1">
                <Switch checked={open[door]} disabled={busy} onCheckedChange={(v) => void change(door, title, v)} label={`${title} open to everyone`} />
                <span aria-hidden className="whitespace-nowrap text-[12px] text-ink-muted">
                  {open[door] ? "Open" : COMING_SOON}
                </span>
              </div>
            </div>
            {error?.door === door ? (
              <p role="alert" className="mt-1 text-[13px] text-danger">
                {error.message}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[13px] text-ink-muted">
        You and other administrators can always sign in, at <span className="font-medium text-ink">{ADMIN_SIGN_IN}</span>. Pilot users can too, at <span className="font-medium text-ink">{PILOT_SIGN_IN}</span>. People who are signed in now stay signed in. Pages that need no account stay as they are.
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  );
}
