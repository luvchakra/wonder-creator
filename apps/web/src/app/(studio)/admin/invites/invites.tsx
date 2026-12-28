"use client";
import { Button, Field, Input, Switch } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RelativeTime } from "@/components/client-time";
import Link from "@/components/link";
import { api, errorMessage } from "@/lib/client";
import { invitePath, type Invite, type PilotUser } from "@/lib/pilot-options";

const card = "divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5";
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Make a link, share it, switch it off; and who has come in by them. */
export function Invites({ invites, people, total }: { invites: Invite[]; people: PilotUser[]; total: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: string; message: string } | null>(null);
  const [said, setSaid] = useState("");
  const [sure, setSure] = useState<string | null>(null);

  async function send(at: string, method: "POST" | "PATCH" | "DELETE", json: unknown, done: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await api("/api/v1/admin/invites", { method, json });
      setSaid(done);
      router.refresh();
      return true;
    } catch (e) {
      setError({ at, message: errorMessage(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const v = new FormData(form);
    const [people, last] = [String(v.get("people") ?? "").trim(), String(v.get("last") ?? "")];
    // The whole of the last day counts, where the administrator is.
    const ok = await send("new", "POST", { name: String(v.get("name") ?? ""), maxPeople: people ? Number(people) : null, endsAt: last ? new Date(`${last}T23:59:59`).toISOString() : null }, "Invite link created.");
    if (ok) form.reset();
  }

  async function copy(invite: Invite) {
    const link = `${window.location.origin}${invitePath(invite.token)}`;
    const copied = await navigator.clipboard?.writeText(link).then(() => true, () => false);
    setSaid(copied ? `Link for ${invite.name} copied.` : `Copy it from here: ${link}`);
  }

  const alert = (at: string) => (error?.at === at ? <p role="alert" className="py-1 text-[13px] text-danger">{error.message}</p> : null);

  return (
    <div className="space-y-4">
      <form onSubmit={create} noValidate className="rounded-2xl border border-border-soft bg-surface p-3.5">
        <div className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
          <Field label="Who it’s for" htmlFor="invite-name">
            <Input id="invite-name" name="name" maxLength={80} placeholder="First pilot group" required />
          </Field>
          <Field label="Most people (optional)" htmlFor="invite-people">
            <Input id="invite-people" name="people" type="number" inputMode="numeric" min={1} max={10000} />
          </Field>
          <Field label="Last day (optional)" htmlFor="invite-last">
            <Input id="invite-last" name="last" type="date" />
          </Field>
          <Button type="submit" loading={busy}>
            Create link
          </Button>
        </div>
        {alert("new")}
      </form>
      <p role="status" className={said ? "rounded-xl bg-accent-softer p-3 text-sm text-ink [overflow-wrap:anywhere]" : "sr-only"}>
        {said}
      </p>

      <section>
        <h2 className="mb-1.5 text-[15px] font-semibold text-ink">Links</h2>
        {invites.length ? (
          <ul aria-label="Links" className={card}>
            {invites.map((i) => {
              const ended = !!i.endsAt && new Date(i.endsAt) <= new Date();
              const full = i.maxPeople !== null && i.people >= i.maxPeople;
              return (
                <li key={i.id} className="py-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{i.name}</p>
                      <p className="text-[13px] text-ink-muted" suppressHydrationWarning>
                        {i.maxPeople ? `${i.people} of ${i.maxPeople} places used` : i.people === 1 ? "1 person" : `${i.people} people`}
                        {i.endsAt ? ` · ${ended ? "ended" : "until"} ${day(i.endsAt)}` : ""}
                        {full && !ended ? " · full" : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Button size="sm" variant="secondary" aria-label={`Copy link for ${i.name}`} onClick={() => void copy(i)}>
                        Copy link
                      </Button>
                      <span aria-hidden className="w-6 text-right text-[12px] text-ink-muted">{i.active ? "On" : "Off"}</span>
                      <Switch checked={i.active} disabled={busy} label={`${i.name} link works`} onCheckedChange={(on) => void send(i.id, "PATCH", { id: i.id, active: on }, `The link for ${i.name} is ${on ? "on" : "off"}.`)} />
                    </div>
                  </div>
                  {alert(i.id)}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No links yet.</p>
        )}
        <p className="mt-1.5 text-[13px] text-ink-muted">Off stops new people. Those who already joined can still sign in.</p>
      </section>

      <section>
        <h2 className="mb-1.5 text-[15px] font-semibold text-ink">Pilot users{total ? ` (${total})` : ""}</h2>
        {people.length ? (
          <ul aria-label="Pilot users" className={card}>
            {people.map((p) => (
              <li key={p.email} className="py-1.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-ink [overflow-wrap:anywhere]">
                      {p.handle ? (
                        <Link href={`/creators/${p.handle}`} className="font-medium underline-offset-4 hover:underline">
                          {p.name || p.handle}
                        </Link>
                      ) : null}
                      {p.handle ? " · " : ""}
                      {p.email}
                    </p>
                    <p className="text-[12.5px] text-ink-muted">
                      {p.joined ? "Joined" : "Hasn’t signed in yet"}
                      {p.invite ? ` · ${p.invite}` : ""} · <RelativeTime iso={p.since} />
                    </p>
                  </div>
                  {sure === p.email ? (
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setSure(null)}>Keep</Button>
                      <Button size="sm" variant="danger" aria-label={`Yes, remove ${p.email}`} loading={busy} onClick={() => void send(p.email, "DELETE", { email: p.email }, `${p.email} is no longer a pilot user.`)}>Remove</Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" aria-label={`Remove ${p.email}`} onClick={() => setSure(p.email)}>Remove</Button>
                  )}
                </div>
                {alert(p.email)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">Nobody has joined yet.</p>
        )}
        {people.length ? <p className="mt-1.5 text-[13px] text-ink-muted">Removing someone keeps their account and work. They can’t sign in again while sign-in is closed, unless they use a link that is still on.</p> : null}
      </section>
    </div>
  );
}
