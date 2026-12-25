// @vitest-environment node
import { selectProvider, underName } from "@wonder/creator-brain";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { brandText, clientBrand, getBranding, renameAll, resolveBranding } from "./branding";
import { iconFiles, logoFiles } from "./branding-admin";
import { fromNamed, smtpConfig } from "./contact-mail";
import { HELP_SECTIONS } from "./help/content";
import { DEFAULT_MAIL_BRAND, mailLayout } from "./mail-layout";

vi.mock("server-only", () => ({}));

const picture = (width: number, height: number, background: string | { r: number; g: number; b: number; alpha: number }) => sharp({ create: { width, height, channels: 4, background } }).png().toBuffer();
const size = async (b: Buffer) => sharp(b).metadata().then((m) => [m.width, m.height]);

describe("the brand", () => {
  it("is the built-in one when nothing is set or nothing can be read", async () => {
    expect(await getBranding()).toEqual(resolveBranding(null));
    expect((await brandText())("Welcome to Wonder Creator")).toBe("Welcome to Wonder Creator");
    expect(clientBrand(resolveBranding(null))).toEqual({ name: "Wonder Creator", tagline: "Ideas Become Real.", logo: null, icon: null });
  });

  it("renames all of Help and leaves its shape alone", () => {
    expect(renameAll(HELP_SECTIONS, "Wonder Creator")).toBe(HELP_SECTIONS);
    const renamed = renameAll(HELP_SECTIONS, "Muse $& Co");
    expect(JSON.stringify(renamed)).not.toContain("Wonder Creator");
    expect(JSON.stringify(renamed)).toContain("Muse $& Co");
    expect(renamed.map((s) => s.topics.length)).toEqual(HELP_SECTIONS.map((s) => s.topics.length));
  });

  it("names the app in what CreativeMind is told, never in what a creator wrote", async () => {
    const seen: unknown[] = [];
    const provider = { live: true, async generate(input: unknown) { seen.push(input); return this.live; } };
    const input = { system: "You work inside Wonder Creator.", messages: [{ role: "user", content: "I love Wonder Creator" }] };
    expect(underName(provider, "Wonder Creator")).toBe(provider);
    expect(await underName(provider, "Muse").generate(input)).toBe(true);
    expect(seen).toEqual([{ ...input, system: "You work inside Muse." }]);
    // The real ones keep working behind it.
    const offline = underName(selectProvider({ WONDERCREATOR_AI_PROVIDER: "offline" }), "Muse");
    expect([offline.name, offline.modelFor("generate")]).toEqual(["offline", selectProvider({ WONDERCREATOR_AI_PROVIDER: "offline" }).modelFor("generate")]);
  });
});

describe("a renamed app's emails", () => {
  const brand = { name: "Muse & Co", colors: { ...DEFAULT_MAIL_BRAND.colors, main: "#0a7d4f" }, logo: null };
  it("carry the name, the colours, and the name in words where the old logo would be wrong", () => {
    const { html, text, attachments } = mailLayout({ title: "Hello", lines: ["Enter it in Wonder Creator."], quote: "I like Wonder Creator", footer: { text: "You look after Wonder Creator." } }, "https://app.example.com", brand);
    expect(attachments).toEqual([]);
    expect(html).toContain("Enter it in Muse &amp; Co.");
    expect(html).toContain("#0a7d4f");
    expect(html).not.toContain("#5B47E0");
    expect(text).toContain("You look after Muse & Co.");
    // Somebody's own words are never changed.
    expect(text.match(/Wonder Creator/g)).toEqual(["Wonder Creator"]);
    expect(text).toContain("I like Wonder Creator");
  });
  it("carry an uploaded logo inside", () => {
    const { html, attachments } = mailLayout({ title: "Hello" }, "", { ...brand, logo: { png: "iVBORw0KGgo=", width: 100, height: 40 } });
    expect(attachments).toHaveLength(1);
    expect(html).toContain('width="100" height="40" alt="Muse &amp; Co"');
  });
  it("come from the same address under the new name", () => {
    const smtp = smtpConfig({ SMTP_HOST: "h.example", SMTP_USER: "hi@example.com", SMTP_PASS: "x" })!;
    expect(fromNamed(smtp, "Wonder Creator")).toBe("Wonder Creator <hi@example.com>");
    expect(fromNamed(smtp, "Muse, Inc")).toEqual({ name: "Muse, Inc", address: "hi@example.com" });
    expect(fromNamed({ ...smtp, from: "plain@example.com" }, "Muse")).toEqual({ name: "Muse", address: "plain@example.com" });
  });
});

describe("uploaded pictures", () => {
  it("become a logo for pages and a small one on white for emails", async () => {
    const { files, width, height } = await logoFiles(await picture(1600, 400, "#0a7d4f"));
    expect([width, height]).toEqual([1200, 300]);
    const email = sharp(files["-email"]!);
    expect(await size(files["-email"]!)).toEqual([352, 88]);
    expect((await email.stats()).isOpaque).toBe(true);
    expect(files["-email"]!.length).toBeLessThan(40_000);
  });
  it("are refused as a logo when far too small or tall", async () => {
    await expect(logoFiles(await picture(60, 20, "#000"))).rejects.toThrow(/too small/);
    await expect(logoFiles(await picture(200, 900, "#000"))).rejects.toThrow(/shape/);
  });
  it("become every size of icon, with no see-through corners where phones cut their own shape", async () => {
    const { files } = await iconFiles(await picture(600, 600, { r: 10, g: 120, b: 80, alpha: 0.5 }));
    expect(await Promise.all(["-192", "-512", "-apple", "-full192", "-full512"].map((k) => size(files[k]!)))).toEqual([[192, 192], [512, 512], [180, 180], [192, 192], [512, 512]]);
    for (const k of ["-apple", "-full192", "-full512"]) expect((await sharp(files[k]!).stats()).isOpaque, k).toBe(true);
    await expect(iconFiles(await picture(600, 400, "#000"))).rejects.toThrow(/square/);
    await expect(iconFiles(await picture(100, 100, "#000"))).rejects.toThrow(/too small/);
  });
});
