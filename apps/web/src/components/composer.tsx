"use client";
import { tooBig } from "@wonder/core/upload-limits";
import { Button, IconButton, cn, useDictation } from "@wonder/ui";
import { ArrowRight, Camera, FileText, Link2, Mic, MicOff, Paperclip, PenLine, Square, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export interface ComposerPayload {
  message: string;
  files: File[];
  urls: string[];
  voiceNotes: File[];
  photos: File[];
  inputMode: "text" | "voice";
}

/** Text put in the composer from outside. With `add` it goes in front of what is there, with any files: a send that failed. */
export type ComposerSeed = { key: number; text: string } & ({ add?: false } | ({ add: true } & Partial<Omit<ComposerPayload, "message" | "inputMode">>));

/**
 * The universal composer: one surface for thoughts, voice, files, links and photos.
 * It never asks the creator to choose an "artifact type" first.
 */
export function Composer({
  onSubmit,
  busy,
  placeholder = "Share a thought, idea, file, link or just start talking…",
  compact,
  autoFocus,
  className,
  prompt,
  seed,
  clearOnSend,
}: {
  /** Resolve to `false` when it wasn't sent, and what was written stays. */
  onSubmit: (p: ComposerPayload) => Promise<void | false> | void;
  busy?: boolean;
  placeholder?: string;
  compact?: boolean;
  autoFocus?: boolean;
  className?: string;
  prompt?: string;
  /** Text to put in the composer from outside (e.g. a tapped example). A new `key` replaces the text again. */
  seed?: ComposerSeed | null;
  /** Empty the composer the moment it is sent (a chat shows the message itself). The parent puts it back with `seed` if sending fails. */
  clearOnSend?: boolean;
}) {
  const [text, setText] = useState(prompt ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [voiceNotes, setVoiceNotes] = useState<File[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  // A new seed is taken in while rendering, not in an effect.
  const [seenSeed, setSeenSeed] = useState(seed?.key ?? null);
  if (seed && seed.key !== seenSeed) {
    setSeenSeed(seed.key);
    if (seed.add) {
      setText((t) => [seed.text, t].filter((x) => x.trim()).join("\n\n"));
      setFiles((x) => [...(seed.files ?? []), ...x]);
      setPhotos((x) => [...(seed.photos ?? []), ...x]);
      setVoiceNotes((x) => [...(seed.voiceNotes ?? []), ...x]);
      setUrls((x) => [...new Set([...(seed.urls ?? []), ...x])]);
    } else setText(seed.text);
  }
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [voiceUsed, setVoiceUsed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const uid = useId();
  const ids = { text: `composer-text-${uid}`, files: `composer-files-${uid}`, camera: `composer-camera-${uid}` };
  const dictation = useDictation(setText);
  const dictating = dictation.listening;
  const mediaRef = useRef<MediaRecorder | null>(null);

  useEffect(
    () => () => {
      mediaRef.current?.stop();
    },
    [],
  );
  // After a seed lands, focus the text with the cursor at the end so the creator can keep typing or just send.
  useEffect(() => {
    if (!seed) return;
    const el = document.getElementById(ids.text) as HTMLTextAreaElement | null;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [seed, ids.text]);

  const canSend = !busy && (text.trim() || files.length || photos.length || voiceNotes.length || urls.length);

  async function submit() {
    if (!canSend) return;
    const payload: ComposerPayload = { message: text.trim(), files, urls, voiceNotes, photos, inputMode: voiceUsed ? "voice" : "text" };
    dictation.stop();
    if (clearOnSend) clear();
    if ((await onSubmit(payload)) !== false && !clearOnSend) clear();
  }

  function clear() {
    setText("");
    setFiles([]);
    setPhotos([]);
    setVoiceNotes([]);
    setUrls([]);
    setVoiceUsed(false);
  }

  function toggleDictation() {
    if (!dictating) {
      setNotice(null);
      setVoiceUsed(true);
    }
    dictation.toggle(text);
  }

  async function toggleRecording() {
    if (recording) {
      mediaRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = mr.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const f = new File(chunks, `Voice note ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.${ext}`, { type });
        setVoiceNotes((v) => [...v, f]);
        setRecording(false);
        setNotice(null);
      };
      mediaRef.current = mr;
      mr.start();
      setRecording(true);
      setNotice("Recording a voice note… press stop when you're done.");
    } catch {
      setNotice("We couldn't access your microphone. Check your browser permissions.");
    }
  }

  /** Keep what was chosen; a file that is too big is named now, not after it was sent. */
  function choose(input: HTMLInputElement, add: typeof setFiles) {
    const chosen = Array.from(input.files ?? []);
    input.value = "";
    const refused = chosen.flatMap((f) => (tooBig(f) ? [`${f.name}: ${tooBig(f)}`] : []));
    add((f) => [...f, ...chosen.filter((x) => !tooBig(x))].slice(0, 12));
    setNotice(refused.length ? refused.join(" ") : null);
  }

  function addLink() {
    const v = (linkDraft ?? "").trim();
    if (!v) return setLinkDraft(null);
    try {
      const u = new URL(v.startsWith("http") ? v : `https://${v}`);
      setUrls((x) => [...new Set([...x, u.toString()])].slice(0, 20));
      setLinkDraft(null);
    } catch {
      setNotice("That doesn't look like a link.");
    }
  }

  const chips = [
    ...files.map((f, i) => ({ key: `f${i}`, label: f.name, icon: <FileText className="size-3.5" aria-hidden />, remove: () => setFiles((x) => x.filter((_, j) => j !== i)) })),
    ...photos.map((f, i) => ({ key: `p${i}`, label: f.name || "Photo", icon: <Camera className="size-3.5" aria-hidden />, remove: () => setPhotos((x) => x.filter((_, j) => j !== i)) })),
    ...voiceNotes.map((f, i) => ({ key: `v${i}`, label: f.name, icon: <Mic className="size-3.5" aria-hidden />, remove: () => setVoiceNotes((x) => x.filter((_, j) => j !== i)) })),
    ...urls.map((u, i) => ({ key: `u${i}`, label: u.replace(/^https?:\/\//, ""), icon: <Link2 className="size-3.5" aria-hidden />, remove: () => setUrls((x) => x.filter((_, j) => j !== i)) })),
  ];

  const actions = [
    { key: "write", label: "Write", icon: PenLine, active: false },
    { key: "talk", label: dictating ? "Stop" : "Talk", icon: dictating ? MicOff : Mic, active: dictating },
    { key: "files", label: "Add files", icon: Paperclip, active: false },
    { key: "link", label: "Add link", icon: Link2, active: false },
    { key: "photo", label: "Take a photo", icon: Camera, active: false },
  ] as const;

  function handleAction(key: (typeof actions)[number]["key"]) {
    if (key === "write") document.getElementById(ids.text)?.focus();
    else if (key === "talk") toggleDictation();
    else if (key === "files") document.getElementById(ids.files)?.click();
    else if (key === "link") setLinkDraft(linkDraft === null ? "" : null);
    else document.getElementById(ids.camera)?.click();
  }

  return (
    <div className={cn("rounded-3xl border border-border-soft bg-surface shadow-[var(--shadow-card)]", className)}>
      <label htmlFor={ids.text} className="sr-only">
        What are you thinking about?
      </label>
      <textarea
        id={ids.text}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => {
          if (dictating) dictation.stop();
          setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
        onPaste={(e) => {
          const pasted = Array.from(e.clipboardData.files ?? []);
          if (pasted.length) {
            e.preventDefault();
            setFiles((f) => [...f, ...pasted].slice(0, 12));
          }
        }}
        rows={compact ? 2 : 3}
        placeholder={placeholder}
        className="block w-full resize-none rounded-t-3xl bg-transparent px-5 pt-4 text-[16px] leading-relaxed text-ink placeholder:text-ink-subtle/80 focus:outline-none"
      />
      {chips.length ? (
        <ul className="flex flex-wrap gap-2 px-4 pb-1" aria-label="Attachments">
          {chips.map((c) => (
            <li key={c.key} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-accent-softer py-1 pl-3 pr-1 text-sm text-ink-muted">
              {c.icon}
              <span className="max-w-[16rem] truncate">{c.label}</span>
              <button type="button" onClick={c.remove} aria-label={`Remove ${c.label}`} className="inline-flex size-7 items-center justify-center rounded-full hover:bg-white">
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {linkDraft !== null ? (
        <div className="flex gap-2 px-4 pb-2">
          <input
            autoFocus
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLink();
              }
            }}
            placeholder="Paste a link (web page, YouTube, PDF…)"
            aria-label="Link"
            className="h-10 min-w-0 flex-1 rounded-full border border-border px-4 text-sm focus:border-accent focus:outline-none"
          />
          <Button size="sm" variant="soft" onClick={addLink}>
            Add
          </Button>
        </div>
      ) : null}
      {dictation.notice ?? notice ? (
        <p className="px-5 pb-1 text-sm text-ink-muted" role="status">
          {dictation.notice ?? notice}
        </p>
      ) : null}
      <div className="flex items-center gap-1 px-2 pb-2 pt-1 sm:px-3">
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => handleAction(a.key)}
              aria-pressed={a.active}
              className={cn(
                "flex min-h-11 shrink-0 flex-col items-center justify-center rounded-2xl px-2.5 text-[11px] text-ink-muted hover:bg-surface-muted sm:min-w-16",
                a.active && "bg-accent-soft text-accent-ink",
              )}
            >
              <a.icon className="size-[18px]" aria-hidden />
              <span className={cn(compact && "sr-only sm:not-sr-only")}>{a.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={toggleRecording}
            aria-pressed={recording}
            className={cn(
              "flex min-h-11 shrink-0 flex-col items-center justify-center rounded-2xl px-2.5 text-[11px] text-ink-muted hover:bg-surface-muted sm:min-w-16",
              recording && "bg-danger-soft text-danger",
            )}
          >
            {recording ? <Square className="size-[18px]" aria-hidden /> : <Mic className="size-[18px]" aria-hidden />}
            <span className={cn(compact && "sr-only sm:not-sr-only")}>{recording ? "Stop note" : "Voice note"}</span>
          </button>
        </div>
        <IconButton label="Send" onClick={() => void submit()} disabled={!canSend} className={cn("size-12 bg-accent text-white hover:bg-accent-ink disabled:bg-accent/40")}>
          {busy ? <span className="size-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden /> : <ArrowRight className="size-5" aria-hidden />}
        </IconButton>
      </div>
      <input
        id={ids.files}
        type="file"
        multiple
        hidden
        accept="image/*,audio/*,video/*,application/pdf,.txt,.md,.docx"
        onChange={(e) => choose(e.currentTarget, setFiles)}
      />
      <input id={ids.camera} type="file" hidden accept="image/*" onChange={(e) => choose(e.currentTarget, setPhotos)} />
    </div>
  );
}
