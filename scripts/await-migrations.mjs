/**
 * Before a version goes live: has the live database got the migrations its code needs? migrations.yml applies them beside the
 * release, after the same merge. Waits for it, and fails when it failed or refused (docs/releases.md).
 *
 *   RELEASE_SHA=<commit> GITHUB_TOKEN=… node scripts/await-migrations.mjs      needs the full history
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** From the migration runs that include the change: "applied", "failed", or "waiting" while one is still to finish or to start. */
export function migrationState(runs) {
  if (runs.some((r) => r.conclusion === "success")) return "applied";
  return !runs.length || runs.some((r) => r.status !== "completed") ? "waiting" : "failed";
}

/** Each run applies everything waiting in its commit, so a run at or after the change includes it. A commit this checkout doesn't know is newer. */
function includes(change, sha) {
  try {
    git("cat-file", "-e", `${sha}^{commit}`);
  } catch {
    return true;
  }
  try {
    git("merge-base", "--is-ancestor", change, sha);
    return true;
  } catch {
    return false;
  }
}

async function main(env) {
  const change = git("log", "-1", "--first-parent", "--format=%H", env.RELEASE_SHA, "--", "supabase/migrations");
  if (!change) return console.log("There are no migrations.");
  const old = Date.now() / 1000 - Number(git("log", "-1", "--format=%ct", change)) > 86_400;
  for (let s = 0; s < Number(env.WAIT_SECONDS || 900); s += 5) {
    if (s) await new Promise((r) => setTimeout(r, 5000));
    const res = await fetch(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/actions/workflows/migrations.yml/runs?branch=main&per_page=50`, { headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}` } }).catch(() => null);
    if (!res?.ok) continue;
    const runs = (await res.json()).workflow_runs.filter((r) => includes(change, r.head_sha));
    if (!runs.length && old) return console.log("The last migration is old and its run is gone from GitHub, so it was applied long ago.");
    const state = migrationState(runs);
    if (state === "applied") return console.log(`The live database has every migration up to ${change.slice(0, 7)}.`);
    if (state === "failed") throw new Error(`The migration of ${change.slice(0, 7)} wasn't applied to the live database.`);
  }
  throw new Error(`The migration of ${change.slice(0, 7)} didn't finish in time.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.env).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
