import { cn } from "@wonder/ui";
import { Fragment, type ReactNode } from "react";
import { parseChatText, type Block, type Inline } from "@/lib/chat-text";

/** What CreativeMind says, with its light Markdown shown as formatting (never as HTML). */
export function ChatText({ text, className }: { text: string; className?: string }) {
  return <div className={cn("space-y-3 break-words text-[15px] leading-relaxed text-ink", className)}>{parseChatText(text).map(draw)}</div>;
}

function inline(parts: Inline[]): ReactNode {
  return parts.map((p, i) => {
    if (typeof p === "string") return <Fragment key={i}>{p}</Fragment>;
    if (p.mark === "bold") return <strong key={i} className="font-semibold">{inline(p.children)}</strong>;
    if (p.mark === "italic") return <em key={i}>{inline(p.children)}</em>;
    return <code key={i} className="rounded bg-surface-muted px-1 py-0.5 text-[0.9em]">{inline(p.children)}</code>;
  });
}

const INDENT = ["", "ml-5", "ml-10", "ml-14"];

function draw(b: Block, key: number): ReactNode {
  switch (b.kind) {
    case "heading":
      return <h3 key={key} className="pt-1 font-display text-lg leading-snug text-ink">{inline(b.inline)}</h3>;
    case "quote":
      return <blockquote key={key} className="space-y-3 border-l-2 border-accent/40 pl-3 font-display text-[16px]">{b.blocks.map(draw)}</blockquote>;
    case "list": {
      const List = b.ordered ? "ol" : "ul";
      let n = b.start;
      return (
        <List key={key} className={cn("space-y-1 pl-6", b.ordered ? "list-decimal" : "list-disc")}>
          {b.items.map((x, i) => (
            <li key={i} value={b.ordered && !x.depth ? n++ : undefined} className={cn("whitespace-pre-wrap", INDENT[x.depth], x.depth && b.ordered && "list-none")}>
              {inline(x.inline)}
            </li>
          ))}
        </List>
      );
    }
    case "code":
      return <pre key={key} className="overflow-x-auto rounded-xl bg-surface-muted p-3 text-sm">{b.text}</pre>;
    case "rule":
      return <hr key={key} className="border-border-soft" />;
    default:
      return <p key={key} className="whitespace-pre-wrap">{inline(b.inline)}</p>;
  }
}
