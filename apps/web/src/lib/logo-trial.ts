import "server-only";
import sharp from "sharp";
import { appOrigin, fromNamed, smtpConfig, smtpTransport } from "./contact-mail";
import { mailBrand } from "./mail-brand";
import { mailLayout } from "./mail-layout";

/**
 * TEMPORARY (HUB-36, 26 Dec 2026), to be removed with the fix: Gmail's inbox list shows a paperclip on our emails because of
 * the logo inside them, and only a real send can show which part of it does that. Deleting a test account whose address has
 * the tag below sends it four copies of a short email, each with one thing about the logo changed. Nobody else gets them.
 */
export const isLogoTrial = (email: string) => /\+creatorlogos@/i.test(email);

export async function sendLogoTrial(to: string, env: Record<string, string | undefined>): Promise<void> {
  const smtp = smtpConfig(env);
  if (!smtp) return;
  const brand = await mailBrand();
  const transport = smtpTransport(smtp);
  const small = brand.logo && (await sharp(Buffer.from(brand.logo.png, "base64")).resize({ width: 96 }).png({ palette: true, compressionLevel: 9, effort: 10 }).toBuffer());
  const trials: Array<[string, { size?: true; id?: true; name?: true }]> = [
    ["A, small picture", { size: true }],
    ["B, short Content-ID", { id: true }],
    ["C, file name", { name: true }],
    ["D, all three", { size: true, id: true, name: true }],
  ];
  try {
    for (const [label, change] of trials) {
      const mail = { ...mailLayout({ title: `Logo test ${label}`, lines: ["A test of how the logo travels inside an email. Nothing to do."] }, appOrigin(env), brand) };
      const logo = mail.attachments[0];
      if (!logo) return;
      const cid = change.id ? "logo" : logo.cid;
      mail.html = mail.html.replace(`cid:${logo.cid}`, `cid:${cid}`);
      const attachments = [{ ...logo, cid, ...(change.size && small ? { content: small } : {}), ...(change.name ? { filename: "logo.png" } : {}) }];
      await transport.sendMail({ from: fromNamed(smtp, brand.name), to, subject: `[${brand.name}] Logo test ${label}`, ...mail, attachments });
    }
  } finally {
    transport.close();
  }
}
