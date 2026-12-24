import { materialPublicUses } from "@wonder/creator-studio";
import { requireUuid, withApi } from "@/lib/api";

/** Where this Material shows publicly, asked before it's deleted. */
export const GET = withApi<{ id: string }>(async ({ db }, { id }) => {
  const { pages, moments } = await materialPublicUses(db, requireUuid(id, "material"));
  return { pages, moments };
});
