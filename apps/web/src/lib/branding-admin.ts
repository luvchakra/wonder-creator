import "server-only";
import { createHash } from "node:crypto";
import { DomainError, log } from "@wonder/core";
import { inspectUpload } from "@wonder/core/server";
import { revalidateTag } from "next/cache";
import sharp from "sharp";
import { auditAdmin } from "./admin-audit";
import { BRANDING_COLUMNS, BRANDING_TAG, BUCKET, readRow, rememberBranding, resolveBranding, type Branding, type BrandingRow } from "./branding";
import { colorProblem, type BrandValues } from "./branding-rules";
import { serviceClient } from "./supabase/service";

/**
 * Changing the brand (docs/branding.md): Platform admin › Branding's side of branding.ts, kept apart so pages that only wear
 * the brand never load the picture tools. Every caller has checked for a platform administrator.
 */

/** Read afresh, for the page that changes it. */
export async function brandingNow(): Promise<Branding> {
  try {
    return resolveBranding(await readRow());
  } catch {
    throw new DomainError("provider_unavailable", "Branding couldn't be read just now. Please try again.");
  }
}

async function store(adminCreatorId: string, change: Partial<BrandingRow>, audit: Record<string, string | boolean | null>): Promise<Branding> {
  const service = serviceClient();
  const { data, error } = await service
    .from("platform_branding")
    .upsert({ id: true, ...change, updated_by: adminCreatorId, updated_at: new Date().toISOString() })
    .select(BRANDING_COLUMNS)
    .single();
  if (error) {
    log("error", "branding.save_failed", { code: error.code ?? "unknown" });
    throw new DomainError("provider_unavailable", "It couldn't be saved. Please try again.");
  }
  rememberBranding(data);
  revalidateTag(BRANDING_TAG, { expire: 0 });
  await auditAdmin(service, adminCreatorId, "admin.branding_changed", "platform_branding", null, audit);
  return resolveBranding(data);
}

/** Saves the words and colours; null puts the built-in value back. The caller has checked for a platform administrator. */
export async function saveBranding(adminCreatorId: string, v: BrandValues): Promise<Branding> {
  const problem = colorProblem(v);
  if (problem) throw new DomainError("validation", problem.message);
  return store(
    adminCreatorId,
    {
      name: v.name,
      short_name: v.shortName,
      tagline: v.tagline,
      description: v.description,
      main_color: v.mainColor,
      highlight_color: v.highlightColor,
      background_color: v.backgroundColor,
      text_color: v.textColor,
    },
    { ...v },
  );
}

export const BRAND_PICTURES = ["logo", "icon"] as const;
export type BrandPicture = (typeof BRAND_PICTURES)[number];
export const BRAND_PICTURE_MAX_BYTES = 4 * 1024 * 1024;

const EMAIL_LOGO_WIDTH = 96;
const PNG = { compressionLevel: 9, palette: true, quality: 95 } as const;
const open = (bytes: Uint8Array) => sharp(bytes, { failOn: "error", limitInputPixels: 40_000_000 }).rotate();

