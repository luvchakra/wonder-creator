import "server-only";
import { DomainError, fromDbError, log } from "@wonder/core";
import { materialPublicUses, takeMaterialOffCarousels, takeMaterialOffPages } from "@wonder/creator-studio";
import type { Db } from "@wonder/db";
import { after } from "next/server";
import { z } from "zod";
import { removeSmallPictures } from "./small-pictures";
import { serviceClient } from "./supabase/service";

/**
 * Files that published pages show, when their Material is deleted (docs/creator-publish.md › Deleting something a page
 * shows). The creator chooses: the page keeps it, or it comes off the page too. Nothing is deleted under a page unasked.
 */
export const pagesChoice = z.enum(["keep", "remove"]).optional();

/** Settle what happens to the pages before the Material goes. Refuses when one shows it and the creator hasn't chosen. */
export async function beforeMaterialDelete(db: Db, creatorId: string, materialId: string, choice: "keep" | "remove" | undefined): Promise<{ keepFile: boolean }> {
  const { data: m, error } = await db.from("creative_materials").select("storage_object_id").eq("id", materialId).eq("creator_id", creatorId).maybeSingle();
  if (error) throw fromDbError(error);
  // Not theirs, or gone already: deleting answers for itself.
  if (!m) return { keepFile: false };
  const { pages } = await materialPublicUses(db, materialId);
  if (!pages.length) return { keepFile: false };
  if (!choice) throw new DomainError("conflict", "This is on a page you published. Choose whether it stays there.");
  if (choice === "remove") {
    // The Carousels first: once the pages no longer show it, a second try wouldn't find them.
    await takeMaterialOffCarousels(serviceClient(), creatorId, materialId, pages.filter((p) => p.onSlides).map((p) => p.artifactId));
    await takeMaterialOffPages(db, materialId);
    after(() => releaseKeptFiles(creatorId));
    return { keepFile: false };
  }
  if (!m.storage_object_id) return { keepFile: false };
  // Marked first: a file left with neither a Material nor a mark would never be cleaned up.
  const kept = await serviceClient().from("storage_objects").update({ kept_for_pages_at: new Date().toISOString() }).eq("id", m.storage_object_id).eq("creator_id", creatorId);
  if (kept.error) throw fromDbError(kept.error);
  return { keepFile: true };
}

/** Delete kept files that no page shows any more. Run after a page is updated, taken down or deleted; never fails it. */
export async function releaseKeptFiles(creatorId: string): Promise<void> {
  try {
    const service = serviceClient();
    const { data, error } = await service.rpc("published_files_released", { p_creator: creatorId });
    if (error) throw error;
    const byBucket = new Map<string, Array<{ id: string; path: string }>>();
    for (const f of data) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f]);
    for (const [bucket, files] of byBucket) {
      for (let i = 0; i < files.length; i += 100) {
        const part = files.slice(i, i + 100);
        const ids = part.map((f) => f.id);
        const gone = await service.storage.from(bucket).remove(part.map((f) => f.path));
        if (gone.error) throw gone.error;
        await removeSmallPictures(service, creatorId, ids);
        const rows = await service.from("storage_objects").delete().in("id", ids).eq("creator_id", creatorId);
        if (rows.error) throw rows.error;
      }
    }
  } catch (e) {
    // Still marked, so the next page change tries again.
    log("warn", "published_files.left_behind", { reason: e instanceof Error ? e.message.slice(0, 80) : "unknown" });
  }
}
