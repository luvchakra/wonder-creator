// The test site's own Vercel project (docs/test-site.md). It is not linked to the repository, so merges to `main` never
// spend a build slot on it (docs/performance.md › Build slots): it changes only when `deploy` is run.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { ROOT, SITE, SUPABASE_URL, call, keys } from "./supabase.mjs";

const TEAM = "team_hlD8reKNZ47T9ZRZSv6whSyU";
const PROJECT = "wonder-creator-test";

const vercel = (route, options = {}) => call(`https://api.vercel.com${route}${route.includes("?") ? "&" : "?"}teamId=${TEAM}`, { ...options, tokenEnv: "VERCEL_TOKEN" });

/** Everything the test site is told. AI is the free offline model; email, payments, Huddle voice and Google stay unset. */
export function siteEnv({ publishable, secret, adminEmail, cronSecret }) {
  return {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
    SUPABASE_SECRET_KEY: secret,
    CRON_SECRET: cronSecret,
    WONDERCREATOR_APP_ORIGIN: SITE,
    WONDERCREATOR_AI_PROVIDER: "offline",
    WONDERCREATOR_PLATFORM_ADMIN_EMAILS: adminEmail,
    WONDERCREATOR_TEST_SITE: "on",
  };
}

const SECRETS = new Set(["SUPABASE_SECRET_KEY", "CRON_SECRET"]);

const ADMINS = "WONDERCREATOR_PLATFORM_ADMIN_EMAILS";

/** Comma-separated administrators, first come first kept, each once. */
export const mergeAdmins = (...lists) => [...new Set(lists.flatMap((l) => (l ?? "").split(",")).map((e) => e.trim().toLowerCase()).filter(Boolean))].join(",");

/** Who Vercel already has as administrators. Real addresses live only there: this repository is public. */
async function currentAdmins() {
  const { envs } = await vercel(`/v9/projects/${PROJECT}/env`);
  const row = envs.find((e) => e.key === ADMINS);
  return row ? (await vercel(`/v1/projects/${PROJECT}/env/${row.id}`)).value : "";
}

/** Adds one administrator and keeps the rest. Takes effect at the next deploy. */
export async function addAdmin(email) {
  const value = mergeAdmins(await currentAdmins(), email);
  await vercel(`/v10/projects/${PROJECT}/env?upsert=true`, { method: "POST", body: [{ key: ADMINS, value, target: ["production"], type: "encrypted" }] });
}

export async function configure(adminEmail) {
  // Mumbai, beside the database: an upload doesn't take the region from vercel.json.
  await vercel(`/v9/projects/${PROJECT}`, { method: "PATCH", body: { nodeVersion: "22.x", serverlessFunctionRegion: "bom1" } });
  const env = siteEnv({ ...(await keys()), adminEmail: mergeAdmins(await currentAdmins(), adminEmail), cronSecret: randomBytes(32).toString("hex") });
  await vercel(`/v10/projects/${PROJECT}/env?upsert=true`, {
    method: "POST",
    body: Object.entries(env).map(([key, value]) => ({ key, value, target: ["production"], type: SECRETS.has(key) ? "sensitive" : "encrypted" })),
  });
  console.log(`Vercel settings saved: ${Object.keys(env).join(", ")}`);
}

const NOT_SERVED = /^(docs|e2e|tests|supabase|\.github)\//;
const git = (...args) => execFileSync("git", args, { cwd: ROOT, maxBuffer: 512 * 1024 * 1024 });

/** What a commit holds, from `git ls-tree -r -z` output: the files the build needs, never links or submodules. */
export function filesToSend(tree) {
  return tree
    .split("\0")
    .map((line) => /^(100644|100755) blob ([0-9a-f]{40})\t(.+)$/.exec(line))
    .filter((m) => m && !NOT_SERVED.test(m[3]))
    .map(([, mode, blob, file]) => ({ mode: parseInt(mode, 8), blob, file }));
}

/** The contents of many blobs from one git process: one process per file takes over a minute here. */
function readBlobs(ids) {
  const out = execFileSync("git", ["cat-file", "--batch"], { cwd: ROOT, input: ids.join("\n"), maxBuffer: 512 * 1024 * 1024 });
  let at = 0;
  return ids.map(() => {
    const head = out.indexOf(10, at); // "<id> blob <size>\n<contents>\n"
    const size = Number(out.toString("latin1", at, head).split(" ")[2]);
    at = head + 1 + size + 1;
    return out.subarray(head + 1, head + 1 + size);
  });
}

/** Runs `work` over the items, a few at a time. */
async function each(items, atOnce, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => { for (let i = queue.shift(); i; i = queue.shift()) await work(i); }));
}

/**
 * Builds one branch or commit and puts it at SITE. The files are sent from git (committed ones only), because Vercel
 * clones a repository only for a project linked to it. Spends one of the team's 100 deployments a day.
 */
export async function deploy(ref = "main") {
  const branch = !/^[0-9a-f]{7,40}$/.test(ref);
  if (branch) git("fetch", "-q", "origin", ref);
  const sha = git("rev-parse", branch ? "FETCH_HEAD" : `${ref}^{commit}`).toString().trim();
  const wanted = filesToSend(git("ls-tree", "-r", "-z", sha).toString());
  const contents = readBlobs(wanted.map((f) => f.blob));
  const files = wanted.map((f, i) => ({ ...f, data: contents[i], sha: createHash("sha1").update(contents[i]).digest("hex") }));
  const create = () =>
    vercel("/v13/deployments?forceNew=1", {
      method: "POST",
      body: {
        name: PROJECT,
        project: PROJECT,
        target: "production",
        files: files.map(({ file, mode, sha: digest, data }) => ({ file, mode, sha: digest, size: data.length })),
        // Without this an upload is built from apps/web alone, and npm can't find the packages/ workspaces.
        projectSettings: { framework: "nextjs", rootDirectory: "apps/web", sourceFilesOutsideRootDirectory: true, nodeVersion: "22.x" },
        meta: { ref, commit: sha },
      },
    });
  // Vercel answers a first try with the files it doesn't hold yet; only those are sent, two at a time: more at
  // once makes its bot protection refuse them.
  let d = await create().catch(async (e) => {
    const missing = new Set(e.body?.error?.code === "missing_files" ? e.body.error.missing : []);
    if (!missing.size) throw e;
    const send = [...new Map(files.filter((f) => missing.has(f.sha)).map((f) => [f.sha, f])).values()];
    console.log(`sending ${send.length} file(s)`);
    await each(send, 2, (f) => vercel("/v2/files", { method: "POST", raw: f.data, headers: { "x-vercel-digest": f.sha } }));
    return create();
  });
  console.log(`building ${ref} (${sha.slice(0, 7)}): ${d.id}`);
  while (!["READY", "ERROR", "CANCELED"].includes(d.readyState)) {
    await new Promise((r) => setTimeout(r, 5000));
    d = await vercel(`/v13/deployments/${d.id}`);
  }
  if (d.readyState !== "READY") throw new Error(`The build ended as ${d.readyState}: ${d.errorMessage ?? d.errorCode ?? d.id}`);
  console.log(`live at ${SITE}`);
}
