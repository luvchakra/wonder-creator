"use client";
import { buttonClasses } from "@wonder/ui";
import { ExternalLink } from "lucide-react";
import { Suspense, use } from "react";
import type { YouTubePlayback } from "@/lib/youtube";

/**
 * YouTube's own small-use icon, exactly as supplied (packages/ui/src/brand/ASSETS.md › YouTube icon). Its branding rules
 * ask for it beside every YouTube result, inside a link back to YouTube; the words beside it name the source.
 */
export function YouTubeIcon() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/youtube/youtube-icon-18.svg" alt="" width={26} height={18} className="h-[18px] w-auto shrink-0" />;
}

/**
 * A saved YouTube video. It plays here only when YouTube says it isn't made for children: a player for a children's video
 * may not collect anything, so those (and any we couldn't check) open on YouTube instead.
 */
export function YouTubeVideo({ id, title, playback }: { id: string; title: string | null; playback: Promise<YouTubePlayback> }) {
  return (
    <Suspense fallback={<div className="aspect-video w-full bg-surface-muted" aria-busy="true" />}>
      <Player id={id} title={title} playback={playback} />
    </Suspense>
  );
}

function Player({ id, title, playback }: { id: string; title: string | null; playback: Promise<YouTubePlayback> }) {
  const how = use(playback);
  if (how === "here") {
    return (
      <iframe
        className="aspect-video w-full"
        src={`https://www.youtube-nocookie.com/embed/${id}`}
        title={title ?? "YouTube video"}
        allow="accelerometer; encrypted-media; picture-in-picture"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    );
  }
  return (
    <div className="bg-surface p-5">
      <p className="text-[14px] text-ink-muted">{how === "children" ? "This video is made for children, so it plays on YouTube rather than here." : "This video plays on YouTube."}</p>
      <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer" className={`${buttonClasses({ variant: "secondary", size: "sm" })} mt-3`}>
        <YouTubeIcon /> Watch on YouTube <ExternalLink className="size-4" aria-label="Opens in a new tab" />
      </a>
    </div>
  );
}
