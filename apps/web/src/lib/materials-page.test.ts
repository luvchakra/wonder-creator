import { describe, expect, it } from "vitest";
import { decodePlace, EMPTY_PLACE, encodePlace, takePage, type FeedPlace } from "./materials-page";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (n: number) => `2026-12-01T10:00:${String(n % 60).padStart(2, "0")}.${String(n).padStart(6, "0")}+00:00`;

/** What the database does: newest first, after the place, one more than a page. */
function read<T extends { id: string }>(rows: T[], time: (r: T) => string, place: { at: string; id: string } | null, limit: number): T[] {
  return rows
    .filter((r) => !place || time(r) < place.at || (time(r) === place.at && r.id < place.id))
    .sort((a, b) => (time(a) === time(b) ? (a.id < b.id ? 1 : -1) : time(a) < time(b) ? 1 : -1))
    .slice(0, limit);
}

describe("paging Materials and Creations together", () => {
  it("shows every item once, newest first, also when many share a time", () => {
    const materials = Array.from({ length: 137 }, (_, i) => ({ id: uuid(i), created_at: at(i % 20) }));
    const creations = Array.from({ length: 58 }, (_, i) => ({ id: uuid(1000 + i), updated_at: at(i % 7) }));
    const seen: string[] = [];
    const times: string[] = [];
    let place: FeedPlace | null = EMPTY_PLACE;
    let pages = 0;
    while (place) {
      const from: FeedPlace = decodePlace(encodePlace(place))!;
      const page = takePage(read(materials, (m) => m.created_at, from.material, 31), read(creations, (c) => c.updated_at, from.creation, 31), from, 30);
      seen.push(...page.order.map((x) => x.row.id));
      times.push(...page.order.map((x) => x.at));
      place = page.next;
      pages++;
    }
    expect(pages).toBe(7);
    expect(new Set(seen).size).toBe(195);
    expect(seen).toHaveLength(195);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("ends when the last page is exactly full", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ id: uuid(i), created_at: at(i) }));
    expect(takePage(rows, [], EMPTY_PLACE, 30).next).toBeNull();
  });

  it("refuses a place it didn't write, since it goes into a query", () => {
    expect(decodePlace("~")).toEqual(EMPTY_PLACE);
    for (const bad of ["", "x", "~~", `2026-12-01_${uuid(1)}~`, `${at(1)}_${uuid(1)}),creator_id.neq.(~`, `${at(1)}"_${uuid(1)}~`, `2026-99-99T99:99:99Z_${uuid(1)}~`]) expect(decodePlace(bad)).toBeNull();
  });
});
