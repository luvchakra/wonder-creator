"use client";
import { cn } from "@wonder/ui";
import { Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { errorMessage } from "@/lib/client";
import { uploadBookMedia } from "@/lib/video-books/upload";

/** Drop files here, or tap to choose. One at a time to the server; what couldn't be kept is said by name. */
export function FileDrop({ bookId, itemId, accept, label, multiple = true, onDone }: { bookId: string; itemId: string | null; accept: string; label: string; multiple?: boolean; onDone: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  async function add(files: File[]) {
    if (!files.length || busy) return;
    setErrors([]);
    for (const f of multiple ? files : files.slice(0, 1)) {
      setBusy(f.name);
      try {
        await uploadBookMedia(bookId, f, itemId);
      } catch (e) {
        setErrors((all) => [...all, errorMessage(e)]);
      }
    }
    await onDone().catch(() => undefined);
    setBusy(null);
  }
  return (
    <div>
      <button
        type="button"
        disabled={!!busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void add([...e.dataTransfer.files]);
        }}
        className={cn("flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed px-3 text-[13.5px] text-accent-ink", over ? "border-accent bg-accent-soft" : "border-border bg-surface/70 hover:bg-accent-softer")}
      >
        {busy ? <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden /> : <Upload className="size-4 shrink-0" aria-hidden />}
        <span className="truncate">{busy ? `Adding ${busy}…` : label}</span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        aria-label={label}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void add(files);
        }}
      />
      {errors.length ? (
        <ul role="alert" className="mt-1.5 space-y-0.5 text-sm text-danger">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
