// The test site's own Vercel project (docs/test-site.md). It is not linked to the repository, so merges to `main` never
// spend a build slot on it (docs/performance.md › Build slots): it changes only when `deploy` is run.
import { randomBytes } from "node:crypto";
import { SITE, SUPABASE_URL, call, keys } from "./supabase.mjs";

const TEAM = "team_hlD8reKNZ47T9ZRZSv6whSyU";
const PROJECT = "wonder-creator-test";
const REPO_ID = 1389140247; // luvchakra/wonder-creator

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

export async function configure(adminEmail) {
  await vercel(`/v9/projects/${PROJECT}`, { method: "PATCH", body: { nodeVersion: "22.x" } });
  const env = siteEnv({ ...(await keys()), adminEmail, cronSecret: randomBytes(32).toString("hex") });
  await vercel(`/v10/projects/${PROJECT}/env?upsert=true`, {
    method: "POST",
    body: Object.entries(env).map(([key, value]) => ({ key, value, target: ["production"], type: SECRETS.has(key) ? "sensitive" : "encrypted" })),
  });
  console.log(`Vercel settings saved: ${Object.keys(env).join(", ")}`);
}

/** Builds one commit or branch from GitHub and puts it at SITE. Spends one of the team's 100 deployments a day. */
export async function deploy(ref = "main") {
  const sha = /^[0-9a-f]{40}$/.test(ref) ? ref : undefined;
  let d = await vercel("/v13/deployments?forceNew=1", {
    method: "POST",
    body: { name: PROJECT, project: PROJECT, target: "production", gitSource: { type: "github", repoId: REPO_ID, ref, ...(sha ? { sha } : {}) } },
  });
  console.log(`building ${ref}: ${d.id}`);
  while (!["READY", "ERROR", "CANCELED"].includes(d.readyState)) {
    await new Promise((r) => setTimeout(r, 5000));
    d = await vercel(`/v13/deployments/${d.id}`);
  }
  if (d.readyState !== "READY") throw new Error(`The build ended as ${d.readyState}: ${d.errorMessage ?? d.inspectorUrl ?? d.id}`);
  console.log(`live at ${SITE} (${d.meta?.githubCommitSha?.slice(0, 7) ?? ref})`);
}
