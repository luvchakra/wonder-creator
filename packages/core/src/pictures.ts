/**
 * Small versions of pictures (docs/performance.md › Small pictures). A card or an avatar asks for a picture near the
 * size it's shown at; the media route makes that version once, keeps it, and serves it from then on.
 * Safe in the browser: no secrets, no Node.
 */

/** Widest or tallest side in pixels: avatars and list tiles · cards · full-width covers. */
export const PICTURE_SIZES = [240, 640, 1280] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];

const MEDIA_LINK = /^\/api\/v1\/media\/[0-9a-f-]{36}\?e=\d+&s=[\w-]+$/i;

/** The same picture at a smaller size. Anything that isn't one of our media links is returned as it is. */
export function smallPicture<T extends string | null | undefined>(src: T, size: PictureSize): T {
  return src && MEDIA_LINK.test(src) ? (`${src}&w=${size}` as T) : src;
}

/** The size a media link asks for: null when it asks for the original, undefined when the size isn't one we make. */
export function pictureSize(w: string | null): PictureSize | null | undefined {
  if (w === null) return null;
  return PICTURE_SIZES.find((s) => String(s) === w);
}
