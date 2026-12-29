"use client";
import { Badge, Button, Field, Textarea, cn } from "@wonder/ui";
import { Check } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RelativeTime } from "@/components/client-time";
import { api, errorMessage } from "@/lib/client";
import { FEEDBACK_KIND, FEEDBACK_KINDS, FEEDBACK_MAX, FEEDBACK_MIN, FEEDBACK_NAME, FEEDBACK_STATUS_LABEL, visibleLength, type FeedbackItem, type FeedbackKind } from "@/lib/feedback/options";

/**
 * What it's about, the words, one button (docs/feedback.md). It's saved on our side before "Thank you" shows. If sending
 * fails, the words stay in the form. Below: what this creator sent before, and where each piece stands.
 */
export function FeedbackView({ page, initial }: { page: string | null; initial: FeedbackItem[] }) {
  const [sent, setSent] = useState(initial);
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [error, setError] = useState<{ on: "kind" | "message" | "send"; text: string } | null>(null);
  const thanksRef = useRef<HTMLParagraphElement>(null);
  const kindRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  // One id per piece of feedback, so a double tap or a retry lands once. Changed words are a new piece.
  const clientId = useRef<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (thanks) thanksRef.current?.focus();
  }, [thanks]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    if (!kind) {
      setError({ on: "kind", text: "Choose what it’s about." });
      kindRef.current?.focus();
      return;
    }
    if (visibleLength(message) < FEEDBACK_MIN) {
      setError({ on: "message", text: "Say a little more, so we can act on it." });
      messageRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    clientId.current ??= crypto.randomUUID();
    try {
      const { feedback } = await api<{ feedback: FeedbackItem }>("/api/v1/feedback", { method: "POST", json: { clientId: clientId.current, kind, message, page } });
      setSent((s) => [feedback, ...s.filter((x) => x.id !== feedback.id)]);
      clientId.current = null;
      setKind(null);
      setMessage("");
      setThanks(true);
    } catch (err) {
      setError({ on: "send", text: errorMessage(err) });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {thanks ? (
        <div role="status" className="rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] p-4 shadow-[var(--shadow-card)]">
          <p ref={thanksRef} tabIndex={-1} className="flex items-center gap-2 font-display text-[20px] leading-snug text-ink outline-none">
            <Check className="size-5 text-success-ink" aria-hidden /> Thank you. We have it.
          </p>
          <p className="mt-1 text-sm text-ink-muted">It’s listed below, and you can see there where it stands.</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setThanks(false)}>
            Send something else
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate aria-label={FEEDBACK_NAME} className="space-y-4 rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] p-3.5 shadow-[var(--shadow-card)] sm:p-5">
          <fieldset aria-describedby={error?.on === "kind" ? "feedback-kind-error" : undefined}>
            <legend className="text-sm font-medium text-ink">What’s it about?</legend>
            <div className="mt-1 flex flex-wrap gap-x-2">
              {FEEDBACK_KINDS.map((k, i) => (
                <label key={k} className="group flex min-h-11 cursor-pointer items-center">
                  <input
                    ref={i === 0 ? kindRef : undefined}
                    type="radio"
                    name="feedback-kind"
                    value={k}
                    checked={kind === k}
                    disabled={busy}
                    onChange={() => {
                      setKind(k);
                      setError(null);
                      clientId.current = null;
                    }}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[13px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
                      kind === k ? "border-accent bg-accent-soft font-medium text-accent-ink" : "border-border bg-surface text-ink-muted group-hover:bg-accent-softer",
                    )}
                  >
                    {kind === k ? <Check className="size-3.5" aria-hidden /> : null}
                    {FEEDBACK_KIND[k].label}
                  </span>
                </label>
              ))}
            </div>
            {error?.on === "kind" ? (
              <p id="feedback-kind-error" role="alert" className="text-sm text-danger">
                {error.text}
              </p>
            ) : null}
          </fieldset>
          <Field
            label="Your feedback or complaint"
            htmlFor="feedback-message"
            error={error?.on === "message" ? error.text : null}
            hint={page ? `We’ll also note the page you came from: ${page}` : undefined}
            counter={message.length > FEEDBACK_MAX - 500 ? `${message.length}/${FEEDBACK_MAX}` : undefined}
          >
            <Textarea
              ref={messageRef}
              id="feedback-message"
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setError(null);
                clientId.current = null;
              }}
              readOnly={busy}
              maxLength={FEEDBACK_MAX}
              rows={6}
              placeholder={kind ? FEEDBACK_KIND[kind].prompt : "In your own words"}
              aria-invalid={error?.on === "message" || undefined}
              aria-describedby={error?.on === "message" ? "feedback-message-error" : page ? "feedback-message-hint" : undefined}
              className="[overflow-wrap:anywhere]"
            />
          </Field>
          {error?.on === "send" ? (
            <p role="alert" className="text-sm text-danger">
              {error.text}
            </p>
          ) : null}
          <Button type="submit" loading={busy}>
            Send
          </Button>
        </form>
      )}
      {sent.length ? (
        <section aria-labelledby="feedback-sent">
          <h2 id="feedback-sent" className="text-[15px] font-semibold text-ink">
            What you’ve sent
          </h2>
          <ul className="mt-2 divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface px-3.5">
            {sent.map((f) => (
              <li key={f.id} className="py-3">
                <p className="flex items-center justify-between gap-2 text-[12.5px] text-ink-muted">
                  <span>
                    {FEEDBACK_KIND[f.kind].label} · <RelativeTime iso={f.createdAt} />
                  </span>
                  <Badge tone={f.status === "done" ? "success" : f.status === "planned" ? "accent" : "neutral"}>{FEEDBACK_STATUS_LABEL[f.status]}</Badge>
                </p>
                <p className="mt-1 line-clamp-4 whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">{f.message}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
