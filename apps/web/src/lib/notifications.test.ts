import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { publicationNotices } from "./notifications";

const row = { id: "p1", artifact_id: "a1", title: "Lanterns", destination_name: "My site", failure_reason: null, published_at: null, updated_at: "2026-12-25T04:00:00Z" };

describe("publicationNotices", () => {
  it("says what didn't go out, where and why, and leads to where it can be tried again", () => {
    expect(publicationNotices([{ ...row, status: "failed", failure_reason: "The destination answered 503." }])).toEqual([
      expect.objectContaining({ kind: "publication_failed", title: "“Lanterns” didn't go out to My site", detail: "The destination answered 503.", href: "/creations/a1/publish" }),
    ]);
  });
  it("says when a scheduled one went out", () => {
    expect(publicationNotices([{ ...row, status: "published", published_at: "2026-12-25T04:10:00Z" }])[0]).toMatchObject({ kind: "publication_sent", at: "2026-12-25T04:10:00Z", detail: "My site" });
  });
});
