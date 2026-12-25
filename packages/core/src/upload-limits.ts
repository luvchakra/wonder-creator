/**
 * How big a file may be, by what it is. Safe in the browser: the pages that offer a file picker say these, and check
 * them before an upload starts. The server checks them again (`inspectUpload`).
 */
export type MediaKind = "image" | "audio" | "video" | "pdf" | "document" | "text";

const MB = 1024 * 1024;

/**
 * Live storage refuses any file over 50 MB, whatever the bucket allows (the project's own setting; more needs a paid
 * plan). Nothing here may be larger: the app would accept a file that storage then drops at the end of the upload.
 */
export const STORAGE_MAX_BYTES = 50 * MB;

export const SIZE_LIMITS: Record<MediaKind, number> = {
  image: 20 * MB,
  audio: STORAGE_MAX_BYTES,
  video: STORAGE_MAX_BYTES,
  pdf: 25 * MB,
  document: 25 * MB,
  text: 2 * MB,
};

export const MAX_UPLOAD_BYTES = Math.max(...Object.values(SIZE_LIMITS));

const NAMES: Partial<Record<MediaKind, string>> = { image: "Photos", audio: "Recordings", video: "Videos", pdf: "PDFs" };

/** What the browser says a file is. Only a hint, for telling people early; the server looks at the bytes. */
function declaredKind(type: string): MediaKind | null {
  const main = type.split("/")[0];
  if (main === "image" || main === "audio" || main === "video") return main;
  return type === "application/pdf" ? "pdf" : null;
}

/** Why a chosen file is too big to bring in, or null when its size is fine. */
export function tooBig(file: { size: number; type: string }): string | null {
  const kind = declaredKind(file.type);
  const max = kind ? SIZE_LIMITS[kind] : MAX_UPLOAD_BYTES;
  if (file.size <= max) return null;
  return `${(kind && NAMES[kind]) || "Files"} can be up to ${max / MB} MB. This one is ${Math.ceil(file.size / MB)} MB.${kind === "video" ? " Trim it, or save a smaller copy." : ""}`;
}
