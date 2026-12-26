import sharp from "sharp";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const png = await sharp({ create: { width: 440, height: 88, channels: 3, background: "#fff", noise: { type: "gaussian", mean: 128, sigma: 30 } } }).png().toBuffer();
vi.mock("./branding", () => ({
  EMAIL_LOGO_BOX: { width: 220, height: 44 },
  getBranding: async () => ({ name: "Another", values: {}, icon: null, logo: { version: "0123456789abcdef", width: 440, height: 88 } }),
  readBrandFile: async () => png,
}));
vi.mock("./branding-rules", () => ({ mailColors: () => ({}) }));
const { mailBrand } = await import("./mail-brand");

it("an uploaded logo travels as a small picture too, shown at its usual size", async () => {
  const { logo } = await mailBrand();
  expect(logo).toMatchObject({ width: 220, height: 44 });
  const sent = Buffer.from(logo!.png, "base64");
  expect((await sharp(sent).metadata()).width).toBe(96);
  expect(sent.length).toBeLessThan(png.length / 10);
});
