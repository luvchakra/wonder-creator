"use client";
import { Button } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorMessage } from "@/lib/client";

/** Marks one app error fixed; it leaves the list, and comes back if it happens again. */
export function MarkFixed({ id, what }: { id: string; what: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function fix() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/admin/errors/${id}`, { method: "PATCH" });
      startRefresh(() => router.refresh());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0 text-right">
      <Button variant="secondary" size="sm" disabled={busy || refreshing} onClick={() => void fix()} aria-label={`Mark fixed: ${what}`}>
        Mark fixed
      </Button>
      {error ? (
        <p role="alert" className="mt-1 text-[12.5px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
