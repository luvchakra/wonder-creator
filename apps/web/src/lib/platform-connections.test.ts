import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service", () => ({ serviceConfigured: () => false, serviceClient: () => { throw new Error("no db in unit tests"); } }));

const { checkShape, displayFor, platformConnectionsView } = await import("./platform-connections");

describe("platform connections", () => {
  it("masks secrets to their last four and shows ids and models whole", () => {
    expect(displayFor("youtube_api_key", `AIza${"x".repeat(31)}wxyz`)).toBe("••••••••wxyz");
    expect(displayFor("video_model", "veo-3.1-generate-preview")).toBe("veo-3.1-generate-preview");
    expect(displayFor("instagram_user_id", "17841400000000000")).toBe("17841400000000000");
  });

  it("checks each value's shape", () => {
    expect(checkShape("youtube_api_key", `AIza${"x".repeat(35)}`)).toBeNull();
    expect(checkShape("youtube_api_key", "short")).not.toBeNull();
    expect(checkShape("instagram_user_id", "abc")).not.toBeNull();
    expect(checkShape("video_model", "Veo 3")).not.toBeNull();
  });

  it("checks the outgoing mailbox, and masks only its password", () => {
    expect(checkShape("smtp_host", "smtpout.secureserver.net")).toBeNull();
    expect(checkShape("smtp_host", "https://smtp.gmail.com")).not.toBeNull();
    expect(checkShape("smtp_port", "465")).toBeNull();
    expect(checkShape("smtp_port", "80")).not.toBeNull();
    expect(checkShape("smtp_user", "hello@example.com")).toBeNull();
    expect(checkShape("smtp_pass", "abcd efgh")).not.toBeNull();
    expect(checkShape("kindle_from_email", "not an email")).not.toBeNull();
    expect(displayFor("smtp_pass", "s3cret-pass")).toBe("••••••••pass");
    expect(displayFor("smtp_user", "hello@example.com")).toBe("hello@example.com");
  });

  it("falls back to the environment, masked, when nothing is saved", async () => {
    vi.stubEnv("WONDERCREATOR_YOUTUBE_API_KEY", `AIza${"x".repeat(31)}abcd`);
    const view = await platformConnectionsView();
    expect(view.find((v) => v.name === "youtube_api_key")).toMatchObject({ source: "environment", display: "••••••••abcd" });
    expect(JSON.stringify(view)).not.toContain("xxxxabcd");
    expect(view.find((v) => v.name === "instagram_access_token")).toMatchObject({ source: "none", display: null });
    vi.unstubAllEnvs();
  });
});
