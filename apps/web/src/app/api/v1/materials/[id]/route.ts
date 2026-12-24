import { audit, DomainError } from "@wonder/core";
import { deleteMaterial, getMaterial, signedUrlFor, updateMaterial } from "@wonder/creator-library";
import { after } from "next/server";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { beforeMaterialDelete, pagesChoice } from "@/lib/published-files";
import { removeSmallPictures } from "@/lib/small-pictures";
import { serviceClient } from "@/lib/supabase/service";

export const GET = withApi<{ id: string }>(async ({ db }, { id }) => {
  const m = await getMaterial(db, requireUuid(id, "material"));
  const url = m.storage_object_id ? await signedUrlFor(db, m.storage_object_id) : null;
  return { material: m, url };
});

export const PATCH = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  await updateMaterial(db, creatorId, requireUuid(id, "material"), await readJson(req));
  return { ok: true };
}, { reindex: true });

export const DELETE = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  // Destructive: the client must confirm explicitly.
  if (req.nextUrl.searchParams.get("confirm") !== "true") throw new DomainError("validation", "Please confirm before deleting.");
  const materialId = requireUuid(id, "material");
  const onPages = pagesChoice.parse(req.nextUrl.searchParams.get("pages") ?? undefined);
  const { keepFile } = await beforeMaterialDelete(db, creatorId, materialId, onPages);
  const objectId = await deleteMaterial(db, materialId, { keepFile });
  if (objectId) after(() => removeSmallPictures(serviceClient(), creatorId, [objectId]));
  await audit(db, { action: "material.deleted", objectType: "material", objectId: materialId, ...(onPages ? { metadata: { onPages } } : {}) });
  return { ok: true };
});
