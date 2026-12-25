import "server-only";
import { log } from "@wonder/core";
import type { Tables } from "@wonder/db";
import type { AppBrand } from "@wonder/ui";
import { renameApp } from "@wonder/ui/app-name";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { brandFile, DEFAULTS, shortNameFor, type BrandIcon, type BrandLogo, type BrandValues } from "./branding-rules";
import { serviceClient, serviceConfigured } from "./supabase/service";

/**
 * The app's name, words, logo, icon and colours (docs/branding.md): what a platform administrator set in Platform admin ›
 * Branding, else what the app was built with. Every page needs it, static ones included, so it's kept in Next's shared
 * cache under one tag, and a save empties that tag (branding-admin.ts): pages everywhere are made again with the new brand.
 */

export const BRANDING_TAG = "branding";
export const BUCKET = "brand";

export interface Branding {
  values: BrandValues;
  logo: BrandLogo | null;
  icon: BrandIcon | null;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
}

export type BrandingRow = Pick<Tables<"platform_branding">, "name" | "short_name" | "tagline" | "description" | "main_color" | "highlight_color" | "background_color" | "text_color" | "logo" | "icon">;
export const BRANDING_COLUMNS = "name, short_name, tagline, description, main_color, highlight_color, background_color, text_color, logo, icon";

export function resolveBranding(r: BrandingRow | null): Branding {
  const values: BrandValues = {
    name: r?.name ?? null,
    shortName: r?.short_name ?? null,
    tagline: r?.tagline ?? null,
    description: r?.description ?? null,
    mainColor: r?.main_color ?? null,
    highlightColor: r?.highlight_color ?? null,
    backgroundColor: r?.background_color ?? null,
    textColor: r?.text_color ?? null,
  };
  return {
    values,
    logo: (r?.logo as unknown as BrandLogo | null) ?? null,
    icon: (r?.icon as unknown as BrandIcon | null) ?? null,
    name: values.name ?? DEFAULTS.name,
    shortName: shortNameFor(values.name, values.shortName),
    tagline: values.tagline ?? DEFAULTS.tagline,
    description: values.description ?? DEFAULTS.description,
  };
}

class Unreadable extends Error {}

export async function readRow(): Promise<BrandingRow | null> {
  const { data, error } = await serviceClient().from("platform_branding").select(BRANDING_COLUMNS).maybeSingle();
  if (error) {
    log("warn", "branding.unreadable", { code: error.code ?? "unknown" });
    throw new Unreadable();
  }
  return data;
}
/** A failed read throws, so it is never what gets remembered. */
const remembered = unstable_cache(readRow, ["platform-branding"], { tags: [BRANDING_TAG], revalidate: 3600 });
/** If the database can't be asked, the app keeps the brand it last knew. */
let lastKnown: BrandingRow | null = null;

/** What was just saved here is known here at once, whatever the shared cache is doing. */
export function rememberBranding(row: BrandingRow): void {
  lastKnown = row;
}

/** The brand for this request. Never throws: a page is worth more than its logo. */
export const getBranding = cache(async (): Promise<Branding> => {
  try {
    if (!serviceConfigured()) return resolveBranding(null);
    lastKnown = await remembered().catch((e: unknown) => {
      // Outside a request (an error reported by the server itself) there is no shared cache to ask.
      if (e instanceof Unreadable) throw e;
      return readRow();
    });
  } catch {
    /* logged above */
  }
  return resolveBranding(lastKnown);
});

/** What the browser gets (`AppBrandProvider`). */
export function clientBrand(b: Branding): AppBrand {
  return {
    name: b.name,
    tagline: b.tagline,
    logo: b.logo ? { src: brandFile(`logo-${b.logo.version}`), width: b.logo.width, height: b.logo.height } : null,
    icon: b.icon ? { src: brandFile(`icon-${b.icon.version}-192`) } : null,
  };
}

/** Puts the app's current name into our own words, on the server. `useBrandText` does the same in the browser. */
export async function brandText(): Promise<(text: string) => string> {
  const { name } = await getBranding();
  return (text) => renameApp(text, name);
}

/** The same for a whole structure of our own words, such as Help. */
export function renameAll<T>(value: T, name: string): T {
  if (name === DEFAULTS.name) return value;
  if (typeof value === "string") return renameApp(value, name) as T;
  if (Array.isArray(value)) return value.map((v) => renameAll(v, name)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renameAll(v, name)])) as T;
  return value;
}

/** Emails show the logo about this large; the picture is twice that, so it stays sharp. */
export const EMAIL_LOGO_BOX = { width: 220, height: 44 };

const FILE = /^(logo|icon)-[0-9a-f]{16}(-(email|192|512|apple|full192|full512))?\.png$/;

/** One uploaded picture's bytes, or null. */
export async function readBrandFile(name: string): Promise<Buffer | null> {
  if (!FILE.test(name) || !serviceConfigured()) return null;
  const { data } = await serviceClient().storage.from(BUCKET).download(name);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}
