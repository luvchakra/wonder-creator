"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

/** Raises a made-up failure, so an administrator can see that alerts really reach their inbox. */
export function TestAlert() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setSaid(null);
    try {
      await api("/api/v1/admin/errors/test", { method: "POST" });
      setSaid("Test raised. Look for “Test alert, nothing is broken” in your inbox in a minute or two, and in spam.");
      router.refresh();
    } catch (e) {
      setSaid(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => void send()} className="flex min-h-11 items-center font-medium text-accent-ink underline underline-offset-4 disabled:opacity-60">
        Send a test alert
      </button>
      <span role="status" className="block text-ink">
        {said}
      </span>
    </>
  );
}
