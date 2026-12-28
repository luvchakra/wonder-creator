"use client";
import { Button } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

/** Asks once more in place, because an address can't be brought back. */
export function RemoveButton({ email }: { email: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "sure" | "busy">("idle");
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setState("busy");
    setError(null);
    try {
      await api("/api/v1/admin/waitlist", { method: "DELETE", json: { email } });
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
      setState("idle");
    }
  }
  return (
    <span className="flex shrink-0 items-center gap-1">
      {error ? <span role="alert" className="text-[13px] text-danger">{error}</span> : null}
      {state === "idle" ? (
        <Button size="sm" variant="ghost" aria-label={`Remove ${email}`} onClick={() => setState("sure")}>Remove</Button>
      ) : (
        <>
          <Button size="sm" variant="ghost" onClick={() => setState("idle")}>Keep</Button>
          <Button size="sm" variant="danger" aria-label={`Yes, remove ${email}`} loading={state === "busy"} onClick={() => void remove()}>Remove</Button>
        </>
      )}
    </span>
  );
}
