"use client";
import { SIZE_LIMITS, tooBig } from "@wonder/core/upload-limits";
import { api } from "../client";
import { shrinkImage } from "../shrink-image";

export const MEDIA_MAX_MB = SIZE_LIMITS.video / 1024 / 1024;

/** A file straight to storage with a signed, single-use URL, then checked and kept by the server. */
export async function uploadBookMedia(bookId: string, original: File, itemId: string | null, extra: { notes?: string; master?: boolean } = {}): Promise<void> {
  if (!original.size) throw new Error(`“${original.name}” is empty.`);
  const file = await shrinkImage(original);
  const why = tooBig(file);
  if (why) throw new Error(`“${original.name}”: ${why}`);
  const { upload } = await api<{ upload: { path: string; token: string } }>("/api/v1/video-books/uploads", { method: "POST", json: { name: file.name, size: file.size } });
  // The storage client loads only when a file is added (docs/performance.md).
  const { createClient } = await import("../supabase/client");
  const { error } = await createClient().storage.from("creator-media").uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(`We couldn't upload “${file.name}”. Please try again.`);
  await api(`/api/v1/video-books/${bookId}/media`, { method: "POST", json: { path: upload.path, name: file.name, itemId, ...extra } });
}
