"use client";
import NextLink, { useLinkStatus } from "next/link";
import { useEffect, useState, type ComponentProps } from "react";

/** Says that a page is on its way (a thin line at the top, `globals.css`): it may not have been fetched before the tap. */
function OnItsWay() {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    document.documentElement.dataset.opening = "";
    return () => void delete document.documentElement.dataset.opening;
  }, [pending]);
  return null;
}

type Props = ComponentProps<typeof NextLink>;

/**
 * The app's link. Next's own fetches every page it can see a link to, and each of those is server work: about 17 requests
 * per page opened, against 3 for the page itself (measured 27 Dec 2026, docs/performance.md › Server use). This one fetches
 * a page only when someone is about to open it: the pointer or focus reaches the link, or a finger touches it.
 */
export default function Link({ children, prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: Props) {
  const [wanted, setWanted] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={prefetch ?? (wanted ? null : false)}
      onPointerEnter={(e) => {
        setWanted(true);
        onPointerEnter?.(e);
      }}
      onTouchStart={(e) => {
        setWanted(true);
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        setWanted(true);
        onFocus?.(e);
      }}
    >
      {children}
      <OnItsWay />
    </NextLink>
  );
}
