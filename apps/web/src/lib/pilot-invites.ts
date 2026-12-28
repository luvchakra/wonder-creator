import "server-only";
import { randomBytes } from "node:crypto";
import { DomainError } from "@wonder/core";
import type { Db } from "@wonder/db";
import { ENDED, type Invite, type InviteAnswer, type PilotUser } from "./pilot-options";

/** Invite links for pilot users (docs/coming-soon.md › Pilot users). The service client; admin callers are checked first. */
const failed = (cause: unknown, message = "That didn't work just now. Please try again.") => new DomainError("internal", message, { cause });
const TOKEN = /^[A-Za-z0-9_-]{22,64}$/;
export const PILOT_PAGE = 200;

export async function createInvite(service: Db, v: { name: string; maxPeople: number | null; endsAt: string | null }): Promise<string> {
  const { data, error } = await service.from("pilot_invites").insert({ token: randomBytes(18).toString("base64url"), name: v.name, max_people: v.maxPeople, ends_at: v.endsAt }).select("id").single();
  if (error) throw failed(error);
  return data.id;
}

/** On or off for new people. Whoever has already joined by it stays. */
export async function switchInvite(service: Db, id: string, active: boolean): Promise<void> {
  const { data, error } = await service.from("pilot_invites").update({ active }).eq("id", id).select("id").maybeSingle();
  if (error) throw failed(error);
  if (!data) throw new DomainError("not_found", "We couldn't find that invite.");
}

/** Takes someone off the pilot: they can't sign in again while sign-in is closed. Their account and work stay. */
export async function removePilot(service: Db, email: string): Promise<void> {
  const { error } = await service.from("pilot_users").delete().eq("email", email);
  if (error) throw failed(error);
}

/** The newest links and people, each list up to a limit, and how many people each link has let in. */
export async function pilotOverview(service: Db): Promise<{ invites: Invite[]; people: PilotUser[]; total: number }> {
  const [invites, counts, people] = await Promise.all([
    service.from("pilot_invites").select("id, token, name, max_people, ends_at, active").order("created_at", { ascending: false }).limit(PILOT_PAGE),
    service.rpc("pilot_invite_counts"),
    service.from("pilot_users").select("email, user_id, created_at, invite_id", { count: "exact" }).order("created_at", { ascending: false }).limit(PILOT_PAGE),
  ]);
  const error = invites.error ?? counts.error ?? people.error;
  if (error) throw failed(error);
  const ids = people.data!.flatMap((p) => (p.user_id ? [p.user_id] : []));
  const names = ids.length ? await service.from("creators").select("user_id, display_name, handle").in("user_id", ids) : { data: [], error: null };
  if (names.error) throw failed(names.error);
  const who = new Map(names.data!.map((c) => [c.user_id, c]));
  const linkName = new Map(invites.data!.map((i) => [i.id, i.name]));
  const used = new Map(counts.data!.map((c) => [c.invite_id, Number(c.people)]));
  return {
    invites: invites.data!.map((i) => ({ id: i.id, token: i.token, name: i.name, maxPeople: i.max_people, endsAt: i.ends_at, active: i.active, people: used.get(i.id) ?? 0 })),
    people: people.data!.map((p) => ({ email: p.email, joined: !!p.user_id, name: who.get(p.user_id ?? "")?.display_name ?? null, handle: who.get(p.user_id ?? "")?.handle ?? null, invite: linkName.get(p.invite_id) ?? null, since: p.created_at })),
    total: people.count ?? 0,
  };
}

/** Whether a link still works, before anyone types anything. */
export async function inviteState(service: Db, token: string): Promise<InviteAnswer> {
  if (!TOKEN.test(token)) return "off";
  const { data, error } = await service.from("pilot_invites").select("active, ends_at, max_people, pilot_users(count)").eq("token", token).maybeSingle();
  if (error) throw failed(error);
  if (!data?.active) return "off";
  if (data.ends_at && new Date(data.ends_at) <= new Date()) return "ended";
  const people = (data.pilot_users as unknown as Array<{ count: number }>)[0]?.count ?? 0;
  return data.max_people && people >= data.max_people ? "full" : "ok";
}

/** Takes a place on the invite for one address; the database keeps the limit. */
export async function takePlace(service: Db, token: string, email: string): Promise<void> {
  if (!TOKEN.test(token)) throw new DomainError("not_found", ENDED.off);
  const { data, error } = await service.rpc("pilot_invite_use", { p_token: token, p_email: email });
  if (error) throw failed(error);
  if (data !== "ok") throw new DomainError("conflict", ENDED[(data as Exclude<InviteAnswer, "ok">) ?? "off"] ?? ENDED.off);
}
