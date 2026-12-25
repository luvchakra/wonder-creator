import type { ListPlace } from "@wonder/creator-library";

/** Where a mixed list of Materials and Creations stopped: each is read from its own table, so each has its own place. */
export interface FeedPlace {
  material: ListPlace | null;
  creation: ListPlace | null;
}
export const EMPTY_PLACE: FeedPlace = { material: null, creation: null };

// A database time and an id, checked strictly: they go into a query filter.
const PLACE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d))_([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

const encodeOne = (p: ListPlace | null) => (p ? `${p.at}_${p.id}` : "");
function decodeOne(s: string): ListPlace | null | undefined {
  if (!s) return null;
  const m = PLACE.exec(s);
  return m && !Number.isNaN(Date.parse(m[1])) ? { at: m[1], id: m[2] } : undefined;
}

export const encodePlace = (p: FeedPlace) => `${encodeOne(p.material)}~${encodeOne(p.creation)}`;

/** Null when it isn't a place this app wrote. */
export function decodePlace(s: string): FeedPlace | null {
  const parts = s.split("~");
  if (parts.length !== 2) return null;
  const [material, creation] = parts.map(decodeOne);
  return material === undefined || creation === undefined ? null : { material, creation };
}

/**
 * The next `size` of both lists together, newest first. Each list comes newest first and holds up to `size + 1` rows
 * after its own place, so what is left over says whether there is more. Times are compared as the database wrote them.
 */
export function takePage<M extends { id: string; created_at: string }, C extends { id: string; updated_at: string }>(materials: M[], creations: C[], place: FeedPlace, size: number) {
  const all = [
    ...materials.map((row) => ({ kind: "material" as const, at: row.created_at, row })),
    ...creations.map((row) => ({ kind: "creation" as const, at: row.updated_at, row })),
  ].sort((x, y) => (x.at === y.at ? 0 : x.at < y.at ? 1 : -1));
  const order = all.slice(0, size);
  const m = order.flatMap((x) => (x.kind === "material" ? [x.row] : []));
  const c = order.flatMap((x) => (x.kind === "creation" ? [x.row] : []));
  const lastM = m.at(-1);
  const lastC = c.at(-1);
  const next: FeedPlace = {
    material: lastM ? { at: lastM.created_at, id: lastM.id } : place.material,
    creation: lastC ? { at: lastC.updated_at, id: lastC.id } : place.creation,
  };
  return { order, materials: m, creations: c, next: all.length > size ? next : null };
}
