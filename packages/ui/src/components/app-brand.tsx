"use client";
import * as React from "react";
import { cn } from "../cn";
import { DEFAULT_APP_NAME, DEFAULT_TAGLINE, renameApp } from "../brand/app-name";
import { KIT } from "../brand/kit";

/**
 * The app's name, tagline and pictures as set in Platform admin › Branding (docs/branding.md), resolved on the server and
 * given to every page by the root layout. `logo` and `icon` are null while the supplied artwork is used.
 */
export interface AppBrand {
  name: string;
  tagline: string;
  logo: { src: string; width: number; height: number } | null;
  icon: { src: string } | null;
}
const Ctx = React.createContext<AppBrand>({ name: DEFAULT_APP_NAME, tagline: DEFAULT_TAGLINE, logo: null, icon: null });

export function AppBrandProvider({ value, children }: { value: AppBrand; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAppBrand = () => React.useContext(Ctx);

/** The app's name inside a sentence. */
export function AppName() {
  return <>{useAppBrand().name}</>;
}

/** Puts the app's current name into our own words (never into what a person wrote). */
export function useBrandText(): (text: string) => string {
  const { name } = useAppBrand();
  return React.useCallback((text: string) => renameApp(text, name), [name]);
}

/**
 * The app's logo: `primary` — symbol + wordmark; `mark` — the symbol alone; `stacked` — symbol above the wordmark. Unless
 * Branding says otherwise it is the owner-supplied Vector Kit file (SVG, never redrawn). An uploaded logo replaces it. With
 * a new name or icon but no logo uploaded, the supplied wordmark would say the wrong thing, so the symbol stands beside the
 * name in the display type. The kit's tagline lock-ups aren't used: the owner chose "Ideas Become Real." (<Tagline>).
 */
export function Logo({ variant = "primary", height = 40, className }: { variant?: "primary" | "mark" | "stacked"; height?: number; className?: string }) {
  const { name, logo, icon } = useAppBrand();
  const original = !logo && !icon && name === DEFAULT_APP_NAME;
  const symbol = icon ? { src: icon.src, width: 1, height: 1, round: true } : { src: KIT.logo.symbol.svg, width: KIT.logo.symbol.width, height: KIT.logo.symbol.height, round: false };
  if (variant !== "mark" && !logo && !original) {
    const size = variant === "stacked" ? Math.round(height * 0.6) : height;
    return (
      <span role="img" aria-label={name} className={cn("select-none", className)}>
        <span className={cn("flex max-w-full items-center", variant === "stacked" ? "flex-col gap-1" : "gap-2")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={symbol.src} width={size} height={size} alt="" className={cn("shrink-0", symbol.round && "rounded-[22%]")} draggable={false} />
          <span className="min-w-0 truncate font-display font-semibold leading-tight text-ink" style={{ fontSize: Math.round(height * 0.46) }}>
            {name}
          </span>
        </span>
      </span>
    );
  }
  const supplied = { primary: KIT.logo.logoNoTagline, mark: KIT.logo.symbol, stacked: KIT.logo.logoStacked }[variant];
  const a = variant === "mark" ? (icon ? symbol : (logo ?? symbol)) : (logo ?? { src: supplied.svg, width: supplied.width, height: supplied.height });
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={a.src}
      width={Math.round((a.width / a.height) * height)}
      height={height}
      alt={name}
      // An uploaded logo can be any shape: a wide one shrinks to fit instead of pushing the page aside.
      className={cn("block select-none", !original && "h-auto max-w-full object-contain object-left", variant === "mark" && (icon ? "rounded-[22%]" : logo && "max-w-28"), className)}
      style={original ? undefined : { maxHeight: height }}
      draggable={false}
    />
  );
}

/** The brand tagline as live Playfair text; its longest word carries the brand gradient ("Ideas Become Real."). */
export function Tagline({ className }: { className?: string }) {
  const { tagline } = useAppBrand();
  const words = tagline.split(" ");
  const accent = words.reduce((best, w, i) => (w.length > words[best]!.length ? i : best), 0);
  return (
    <p className={cn("font-display text-ink", className)}>
      {words.slice(0, accent).join(" ")}
      {accent ? " " : ""}
      <span className="text-brand-gradient">{words[accent]}</span>
      {accent < words.length - 1 ? " " : ""}
      {words.slice(accent + 1).join(" ")}
    </p>
  );
}
