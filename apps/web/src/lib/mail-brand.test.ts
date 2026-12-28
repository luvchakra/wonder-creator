import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const png = Buffer.from("the small copy made when the logo was uploaded");
vi.mock("./branding", () => ({
  EMAIL_LOGO_BOX: { width: 220, height: 44 },
  getBranding: async () => ({ name: "Another", values: {}, icon: null, logo: { version: "0123456789abcdef", width: 440, height: 88 } }),
  readBrandFile: async () => png,
}));
vi.mock("./branding-rules", () => ({ mailColors: () => ({}) }));
const { mailBrand } = await import("./mail-brand");

it("an uploaded logo travels as its stored small copy, shown at its usual size", async () => {
  const { logo } = await mailBrand();
  expect(logo).toMatchObject({ width: 220, height: 44 });
  expect(Buffer.from(logo!.png, "base64")).toEqual(png);
});