/** The logo, for pages (see-through where it was) and for emails (on white, so it survives a mail app's dark mode). */
export async function logoFiles(bytes: Uint8Array): Promise<{ files: Record<string, Buffer>; width: number; height: number }> {
  const page = await open(bytes).trim({ threshold: 1 }).resize({ width: 1200, height: 360, fit: "inside", withoutEnlargement: true }).png(PNG).toBuffer({ resolveWithObject: true });
  const { width, height } = page.info;
  if (height < 40 || width < 40) throw new DomainError("validation", "That logo is too small to look sharp. Use one at least 120 pixels high.");
  if (width / height > 12 || height / width > 2) throw new DomainError("validation", "That picture's shape doesn't work as a logo. Use one that is wider than it is tall.");
  // Small, because a larger picture puts a paperclip on the email in Gmail's list (docs/emails.md). Made here, not when an
  // email is sent: the error alert is part of every function, and would pack sharp into each (docs/performance.md).
  const email = await sharp(page.data)
    .resize({ width: EMAIL_LOGO_WIDTH, withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .png({ palette: true, compressionLevel: 9, effort: 10 })
    .toBuffer();
  return { files: { "": page.data, "-email": email }, width, height };
}

/** The square icon in every size the browser, the home screen and the app itself ask for. */
export async function iconFiles(bytes: Uint8Array): Promise<{ files: Record<string, Buffer> }> {
  const { width = 0, height = 0 } = await open(bytes).toBuffer({ resolveWithObject: true }).then((r) => r.info);
  if (Math.min(width, height) < 192) throw new DomainError("validation", "That icon is too small to look sharp. Use one at least 512 by 512 pixels.");
  if (Math.abs(width - height) > Math.max(width, height) * 0.02) throw new DomainError("validation", "The icon needs to be square.");
  const at = (size: number) => open(bytes).resize({ width: size, height: size, fit: "cover" });
  const { isOpaque } = await sharp(bytes).stats();
  // Phones cut their own shape out of the icon, so it has to fill the square: one with see-through parts stands on white.
  const full = async (size: number) => {
    if (isOpaque) return at(size).png(PNG).toBuffer();
    const inner = Math.round(size * 0.76);
    const pad = Math.floor((size - inner) / 2);
    return sharp(await at(inner).flatten({ background: "#ffffff" }).png().toBuffer())
      .extend({ top: pad, left: pad, bottom: size - inner - pad, right: size - inner - pad, background: "#ffffff" })
      .png(PNG)
      .toBuffer();
  };
  const [s192, s512, apple, m192, m512] = await Promise.all([at(192).png(PNG).toBuffer(), at(512).png(PNG).toBuffer(), full(180), full(192), full(512)]);
  return { files: { "-192": s192, "-512": s512, "-apple": apple, "-full192": m192, "-full512": m512 } };
}

/** Replaces the logo or the icon with an uploaded picture. The file is checked and drawn again; nothing of it is kept as sent. */
export async function saveBrandPicture(adminCreatorId: string, kind: BrandPicture, file: File): Promise<Branding> {
  if (file.size > BRAND_PICTURE_MAX_BYTES) throw new DomainError("payload_too_large", "The picture can be up to 4 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = await inspectUpload(bytes, file.name).catch(() => null);
  if (!info || !["image/png", "image/webp", "image/jpeg"].includes(info.mime)) throw new DomainError("unsupported_media", "Use a PNG, WebP or JPEG picture.");
  let made: { files: Record<string, Buffer>; width?: number; height?: number };
  try {
    made = kind === "logo" ? await logoFiles(bytes) : await iconFiles(bytes);
  } catch (e) {
    if (e instanceof DomainError) throw e;
    throw new DomainError("unsupported_media", "We couldn't read that picture. Try saving it again as a PNG.");
  }
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const storage = serviceClient().storage.from(BUCKET);
  const sent = await Promise.all(Object.entries(made.files).map(([suffix, body]) => storage.upload(`${kind}-${version}${suffix}.png`, body, { contentType: "image/png", upsert: true })));
  const failed = sent.find((r) => r.error);
  if (failed) {
    log("error", "branding.upload_failed", { kind, error: failed.error!.message.slice(0, 200) });
    throw new DomainError("provider_unavailable", "The picture couldn't be saved. Please try again.");
  }
  return store(adminCreatorId, kind === "logo" ? { logo: { version, width: made.width!, height: made.height! } } : { icon: { version } }, { picture: kind, version });
}

/** Back to the supplied artwork. Files stay: pages and emails already out may still show them. */
export async function clearBrandPicture(adminCreatorId: string, kind: BrandPicture): Promise<Branding> {
  return store(adminCreatorId, kind === "logo" ? { logo: null } : { icon: null }, { picture: kind, version: null });
}
