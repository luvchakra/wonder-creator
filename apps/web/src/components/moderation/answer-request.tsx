"use client";
import { Button, Field, Textarea } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorMessage } from "@/lib/client";

/** Answers one privacy request. The answer is what the person reads, and can't be changed once it's sent. */
export function AnswerRequest({ id, started }: { id: string; started: boolean }) {
  const router = useRouter();
  const [answering, setAnswering] = useState(false);
  const [response, setResponse] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const waiting = busy || refreshing;

  async function send(json: { status: string; response?: string }) {
    if (json.response !== undefined && json.response.trim().length < 5) return setError("Write your answer first.");
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/admin/privacy-requests/${id}`, { method: "PATCH", json });
      startRefresh(() => router.refresh());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const problem = error ? (
    <p role="alert" className="text-[12.5px] text-danger">
      {error}
    </p>
  ) : null;

  if (!answering)
    return (
      <div className="mt-2 space-y-1">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={waiting} onClick={() => setAnswering(true)}>
            Answer
          </Button>
          {started ? null : (
            <Button size="sm" variant="ghost" disabled={waiting} onClick={() => void send({ status: "in_progress" })}>
              Mark in progress
            </Button>
          )}
        </div>
        {problem}
      </div>
    );
  return (
    <div className="mt-2 space-y-2">
      <Field label="Your answer" htmlFor={`answer-${id}`}>
        <Textarea id={`answer-${id}`} autoFocus value={response} onChange={(e) => setResponse(e.target.value)} maxLength={4000} className="min-h-20" aria-describedby={`answer-${id}-hint`} />
      </Field>
      <p id={`answer-${id}-hint`} className="text-[12.5px] text-ink-muted">
        They read this in their Settings, and it can’t be changed afterwards. If you decline, say why, and that they can complain to their data-protection authority.
      </p>
      {problem}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={waiting} onClick={() => void send({ status: "completed", response })}>
          Send: done
        </Button>
        <Button size="sm" variant="secondary" disabled={waiting} onClick={() => void send({ status: "rejected", response })}>
          Send: declined
        </Button>
        <Button size="sm" variant="ghost" disabled={waiting} onClick={() => setAnswering(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
