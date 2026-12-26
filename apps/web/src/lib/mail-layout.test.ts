import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mailLayout, mailTemplate, type MailBody } from "./mail-layout";

const ORIGIN = "https://app.example.com";
const TEMPLATES = join(import.meta.dirname, "../../../../supabase/templates");

/** Anything here makes a mail app ask before showing pictures, or a filter suspicious. `cid:` is a part of the email itself. */
function expectNothingFromTheWeb(html: string) {
  // Only real tags: somebody's quoted words are escaped, so they never are one.
  const tags = (html.match(/<[a-z][^>]*>/gi) ?? []).join("\n");
  for (const [, src] of tags.matchAll(/\bsrc\s*=\s*["']?([^"'\s>]*)/gi)) expect(src).toMatch(/^cid:/);
  expect(html).not.toMatch(/srcset|poster=|background=|url\(|@import|@font-face|<(link|iframe|object|embed|video|audio|script|form|svg)\b/i);
  expect(html).not.toMatch(/display:\s*none|visibility:\s*hidden|opacity:\s*0|font-size:\s*[01](px)?[;"]|max-height:\s*0|mso-hide|<!--|\shidden\b/i);
}

const full: MailBody = {
  title: "A title",
  lines: ["First line."],
  facts: [["Where", "/books"], null],
  code: "123456",
  quote: 'Hello <img src=x onerror="a()">\nSecond & last',
  action: { label: "Open it", path: "/books?a=1&b=2" },
  note: "A note.",
  footer: { text: "Don’t want these?", link: { label: "Turn them off", path: "/email-off?c=1" } },
};

describe("the shared look of an email", () => {
  it("says the same thing in plain text and in HTML", () => {
    const { text, html } = mailLayout(full, ORIGIN);
    for (const words of ["A title", "First line.", "/books", "123456", "Open it", "A note.", "Don’t want these?", "Turn them off"]) {
      expect(text).toContain(words);
      expect(html).toContain(words);
    }
    expect(text).toContain(`Open it: ${ORIGIN}/books?a=1&b=2`);
    expect(html).toContain(`href="${ORIGIN}/books?a=1&amp;b=2"`);
  });

  it("never lets somebody's words become markup", () => {
    const { html } = mailLayout({ ...full, title: "<b>x</b>", facts: [["From", "A <a@b.co>"]] }, ORIGIN);
    expect(html).toContain("Hello &lt;img src=x onerror=&quot;a()&quot;&gt;<br>Second &amp; last");
    expect(html).toContain("A &lt;a@b.co&gt;");
    expect(html).not.toContain("<b>x</b>");
  });

  it("keeps to what mail filters trust: our own links, nothing from the web, nothing hidden, small", () => {
    const { html } = mailLayout(full, ORIGIN);
    const addresses = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);
    expect(addresses.length).toBeGreaterThan(0);
    for (const u of addresses) expect(u.startsWith(ORIGIN)).toBe(true);
    expectNothingFromTheWeb(html);
    expect(html.length).toBeLessThan(10_000);
  });

  it("carries its logo inside, without a file name that would list it as an attachment", () => {
    const { html, attachments } = mailLayout(full, ORIGIN);
    expect(attachments).toHaveLength(1);
    expect(attachments[0]).toMatchObject({ contentDisposition: "inline", filename: false });
    expect([...html.matchAll(/src="([^"]*)"/g)].map((m) => m[1])).toEqual([`cid:${attachments[0]!.cid}`]);
    expect(attachments[0]!.content.subarray(1, 4).toString()).toBe("PNG");
    // Larger, and Gmail shows a paperclip beside every email (HUB-36).
    expect(attachments[0]!.content.length).toBeLessThan(3_000);
  });

  it("is what every email uses, except a book for a Kindle", () => {
    const src = join(import.meta.dirname, "..");
    const senders = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /(?<!\.test)\.tsx?$/.test(f) && readFileSync(join(src, f), "utf8").includes(".sendMail("));
    expect(senders.length).toBeGreaterThan(2);
    for (const f of senders) {
      const code = readFileSync(join(src, f), "utf8");
      expect(code, f).not.toMatch(/\bhtml:/);
      if (!f.endsWith("kindle-mail.ts")) expect(code, f).toContain("...mailLayout(");
    }
  });

  it("without the app's address there is nothing to press", () => {
    const { text, html } = mailLayout(full, "");
    expect(html).not.toContain("href=");
    expect(html).toContain("Open it.");
    expect(text).toContain("Open it.");
    expect(text).not.toContain("Turn them off");
  });
});

/** Supabase sends these itself, from files. They are written by this test: `npx vitest run <this file> -u` (docs/emails.md). */
describe("the sign-in emails", () => {
  const link = (type: string) => `/auth/confirm?token_hash={{ .TokenHash }}&type=${type}`;
  const templates: Record<string, MailBody> = {
    confirmation: {
      title: "Confirm your email address",
      lines: ["Welcome to Wonder Creator. Confirm this email address to finish signing up."],
      action: { label: "Confirm email address", path: link("signup") },
      note: "The button works once and expires in an hour. If you didn’t sign up, you can ignore this email.",
    },
    recovery: {
      title: "Reset your password",
      lines: ["We received a request to reset your Wonder Creator password. Choose a new one here."],
      action: { label: "Reset password", path: link("recovery") },
      note: "The button works once and expires in an hour. If you didn’t ask for this, you can ignore this email.",
    },
    email_change: {
      title: "Confirm your new sign-in email",
      lines: ["We received a request to change the sign-in email of your Wonder Creator account."],
      facts: [["From", "{{ .Email }}"], ["To", "{{ .NewEmail }}"]],
      action: { label: "Confirm the change", path: link("email_change") },
      note: "We sent this to both addresses, and both need confirming. The button works once and expires in an hour. If you didn’t ask for this, don’t press it: nothing changes without it.",
    },
  };
  it.each(Object.entries(templates))("%s matches its file", async (name, body) => {
    await expect(mailTemplate(body, "{{ .SiteURL }}")).toMatchFileSnapshot(join(TEMPLATES, `${name}.html`));
  });
  it("load nothing from the web, whichever files are there", () => {
    for (const f of readdirSync(TEMPLATES)) {
      const html = readFileSync(join(TEMPLATES, f), "utf8");
      expectNothingFromTheWeb(html);
      expect(html, f).not.toContain("<img");
    }
  });
});
