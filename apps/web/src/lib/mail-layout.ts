import { DEFAULT_APP_NAME, renameApp } from "@wonder/ui/app-name";
import { EMAIL_LOGO } from "@wonder/ui/email-logo";
import type { MailColors } from "./branding-rules";

/**
 * The one look every email from the app has (docs/emails.md): the logo, a title, a few lines and at most one button, with
 * the same words as plain text beside it. Kept small and honest on purpose, because that is also what keeps an email out of
 * spam: no hidden text, nothing loaded from the web (so no mail app asks "show images?"), and links that go where they say.
 */
export interface MailBody {
  title: string;
  /** Short paragraphs. */
  lines?: string[];
  /** Label and value, one per row. */
  facts?: Array<[string, string] | null>;
  /** Something to type back in, shown large. */
  code?: string;
  /** What somebody else wrote, kept apart from our own words. */
  quote?: string;
  /** The button, and the path it opens in the app. */
  action?: { label: string; path: string };
  /** Smaller words after the button. */
  note?: string;
  /** Why this email came, and where to change that. */
  footer?: { text: string; link?: { label: string; path: string } };
}

/** The brand an email wears: Platform admin › Branding (docs/branding.md), read by mail-brand.ts. */
export interface MailBrand {
  name: string;
  colors: MailColors;
  /** The picture to carry; null when there is none that says the current name, and then the name stands in words. */
  logo: { png: string; width: number; height: number } | null;
}
export const DEFAULT_MAIL_BRAND: MailBrand = {
  name: DEFAULT_APP_NAME,
  // Brand colours (packages/ui tokens): mail apps don't read CSS variables, so they are written out.
  colors: { ink: "#1E1B4B", body: "#4A4668", quiet: "#6B6785", main: "#5B47E0", line: "#E7E1F2", background: "#FBF5EE" },
  logo: EMAIL_LOGO,
};
const SANS = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "'Playfair Display',Georgia,'Times New Roman',serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const multiline = (s: string) => esc(s).replace(/\r?\n/g, "<br>");
const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

const LOGO_ID = "logo@wondercreator";
/** The logo travels inside the email. It has no file name, so mail apps don't list it as an attached file. */
const attached = (png: string) => ({ cid: LOGO_ID, content: Buffer.from(png, "base64"), contentType: "image/png", contentDisposition: "inline" as const, filename: false as const });
const nameInWords = (b: MailBrand) => `<span style="font-family:${SERIF};font-size:24px;line-height:32px;font-weight:600;color:${b.colors.main}">${esc(b.name)}</span>`;

/** Our own words with the app's current name in them. Names, facts and quotes are other people's, and stay as they are. */
const named = (b: MailBody, name: string): MailBody => {
  const t = <T extends string | undefined>(s: T) => (s === undefined ? s : renameApp(s, name)) as T;
  return { ...b, lines: b.lines?.map((l) => t(l)), note: t(b.note), footer: b.footer && { ...b.footer, text: t(b.footer.text) } };
};

/** What to send. `origin` is the app's own address, or "" when it isn't known: then there is nothing to press. */
export function mailLayout(words: MailBody, origin: string, brand: MailBrand = DEFAULT_MAIL_BRAND) {
  const body = named(words, brand.name);
  const { logo } = brand;
  const picture = logo ? `<img src="cid:${LOGO_ID}" width="${logo.width}" height="${logo.height}" alt="${esc(brand.name)}" style="display:block;border:0;font-family:${SERIF};font-size:22px;color:${brand.colors.ink}">` : nameInWords(brand);
  return { text: asText(body, origin, brand.name), html: asHtml(body, origin, picture, brand), attachments: logo ? [attached(logo.png)] : [] };
}

/** The HTML alone, for Supabase, which can't put a picture inside an email: the name in words takes the logo's place. */
export function mailTemplate(words: MailBody, origin: string, brand: MailBrand = DEFAULT_MAIL_BRAND): string {
  return asHtml(named(words, brand.name), origin, nameInWords(brand), brand);
}

