import { describe, expect, it } from "vitest";
import { mailLayout, type MailBody } from "./mail-layout";

const ORIGIN = "https://app.example.com";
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

  it("keeps to what mail filters trust: our own links and one picture, no scripts, nothing hidden, small", () => {
    const { html } = mailLayout(full, ORIGIN);
    const addresses = [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]!);
    expect(addresses.length).toBeGreaterThan(0);
    for (const u of addresses) expect(u.startsWith(ORIGIN)).toBe(true);
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).not.toMatch(/<script|<form|display:none|<!--/i);
    expect(html.length).toBeLessThan(10_000);
  });

  it("without the app's address there is no picture and nothing to press", () => {
    const { text, html } = mailLayout(full, "");
    expect(html).not.toMatch(/<img|href=/);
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
    await expect(mailLayout(body, "{{ .SiteURL }}").html).toMatchFileSnapshot(`../../../../supabase/templates/${name}.html`);
  });
});
