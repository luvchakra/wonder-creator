import "server-only";
import { livePublications } from "@wonder/creator-studio";
import type { LivePublication } from "@wonder/creator-studio/publish";
import type { Db } from "@wonder/db";
import { log } from "@wonder/core";

/** Which Creations others can open right now, for the labels. A page still opens without its label being certain. */
export async function liveOf(db: Db, artifactIds: string[]): Promise<Record<string, LivePublication>> {
  return livePublications(db, artifactIds).catch((e) => {
    log("error", "live_publications_failed", { error: e instanceof Error ? e.message : String(e) });
    return {};
  });
}
