"use client";
import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

interface Part {
  part: number;
  files: number;
  bytes: number;
  href: string;
}
const size = (b: number) => (b >= 1024 * 1024 ? `${Math.round(b / 1024 / 1024)} MB` : "under 1 MB");

/** Export my data: one tap for most people; a very large account gets one link for each part. */
export function ExportData() {
  const [busy, setBusy] = useState(false);
  const [parts, setParts] = useState<Part[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ parts: Part[] }>("/api/v1/account/export/parts");
      setParts(r.parts);
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (r.parts.length === 1) window.location.assign(r.parts[0].href);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void start()} disabled={busy} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-black/[0.02]">
        <span className="min-w-0">
          <span className="block text-ink">Export my data</span>
          <span className="block text-[13px] text-ink-muted">Everything we hold about you, with your photos, recordings and files, in a .zip.</span>
        </span>
        {busy ? <Loader2 className="size-4 shrink-0 text-ink-muted motion-safe:animate-spin" aria-hidden /> : <Download className="size-4 shrink-0 text-ink-muted" aria-hidden />}
      </button>
      <div role="status">
        {parts?.length === 1 ? <p className="px-3 pb-2 text-[13px] text-ink-muted">Your download is starting. Your files come to about {size(parts[0].bytes)}.</p> : null}
        {parts && parts.length > 1 ? (
          <div className="px-3 pb-2">
            <p className="text-[13px] text-ink-muted">You have a lot here, so it comes in {parts.length} parts. Download each one, then unzip them into the same folder.</p>
            <ul aria-label="Parts of your data" className="mt-1 divide-y divide-border-soft">
              {parts.map((p) => (
                <li key={p.part}>
                  <a href={p.href} className="flex min-h-11 items-center justify-between gap-3 text-accent-ink hover:underline">
                    Part {p.part} of {parts.length}
                    <span className="text-[13px] text-ink-muted">{size(p.bytes)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="px-3 pb-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}
