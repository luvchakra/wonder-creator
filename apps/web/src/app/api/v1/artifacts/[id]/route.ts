import { DomainError } from "@wonder/core";
import { deleteArtifact, getArtifact, updateArtifact } from "@wonder/creator-studio";
import { after } from "next/server";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { releaseKeptFiles } from "@/lib/published-files";

export const GET = withApi<{ id: string }>(async ({ db }, { id }) => ({ artifact: await getArtifact(db, requireUuid(id, "Creation")) }));

export const PATCH = withApi<{ id: string }>(async ({ db, req }, { id }) => ({ artifact: await updateArtifact(db, requireUuid(id, "Creation"), await readJson(req)) }), { reindex: true });

export const DELETE = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  if (req.nextUrl.searchParams.get("confirm") !== "true") throw new DomainError("validation", "Please confirm before deleting.");
  await deleteArtifact(db, requireUuid(id, "Creation"));
  after(() => releaseKeptFiles(creatorId));
  return { ok: true };
});
