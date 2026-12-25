"use client";
import { Mic, Square } from "lucide-react";
import * as React from "react";
import { cn } from "../cn";
import { placeWords } from "./place-words";
import { DICTATION_LISTENING, DICTATION_UNAVAILABLE, useDictation } from "./use-dictation";

export interface DictatedTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Classes for the box around the text area and its mic (outer margins go here). */
  boxClassName?: string;
  /** Keep the words clear of the mic on the right (default). Turn off where the text already starts below it. */
  roomForMic?: boolean;
}

/** Change the value the way typing does, so React's `onChange` (state, limits, autosave) runs as usual. */
function typeInto(el: HTMLTextAreaElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * A text area with a small mic in its top right corner. Tap it and speak: the words go in at the cursor (at the end when
 * the box wasn't being written in) through the box's own `onChange`. Typing, leaving the box or the page changing its text
 * ends dictation, so nothing is written over and nothing lands after Send. A read-only or disabled box has no mic.
 */
export const DictatedTextarea = React.forwardRef<HTMLTextAreaElement, DictatedTextareaProps>(function DictatedTextarea({ className, boxClassName, roomForMic = true, onChange, onBlur, placeholder, ...props }, ref) {
  const el = React.useRef<HTMLTextAreaElement | null>(null);
  React.useImperativeHandle(ref, () => el.current as HTMLTextAreaElement, []);
  const place = React.useRef({ before: "", after: "", expected: "" });
  const writing = React.useRef(false);
  const stopRef = React.useRef<() => void>(() => {});

  const onWords = React.useCallback((spoken: string) => {
    const box = el.current;
    const p = place.current;
    if (!box || box.disabled || box.readOnly || box.value !== p.expected) {
      stopRef.current();
      return;
    }
    const { text, caret } = placeWords(p.before, spoken, p.after, box.maxLength > 0 ? box.maxLength : undefined);
    if (text === box.value) return;
    p.expected = text;
    writing.current = true;
    typeInto(box, text);
    writing.current = false;
    box.setSelectionRange(caret, caret);
    if (!p.after) box.scrollTop = box.scrollHeight;
  }, []);

  const { listening, notice, toggle, stop, clearNotice } = useDictation(onWords);
  React.useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  const start = () => {
    const box = el.current;
    if (!box) return;
    if (!listening) {
      const inUse = document.activeElement === box;
      const from = inUse ? box.selectionStart : box.value.length;
      const to = inUse ? box.selectionEnd : box.value.length;
      place.current = { before: box.value.slice(0, from), after: box.value.slice(to), expected: box.value };
      box.focus({ preventScroll: true });
    }
    toggle("");
  };

  const mic = !props.disabled && !props.readOnly;
  const problem = notice && notice !== DICTATION_LISTENING ? (notice === DICTATION_UNAVAILABLE ? "Dictation isn't available in this browser. You can type instead." : notice) : null;

  return (
    <span className={cn("relative block", boxClassName)}>
      <textarea
        ref={el}
        placeholder={listening ? "Listening…" : placeholder}
        className={cn("block", className, mic && roomForMic && "pr-12")}
        onChange={(e) => {
          if (!writing.current) {
            if (listening) stop();
            if (notice) clearNotice();
          }
          onChange?.(e);
        }}
        onBlur={(e) => {
          // The browser's own microphone question takes focus from the window, not from the box: keep listening then.
          if (document.activeElement !== e.currentTarget) stop();
          onBlur?.(e);
        }}
        {...props}
      />
      {mic ? (
        <button
          type="button"
          aria-label={listening ? "Stop dictating" : "Dictate"}
          aria-pressed={listening}
          // The box keeps its cursor while the mic is tapped.
          onMouseDown={(e) => e.preventDefault()}
          onClick={start}
          className="group absolute right-0.5 top-0 inline-flex size-11 items-center justify-center rounded-full text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-accent"
        >
          <span className={cn("inline-flex size-8 items-center justify-center rounded-full group-hover:bg-accent-softer", listening && "bg-accent text-white group-hover:bg-accent-ink")}>
            {listening ? <Square className="size-3.5 fill-current" aria-hidden /> : <Mic className="size-[18px]" aria-hidden />}
          </span>
        </button>
      ) : null}
      <span role="status" className={problem ? "mt-1 block text-[13px] font-normal text-ink-muted" : "sr-only"}>
        {listening ? DICTATION_LISTENING : problem}
      </span>
    </span>
  );
});
