"use client";
import { Button, ConfirmDialog, Input } from "@wonder/ui";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

type Name = "gemini_api_key" | "gemini_image_api_key" | "youtube_api_key" | "instagram_access_token" | "instagram_user_id" | "video_model" | "video_api_key" | "smtp_host" | "smtp_port" | "smtp_user" | "smtp_pass" | "kindle_from_email" | "grievance_officer";
type View = { name: Name; secret: boolean; source: "settings" | "environment" | "none"; display: string | null; updatedAt: string | null };

type Page = "connections" | "legal";
const GROUPS: { page?: Page; title: string; hint: string; items: { name: Name; label: string; placeholder: string; help: string }[] }[] = [
  {
    title: "Gemini",
    hint: "Runs CreativeMind for everyone. Use a key whose Google project has billing on: without it, Google may use what creators send to improve its products, and people may read it.",
    items: [
      { name: "gemini_api_key", label: "API key", placeholder: "Paste the key", help: "For writing, transcription and search. Google AI Studio › API keys shows each key and its billing tier." },
      { name: "gemini_image_api_key", label: "Pictures API key (optional)", placeholder: "Paste the key", help: "Only if pictures should use a different key. When not set, pictures use the key above." },
    ],
  },
  {
    title: "YouTube",
    hint: "Finds what's trending on YouTube.",
    items: [{ name: "youtube_api_key", label: "API key", placeholder: "AIza…", help: "Google Cloud › APIs & Services: enable YouTube Data API v3, then Credentials › Create credentials › API key." }],
  },
  {
    title: "Instagram",
    hint: "Optional. Until both are saved, trends come from YouTube only and the page says so. Meta must first approve the app for Instagram's public posts and check your business. Instagram then allows about 30 new topics a week for the whole app.",
    items: [
      { name: "instagram_access_token", label: "Access token", placeholder: "Long-lived token", help: "From your Meta app, once Meta has approved it for “Instagram Public Content Access” and “instagram_basic”." },
      { name: "instagram_user_id", label: "Account id", placeholder: "1784…", help: "The numeric id of that Instagram professional account." },
    ],
  },
  {
    title: "Video",
    hint: "Makes the Reels and the YouTube video. Each clip is billed; one topic is 21 clips.",
    items: [
      { name: "video_model", label: "Model", placeholder: "veo-3.1-generate-preview", help: "A Veo model id from Google's current list that can extend a video." },
      { name: "video_api_key", label: "API key (optional)", placeholder: "AIza…", help: "Leave empty to use the Gemini key the app already has." },
    ],
  },
  {
    title: "Email",
    hint: "The mailbox that sends books to Kindle and passes on Contact-page notes.",
    items: [
      { name: "smtp_host", label: "Mail server", placeholder: "smtpout.secureserver.net", help: "Your mail provider's outgoing (SMTP) server." },
      { name: "smtp_port", label: "Port (optional)", placeholder: "465", help: "465 unless your provider says 587." },
      { name: "smtp_user", label: "Mailbox", placeholder: "hello@yourdomain.com", help: "The address you sign in to the mailbox with." },
      { name: "smtp_pass", label: "Password", placeholder: "Mailbox or app password", help: "Gmail and Outlook need an app password, not your normal one." },
      { name: "kindle_from_email", label: "Send books from (optional)", placeholder: "Same as the mailbox", help: "Only if the mailbox may send as another address. Add the sending address to Amazon's Approved Personal Document E-mail List." },
    ],
  },
  {
    page: "legal",
    title: "Grievance Officer",
    hint: "The person who answers complaints about personal data. Shown to everyone on the privacy notice and the Contact page. Until it's set, those pages name nobody.",
    items: [{ name: "grievance_officer", label: "Name and contact", placeholder: "Full name, email address", help: "One line, shown as you type it. Creators aren't asked to agree to the terms again." }],
  },
];

const SOURCE: Record<View["source"], string> = { settings: "saved here", environment: "from the server's environment", none: "" };

