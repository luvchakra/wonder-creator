"use client";
import { AppName, Button } from "@wonder/ui";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

export function TurnOff({ query, about }: { query: string; about: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [error, setError] = useState<string | null>(null);

  async function turnOff() {
    setState("busy");
    setError(null);
    try {
      await api(`/api/v1/email-preferences/off?${query}`, { method: "POST" });
      setState("done");
    } catch (e) {
      setError(errorMessage(e));
      setState("ask");
    }
  }

  if (state === "done")
    return (
      <p role="status" className="text-[15px] text-ink">
        Done. We won&rsquo;t email you about {about} any more. You&rsquo;ll still see them in <AppName />.
      </p>
    );
  return (
    <div className="space-y-3">
      <p className="text-[15px] text-ink-muted">You&rsquo;ll still see them in <AppName />, and you can turn the emails back on in Settings.</p>
      <Button onClick={() => void turnOff()} loading={state === "busy"}>
        Turn off
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
