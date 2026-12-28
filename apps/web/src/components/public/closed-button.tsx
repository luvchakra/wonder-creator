import { buttonClasses, cn } from "@wonder/ui";

/** A way in that isn't open yet: grey, in words too, and nothing happens when it is pressed (docs/coming-soon.md). */
export function ClosedButton({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <button type="button" disabled className={cn(buttonClasses({ size: "lg" }), "bg-none bg-[#e4e0da] text-[#5c5866] shadow-none disabled:opacity-100", className)}>
      {children}
    </button>
  );
}
