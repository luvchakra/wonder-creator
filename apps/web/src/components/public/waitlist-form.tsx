"use client";
import { Button, Input, cn } from "@wonder/ui";
import { useId, useState } from "react";
import { api, errorMessage } from "@/lib/client";

/** Join the waitlist while sign-up says Coming soon (docs/coming-soon.md): one address, one button, one line back. */
export function WaitlistForm({ primary, className }: { primary?: boolean; className?: string }) {
  const id = useId();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Add a valid email address.");
    setState("busy");
    setError(null);
    try {
      await api("/api/v1/waitlist", { method: "POST", json: { email, company: String(form.get("company") ?? "") } });
      setState("done");
    } catch (err) {
      setError(errorMessage(err));
      setState("idle");
    }
  }

  if (state === "done")
    return (
      <p role="status" className={cn("rounded-xl bg-accent-softer p-3 text-sm text-ink", className)}>
        You’re on the list. We’ll email you when it opens.
      </p>
    );
  return (
    <form onSubmit={submit} noValidate className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-40 flex-1">
          <label htmlFor={id} className="sr-only">
            Your email
          </label>
          <Input id={id} name="email" type="email" autoComplete="email" placeholder="Your email" maxLength={200} required aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
        </div>
        <Button type="submit" loading={state === "busy"} data-primary-action={primary || undefined}>
          Join the waitlist
        </Button>
      </div>
      <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] size-px opacity-0" />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <p className="text-[12.5px] text-ink-muted">
        Only to tell you when it opens.{" "}
        <a href="/legal/privacy" className="underline underline-offset-2">
          Privacy notice
        </a>
      </p>
    </form>
  );
}
