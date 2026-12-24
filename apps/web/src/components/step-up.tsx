"use client";
import { Button, Dialog, DialogContent, Field, Input } from "@wonder/ui";
import { useRef, useState } from "react";
import { ApiError, errorMessage } from "@/lib/client";

type Pending = { message: string; byCode: boolean; retry: (proof?: string) => Promise<void>; resolve: () => void; reject: (e: unknown) => void };

const isStepUp = (e: unknown): e is ApiError => e instanceof ApiError && e.code === "step_up_required";
const wantsCode = (e: ApiError) => (e.details as { method?: string } | undefined)?.method === "code";

/**
 * Step-up authentication for high-impact actions. `run(fn)` calls `fn()` first; if the server answers
 * `step_up_required`, it asks for the creator's password (or the code just emailed to someone who has none) and
 * retries with it. Render `dialog` once.
 */
export function useStepUp() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [proof, setProof] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"confirm" | "resend" | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function run(fn: (proof?: string) => Promise<unknown>): Promise<void> {
    return fn().then(
      () => undefined,
      (e) => {
        if (!isStepUp(e)) throw e;
        return new Promise<void>((resolve, reject) => {
          setProof("");
          setError(null);
          setNote(null);
          setPending({ message: e.message, byCode: wantsCode(e), retry: async (p) => void (await fn(p)), resolve, reject });
        });
      },
    );
  }

  function close(reason?: unknown) {
    pending?.reject(reason ?? new Error("Cancelled."));
    setPending(null);
  }

  async function attempt(kind: "confirm" | "resend") {
    if (!pending) return;
    setBusy(kind);
    setError(null);
    setNote(null);
    try {
      await pending.retry(kind === "confirm" ? proof : undefined);
      pending.resolve();
      setPending(null);
    } catch (err) {
      if (!isStepUp(err)) close(err);
      else {
        // Asking without a code is what sends one, so being asked for it again is the good answer.
        if (kind === "resend") {
          setProof("");
          setNote("Check your email for the newest code.");
        } else setError(err.message);
        inputRef.current?.focus();
      }
    } finally {
      setBusy(null);
    }
  }

  const byCode = !!pending?.byCode;
  const dialog = (
    <Dialog open={!!pending} onOpenChange={(o) => (!o ? close() : undefined)}>
      <DialogContent title="Confirm it's you" description={pending?.message ?? ""}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            // A form inside this one's page (portals bubble) must not submit too.
            e.stopPropagation();
            if (proof) void attempt("confirm");
          }}
        >
          <Field label={byCode ? "Code from the email" : "Password"} htmlFor="step-up-proof" error={error ?? undefined}>
            {byCode ? (
              <Input key="code" ref={inputRef} id="step-up-proof" inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={proof} onChange={(e) => setProof(e.target.value)} autoFocus required />
            ) : (
              <Input key="password" ref={inputRef} id="step-up-proof" type="password" autoComplete="current-password" value={proof} onChange={(e) => setProof(e.target.value)} autoFocus required />
            )}
          </Field>
          {byCode ? (
            <div className="-mt-2 flex flex-wrap items-center gap-x-2">
              <Button type="button" size="sm" variant="ghost" className="-ml-3" loading={busy === "resend"} disabled={!!busy} onClick={() => void attempt("resend")}>
                Send a new code
              </Button>
              <span role="status" className="text-[13px] text-ink-muted">
                {note}
              </span>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => close()}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "confirm"} disabled={!proof || !!busy}>
              Confirm
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );

  return { run, dialog };
}

/** Cancelling the prompt isn't an error worth showing. */
export function stepUpErrorMessage(e: unknown): string | null {
  return e instanceof Error && e.message === "Cancelled." ? null : errorMessage(e);
}