/** One row per value: what's set now (a mask for secrets), a field to replace it, and Clear for values saved here. */
export function ConnectionsForm({ initial, adminEmail, page = "connections" }: { initial: View[]; adminEmail: string; page?: Page }) {
  const [views, setViews] = useState(initial);
  const [drafts, setDrafts] = useState<Partial<Record<Name, string>>>({});
  const [busy, setBusy] = useState<Name | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Name, string>>>({});
  const [line, setLine] = useState<string | null>(null);
  const [clearing, setClearing] = useState<Name | null>(null);

  const byName = new Map(views.map((v) => [v.name, v]));

  async function save(name: Name): Promise<boolean> {
    setBusy(name);
    setErrors((e) => ({ ...e, [name]: undefined }));
    setLine(null);
    try {
      const r = await api<{ connections: View[]; note?: string }>("/api/v1/admin/platform-connections", { method: "POST", json: { name, value: drafts[name] ?? "" } });
      setViews(r.connections);
      setDrafts((d) => ({ ...d, [name]: "" }));
      setLine(r.note ?? page === "legal" ? "Saved. The pages show it now." : "Saved. It's used from the next request (within half a minute everywhere).");
      return true;
    } catch (err) {
      setErrors((e) => ({ ...e, [name]: errorMessage(err) }));
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function clear(name: Name) {
    setBusy(name);
    try {
      const r = await api<{ connections: View[] }>("/api/v1/admin/platform-connections", { method: "DELETE", json: { name } });
      setViews(r.connections);
      setLine("Cleared.");
    } catch (err) {
      setErrors((e) => ({ ...e, [name]: errorMessage(err) }));
    } finally {
      setBusy(null);
      setClearing(null);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {GROUPS.filter((g) => (g.page ?? "connections") === page).map((g) => (
        <section key={g.title} aria-labelledby={`pc-${g.title}`} className="rounded-2xl border border-border-soft bg-surface/90 p-3 sm:p-4">
          <h2 id={`pc-${g.title}`} className="text-[15px] font-semibold text-ink">
            {g.title}
          </h2>
          <p className="text-[13px] text-ink-muted">{g.hint}</p>
          <div className="mt-2 divide-y divide-border-soft">
            {g.items.map((it) => {
              const v = byName.get(it.name);
              const id = `pc-${it.name}`;
              const err = errors[it.name];
              return (
                <form
                  key={it.name}
                  className="py-2.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save(it.name);
                  }}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <label htmlFor={id} className="text-[14px] font-medium text-ink">
                      {it.label}
                    </label>
                    <span className="text-[12.5px] text-ink-muted">
                      {v?.display ? (
                        <>
                          <span className="font-mono text-ink">{v.display}</span> · {SOURCE[v.source]}
                        </>
                      ) : (
                        "Not set"
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 flex gap-2">
                    <Input
                      id={id}
                      type={v?.secret ? "password" : "text"}
                      autoComplete={v?.secret ? "new-password" : "off"}
                      spellCheck={false}
                      value={drafts[it.name] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [it.name]: e.target.value }))}
                      placeholder={v?.source === "settings" ? (page === "legal" ? "Type to replace" : "Paste to replace") : it.placeholder}
                      aria-describedby={`${id}-help`}
                      aria-invalid={err ? true : undefined}
                      className="min-w-0 flex-1"
                    />
                    <Button type="submit" size="sm" loading={busy === it.name} disabled={!(drafts[it.name] ?? "").trim()}>
                      Save
                    </Button>
                    {v?.source === "settings" ? (
                      <Button type="button" variant="ghost" size="sm" className="text-danger" onClick={() => setClearing(it.name)}>
                        Clear
                      </Button>
                    ) : null}
                  </div>
                  <p id={`${id}-help`} className={err ? "mt-1 text-[12.5px] text-danger" : "mt-1 text-[12px] text-ink-subtle"} role={err ? "alert" : undefined}>
                    {err ?? it.help}
                  </p>
                </form>
              );
            })}
            {g.title === "Email" ? (
              <TestEmail
                adminEmail={adminEmail}
                unsaved={g.items.map((it) => it.name).filter((n) => (drafts[n] ?? "").trim())}
                save={save}
              />
            ) : null}
          </div>
        </section>
      ))}
      <p role="status" aria-live="polite" className="min-h-5 text-[14px] text-ink">
        {line}
      </p>
      <ConfirmDialog
        open={!!clearing}
        onOpenChange={(o) => (o ? null : setClearing(null))}
        destructive
        busy={!!clearing && busy === clearing}
        title="Clear this value?"
        body="It stops being used at once. If the server's environment has one, that is used instead."
        confirmLabel="Clear"
        onConfirm={() => clearing && void clear(clearing)}
      />
    </div>
  );
}

/**
 * Sends a test email from the saved mailbox, so what was typed can be checked here. Anything typed above but not saved
 * yet is saved first (the button says so); a value that can't be saved stops there, with its reason under its field.
 */
function TestEmail({ adminEmail, unsaved, save }: { adminEmail: string; unsaved: Name[]; save: (name: Name) => Promise<boolean> }) {
  const [to, setTo] = useState(adminEmail);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ sent: boolean; message: string } | null>(null);

  async function send() {
    setBusy(true);
    setResult(null);
    try {
      for (const name of unsaved) {
        if (!(await save(name))) {
          setResult({ sent: false, message: "Not sent: one of the details above couldn't be saved." });
          return;
        }
      }
      setResult(await api<{ sent: boolean; message: string }>("/api/v1/admin/platform-connections/test-email", { method: "POST", json: { to } }));
    } catch (err) {
      setResult({ sent: false, message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label htmlFor="pc-test-to" className="text-[14px] font-medium text-ink">
        Send a test email to
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <Input id="pc-test-to" type="email" required autoComplete="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="you@example.com" aria-describedby="pc-test-help" className="min-w-0 flex-1 basis-52" />
        <Button type="submit" size="sm" loading={busy} disabled={!to.trim()}>
          {unsaved.length ? "Save and send test" : "Send test email"}
        </Button>
      </div>
      <p id="pc-test-help" role="status" aria-live="polite" className={result ? `mt-1 text-[13px] ${result.sent ? "text-ink" : "text-danger"}` : "mt-1 text-[12px] text-ink-subtle"}>
        {result?.message ?? "Checks that the mailbox above can really send."}
      </p>
    </form>
  );
}
