"use client";
import { Select } from "@wonder/ui";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { FEEDBACK_STATUSES, FEEDBACK_STATUS_LABEL, type FeedbackStatus } from "@/lib/feedback/options";

/** Where a piece of feedback stands: saves as it's chosen, and goes back to what's saved if that fails. */
export function StatusSelect({ id, initial, from }: { id: string; initial: FeedbackStatus; from: string }) {
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: FeedbackStatus) {
    const before = status;
    setStatus(next);
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/admin/feedback/${id}`, { method: "PATCH", json: { status: next } });
    } catch (e) {
      setStatus(before);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-32 shrink-0">
      <Select aria-label={`Status of ${from}’s feedback`} value={status} disabled={busy} onChange={(e) => void change(e.target.value as FeedbackStatus)} className="rounded-full px-3 text-[13px]">
        {FEEDBACK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {FEEDBACK_STATUS_LABEL[s]}
          </option>
        ))}
      </Select>
      {error ? (
        <p role="alert" className="mt-1 text-[12.5px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
