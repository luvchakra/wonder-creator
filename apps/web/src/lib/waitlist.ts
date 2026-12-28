import "server-only";
import { DomainError } from "@wonder/core";
import type { Db } from "@wonder/db";

/** The waitlist as Platform admin sees it (docs/coming-soon.md). The caller has checked for a platform administrator. */
export const WAITLIST_PAGE = 100;
export interface Waiting {
  email: string;
  created_at: string;
}

const failed = (cause: unknown) => new DomainError("internal", "We couldn't read the waitlist just now. Please try again.", { cause });

export async function waitlistCount(service: Db): Promise<number> {
  const { count } = await service.from("waitlist").select("email", { count: "exact", head: true });
  return count ?? 0;
}

/** Newest first, a page at a time. */
export async function waitlistPage(service: Db, page: number): Promise<{ people: Waiting[]; total: number }> {
  const from = (page - 1) * WAITLIST_PAGE;
  const [list, total] = await Promise.all([service.from("waitlist").select("email, created_at").order("created_at", { ascending: false }).order("email").range(from, from + WAITLIST_PAGE - 1), waitlistCount(service)]);
  if (list.error) throw failed(list.error);
  return { people: list.data, total };
}

/** Everyone, oldest first, as a file for a spreadsheet. The database hands out at most 1,000 rows at a time. */
export async function waitlistCsv(service: Db): Promise<string> {
  const lines = ["email,joined"];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await service.from("waitlist").select("email, created_at").order("created_at").order("email").range(from, from + 999);
    if (error) throw failed(error);
    // The table refuses commas, quotes and anything a spreadsheet could run, so nothing needs escaping.
    lines.push(...data.map((r) => `${r.email},${r.created_at}`));
    if (data.length < 1000) return `${lines.join("\n")}\n`;
  }
}
