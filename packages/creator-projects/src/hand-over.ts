import { DomainError, fromDbError, must } from "@wonder/core";
import type { Db } from "@wonder/db";
import { z } from "zod";

/**
 * Before an account goes (docs/security.md): a Creative Room or Community belongs to one creator and is deleted with
 * their account. For each one that other people are in, the owner chooses who takes it over, or that it goes.
 */
export type SharedSpace = {
  id: string;
  title: string;
  community: boolean;
  /** Everyone in it besides the owner. */
  peopleCount: number;
  /** Who could take it over: moderators first, then whoever has been in it longest. At most 100. */
  people: Array<{ id: string; name: string; handle: string | null; access: "admin" | "member" | "part" }>;
};

/** `to: null` deletes the space for everyone. */
export const spaceChoicesSchema = z.array(z.object({ id: z.string().uuid(), to: z.string().uuid().nullable() })).max(1000);
export type SpaceChoice = z.infer<typeof spaceChoicesSchema>[number];

export async function sharedSpaces(db: Db): Promise<SharedSpace[]> {
  const rows = must(await db.rpc("account_shared_spaces"));
  return rows.map((r) => ({ id: r.id, title: r.title, community: r.community, peopleCount: r.people_count, people: r.people as SharedSpace["people"] }));
}

/** Refuses while a shared space has no choice, or its choice is no longer in it. */
export function checkSpaceChoices(spaces: SharedSpace[], choices: SpaceChoice[]): void {
  const chosen = new Map(choices.map((c) => [c.id, c.to]));
  for (const s of spaces) {
    const to = chosen.get(s.id);
    if (to === undefined) throw new DomainError("conflict", `Other people are in “${s.title}”. Choose who takes it over, or that it's deleted for everyone.`);
    if (to && s.people.length === s.peopleCount && !s.people.some((p) => p.id === to)) throw new DomainError("conflict", `The person you chose is no longer in “${s.title}”. Choose someone else.`);
  }
}

/** All of the choices or none. `service` is the server's own client: call it only once the owner has confirmed it's them. */
export async function handOverSpaces(service: Db, creatorId: string, choices: SpaceChoice[]): Promise<number> {
  const { data, error } = await service.rpc("account_hand_over_spaces", { p_creator: creatorId, p_choices: choices });
  if (error?.code === "55000") throw new DomainError("conflict", "The people in your Creative Rooms or Communities changed just now. Close this and choose again.", { cause: error });
  if (error) throw fromDbError(error, "We couldn't hand over your spaces. Nothing was deleted.");
  return data ?? 0;
}
