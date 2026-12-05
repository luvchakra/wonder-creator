import { KIT, cn } from "@wonder/ui";

/**
 * A book's cover (docs/books.md). The book's own cover when it carries one; otherwise a painted jacket set in type —
 * a wash from the Vector Kit chosen by the title (always the same one for the same book), paper grain, and the title
 * in Playfair. Never a grey box. The spine highlight and layered shadow make it sit like a book, not a tile.
 */
const WASHES = [KIT.wash.washLavender, KIT.wash.washPeach, KIT.wash.washSage, KIT.wash.washRose, KIT.wash.washLilacSky, KIT.wash.washMint, KIT.wash.washCream] as const;
const INKS = ["#3b2f73", "#7a3b1d", "#2f5140", "#7a2947", "#2e3f7a", "#1f5a52", "#5a4630"] as const;

export function jacketIndex(title: string): number {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
  return h % WASHES.length;
}

export function BookCover({ title, author, src, className, priority = false, size = "md" }: { title: string; author?: string | null; src?: string | null; className?: string; priority?: boolean; size?: "sm" | "md" | "lg" }) {
  const i = jacketIndex(title);
  return (
    <span
      className={cn(
        "relative block aspect-[2/3] overflow-hidden rounded-[3px_8px_8px_3px] bg-surface-muted",
        "shadow-[0_1px_1px_rgb(30_27_75/0.10),0_6px_14px_-4px_rgb(30_27_75/0.22),0_18px_32px_-14px_rgb(30_27_75/0.28)]",
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={400} height={600} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" className="size-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex flex-col justify-between bg-[#fbf3ea] p-[9%]" style={{ color: INKS[i] }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={WASHES[i]!.svg} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full scale-150 object-cover opacity-90" />
          <span aria-hidden className="pointer-events-none absolute inset-0 opacity-40 mix-blend-multiply" style={{ backgroundImage: `url(${KIT.texture.texturePaper.svg})`, backgroundSize: "256px" }} />
          <span aria-hidden className="relative block h-px w-8 bg-current opacity-50" />
          <span className="relative">
            <span className={cn("line-clamp-5 block font-display font-semibold leading-[1.12] [overflow-wrap:anywhere]", size === "lg" ? "text-[26px]" : size === "sm" ? "text-[12px]" : "text-[clamp(14px,4.6vw,19px)]")}>{title}</span>
            {author ? <span className={cn("mt-[0.5em] line-clamp-2 block font-display italic opacity-80", size === "lg" ? "text-[15px]" : size === "sm" ? "text-[9px]" : "text-[12px]")}>{author}</span> : null}
          </span>
        </span>
      )}
      {/* The spine: a soft highlight and crease down the bound edge. */}
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[7%] bg-gradient-to-r from-black/15 via-white/25 to-transparent" />
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/[0.06]" />
    </span>
  );
}
