import "server-only";
import { DEFAULT_APP_NAME } from "@wonder/ui/app-name";
import { EMAIL_LOGO_BOX, getBranding, readBrandFile } from "./branding";
import { mailColors } from "./branding-rules";
import { DEFAULT_MAIL_BRAND, type MailBrand } from "./mail-layout";

/** Loaded only for an uploaded logo: the sign-in emails have to be answered fast (api/v1/auth-email). */
const loadSharp = async () => (await import("sharp")).default;
/** A larger picture puts a paperclip on the email in Gmail's list (docs/emails.md). */
const smallForMail = async (png: Buffer) => (await loadSharp())(png).resize({ width: 96, withoutEnlargement: true }).png({ palette: true, compressionLevel: 9, effort: 10 }).toBuffer();

/** The uploaded logo's bytes, kept on this instance: a name holds its picture's hash, so it never goes stale. */
let kept: { version: string; png: string } | null = null;

/** The app's name, colours and logo for an email, as set in Platform admin › Branding (docs/branding.md). Never throws. */
export async function mailBrand(): Promise<MailBrand> {
  const b = await getBranding();
  const base = { name: b.name, colors: mailColors(b.values) };
  // The supplied logo has the original name and symbol in it: with either changed, the name in words is the honest one.
  if (!b.logo) return { ...base, logo: b.name === DEFAULT_APP_NAME && !b.icon ? DEFAULT_MAIL_BRAND.logo : null };
  if (kept?.version !== b.logo.version) {
    const bytes = await readBrandFile(`logo-${b.logo.version}-email.png`).then((f) => f && smallForMail(f)).catch(() => null);
    if (!bytes) return { ...base, logo: null };
    kept = { version: b.logo.version, png: bytes.toString("base64") };
  }
  const fit = Math.min(EMAIL_LOGO_BOX.width / b.logo.width, EMAIL_LOGO_BOX.height / b.logo.height);
  return { ...base, logo: { png: kept.png, width: Math.round(b.logo.width * fit), height: Math.round(b.logo.height * fit) } };
}
