import "server-only";
import { mediaLink } from "@wonder/core/server";
import { MATERIAL_BUCKET, type FileLinks } from "@wonder/creator-library";
import { serviceClient, serviceConfigured } from "./supabase/service";

/**
 * Lasting links for the pictures on Scrapbook posts, so the browser keeps them and cards can ask for a small version.
 * The post's own read (as the viewer) names the paths; this only turns those same paths into links. Checked pictures
 * only: any other file keeps its ten-minute address.
 */
export const pictureLinks: FileLinks = async (paths) => {
  const out = new Map<string, string>();
  if (!paths.length || !serviceConfigured()) return out;
  const { data } = await serviceClient().from("storage_objects").select("id, path").eq("bucket", MATERIAL_BUCKET).in("path", paths).eq("security_status", "clean").like("mime_type", "image/%");
  for (const o of data ?? []) {
    const link = mediaLink(o.id);
    if (link) out.set(o.path, link);
  }
  return out;
};