function asText(b: MailBody, origin: string, name: string): string {
  const facts = (b.facts ?? []).filter((f) => f !== null).map(([k, v]) => `${k}: ${v}`);
  const link = (l: { label: string; path: string }) => (origin ? `${l.label}: ${origin}${l.path}` : sentence(l.label));
  const footer = b.footer && [b.footer.text, b.footer.link && origin ? link(b.footer.link) : ""].filter(Boolean).join(" ");
  return [sentence(b.title), b.code, ...(b.lines ?? []), facts.join("\n"), b.quote, b.action && link(b.action), b.note, `--\n${footer ? `${footer}\n` : ""}${name}${origin ? `: ${origin}` : ""}`]
    .filter(Boolean)
    .join("\n\n");
}

function asHtml(b: MailBody, origin: string, logo: string, { name, colors }: MailBrand): string {
  const { ink: INK, body: BODY, quiet: QUIET, main: VIOLET, line: LINE, background: CREAM } = colors;
  const facts = (b.facts ?? []).filter((f) => f !== null);
  const p = (inner: string, style = `font-size:16px;line-height:25px;color:${BODY}`) => `<p style="margin:0 0 16px;font-family:${SANS};${style}">${inner}</p>`;
  const a = (l: { label: string; path: string }) => `<a href="${esc(origin + l.path)}" style="color:${VIOLET};text-decoration:underline">${esc(l.label)}</a>`;
  const small = `font-size:13px;line-height:20px;color:${QUIET}`;
  const parts = [
    `<h1 style="margin:0 0 16px;font-family:${SERIF};font-size:26px;line-height:34px;font-weight:600;color:${INK}">${esc(b.title)}</h1>`,
    b.code && `<p style="margin:0 0 16px;padding:14px 18px;background-color:${CREAM};border:1px solid ${LINE};border-radius:12px;font-family:${SANS};font-size:30px;line-height:38px;font-weight:600;letter-spacing:6px;color:${INK}">${esc(b.code)}</p>`,
    ...(b.lines ?? []).map((l) => p(multiline(l))),
    facts.length > 0 &&
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-top:1px solid ${LINE}">${facts
        .map(
          ([k, v]) =>
            `<tr><td valign="top" width="34%" style="padding:10px 12px 10px 0;border-bottom:1px solid ${LINE};font-family:${SANS};${small}">${esc(k)}</td><td valign="top" style="padding:10px 0;border-bottom:1px solid ${LINE};font-family:${SANS};font-size:15px;line-height:21px;color:${INK};word-break:break-word">${multiline(v)}</td></tr>`,
        )
        .join("")}</table>`,
    b.quote && `<p style="margin:0 0 20px;padding:14px 18px;background-color:${CREAM};border-left:3px solid ${VIOLET};font-family:${SANS};font-size:16px;line-height:25px;color:${INK};word-break:break-word">${multiline(b.quote)}</p>`,
    b.action &&
      (origin
        ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px"><tr><td bgcolor="${VIOLET}" style="border-radius:22px;background-color:${VIOLET}"><a href="${esc(origin + b.action.path)}" style="display:inline-block;padding:12px 24px;font-family:${SANS};font-size:15px;line-height:20px;font-weight:600;color:#FFFFFF;text-decoration:none">${esc(b.action.label)}</a></td></tr></table>`
        : p(esc(sentence(b.action.label)))),
    b.note && p(multiline(b.note), small),
  ];
  const footer = [b.footer && `${esc(b.footer.text)}${b.footer.link && origin ? ` ${a(b.footer.link)}` : ""}`, origin ? a({ label: name, path: "" }) : esc(name)].filter(Boolean).join("<br>");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(b.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${CREAM}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CREAM}" style="background-color:${CREAM}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;text-align:left">
<tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;border:1px solid ${LINE};border-radius:20px;padding:24px 28px 12px">
<div style="margin:0 0 20px">${logo}</div>
${parts.filter(Boolean).join("\n")}
</td></tr>
<tr><td style="padding:16px 28px;font-family:${SANS};${small}">${footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}
