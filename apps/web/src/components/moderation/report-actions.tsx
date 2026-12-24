"use client";
import { Button, ConfirmDialog } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api, errorMessage } from "@/lib/client";
import type { ReportAction } from "@/lib/moderation/options";

/** What an administrator can do about one report. Taking something down asks first; the rest saves at once. */
export function ReportActions({ id, thing, undo, canRemove, canRestore, open }: { id: string; thing: string; undo: boolean; canRemove: boolean; canRestore: boolean; open: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const waiting = busy || refreshing;

  async function act(action: ReportAction) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/admin/reports/${id}`, { method: "PATCH", json: { action } });
      startRefresh(() => router.refresh());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!open && !canRestore) return null;
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        {canRestore ? (
          <Button size="sm" variant="secondary" disabled={waiting} onClick={() => void act("restore")}>
            Put it back
          </Button>
        ) : (
          <>
            {canRemove ? (
              <Button size="sm" variant="secondary" disabled={waiting} onClick={() => setConfirming(true)}>
                Remove the {thing}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" disabled={waiting} onClick={() => void act("handled")}>
                Mark dealt with
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={waiting} onClick={() => void act("dismiss")}>
              No action needed
            </Button>
          </>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[12.5px] text-danger">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove this ${thing}?`}
        body={undo ? "Nobody but its writer will see it. You can put it back later from Dealt with." : "It will be deleted for everyone, its writer included, along with any replies. This can’t be undone."}
        confirmLabel="Remove"
        destructive
        busy={busy}
        onConfirm={() => void act("remove")}
      />
    </div>
  );
}
