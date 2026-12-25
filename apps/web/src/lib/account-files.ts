import "server-only";
import { randomUUID } from "node:crypto";
import { fromDbError, log, must } from "@wonder/core";
import type { Db } from "@wonder/db";

/** The files of an account that is being deleted (docs/security.md › Deleting an account). `service` is the server's own client. */

/** Storage takes at most 1,000 names in one request. */
const BATCH = 500;

/** Deletes everything stored in the creator's folders, small versions and unfinished uploads included. Throws if any would be left. */
export async function removeAccountFiles(service: Db, creatorId: string): Promise<number> {
  let removed = 0;
  for (;;) {
    const files = must(await service.rpc("account_files", { p_creator: creatorId, p_limit: BATCH }));
    if (!files.length) return removed;
    const before = removed;
    for (const bucket of new Set(files.map((f) => f.bucket))) {
      const { data, error } = await service.storage.from(bucket).remove(files.filter((f) => f.bucket === bucket).map((f) => f.path));
      if (error) throw error;
      removed += data.length;
    }
    // The same files would be listed for ever.
    if (removed === before) throw new Error("storage removed nothing");
  }
}

/** After the account is gone: whatever an upload or a picture being made wrote in the meantime. Never throws. */
export async function removeLateAccountFiles(service: Db, creatorId: string): Promise<void> {
  try {
    await removeAccountFiles(service, creatorId);
  } catch (e) {
    log("error", "account.files_left_behind", { reason: e instanceof Error ? e.message.slice(0, 80) : "unknown" });
  }
}

/**
 * A Community's picture belongs to the Community, whoever uploaded it: the owner before, or a moderator. Those in spaces
 * that stay are given to the space's owner, file and all, so they outlive the account. Run after the spaces are handed over.
 */
export async function handOverSpacePictures(service: Db, creatorId: string): Promise<number> {
  let moved = 0;
  let after = "00000000-0000-0000-0000-000000000000";
  // One at a time: two spaces can show the same picture, and the first takes it.
  for (;;) {
    const { data, error } = await service
      .from("projects")
      .select("id, creator_id, storage_objects!projects_avatar_object_id_fkey!inner(id, bucket, path)")
      .eq("storage_objects.creator_id", creatorId)
      .neq("creator_id", creatorId)
      .gt("id", after)
      .order("id")
      .limit(1);
    if (error) throw fromDbError(error);
    const space = data[0];
    if (!space) return moved;
    after = space.id;
    const { id, bucket, path } = space.storage_objects;
    const store = service.storage.from(bucket);
    const to = `${space.creator_id}/community-${randomUUID()}`;
    const copied = await store.copy(path, to);
    if (copied.error) {
      // No file under the row: there is no picture to keep.
      if (!(await store.exists(path)).data) continue;
      throw copied.error;
    }
    // The same row, so every place that shows the picture still finds it. No longer kept for the leaver's own pages.
    const given = await service.from("storage_objects").update({ creator_id: space.creator_id, path: to, original_filename: "community", kept_for_pages_at: null }).eq("id", id).eq("creator_id", creatorId);
    if (given.error) {
      await store.remove([to]);
      throw fromDbError(given.error);
    }
    moved++;
  }
}
