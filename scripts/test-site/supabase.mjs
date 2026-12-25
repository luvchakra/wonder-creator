// The test site's own database (docs/test-site.md). Everything here talks to this one project and refuses the live one.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const TEST_REF = "gjkjlhpzijldqmsorwxa";
export const LIVE_REF = "dgyjzyyhayctcdrpgyji";
export const SITE = "https://wonder-creator-test.vercel.app";
export const SUPABASE_URL = `https://${TEST_REF}.supabase.co`;

/** Stops before anything is written if the target was ever pointed at the live database. */
export function assertTestProject(ref) {
  if (ref === LIVE_REF || ref !== TEST_REF) throw new Error(`Refusing: ${ref} is not the test database (${TEST_REF}).`);
}

/** One call to a provider's API. In the cloud session the network adds the token; elsewhere it comes from `tokenEnv`. */
export async function call(url, { method = "GET", body, raw, headers = {}, tokenEnv } = {}) {
  const token = tokenEnv ? process.env[tokenEnv] : undefined;
  const res = await fetch(url, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(raw ? { "content-type": "application/octet-stream" } : {}), ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  const json = text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null;
  if (!res.ok) throw Object.assign(new Error(`${method} ${new URL(url).pathname}: ${res.status} ${text.slice(0, 600)}`), { body: json });
  return json;
}

export function management(route, options = {}) {
  assertTestProject(TEST_REF);
  return call(`https://api.supabase.com/v1/projects/${TEST_REF}${route}`, { ...options, tokenEnv: "SUPABASE_ACCESS_TOKEN" });
}

export const sql = (query) => management("/database/query", { method: "POST", body: { query } });

/** The publishable (browser) and secret (server) keys. The secret one is never printed. */
export async function keys() {
  const all = await management("/api-keys?reveal=true");
  const publishable = all.find((k) => k.type === "publishable")?.api_key ?? all.find((k) => k.name === "anon")?.api_key;
  const secret = all.find((k) => k.type === "secret")?.api_key ?? all.find((k) => k.name === "service_role")?.api_key;
  if (!publishable || !secret) throw new Error("The test database has no API keys.");
  return { publishable, secret };
}

/** Migration files the database hasn't recorded, in the order the live workflow applies them. */
export function pendingMigrations(files, applied) {
  const done = new Set(applied);
  const sorted = files.filter((f) => f.endsWith(".sql")).sort();
  for (const f of sorted) if (!/^[0-9]{14}_[a-z0-9_]+\.sql$/.test(f)) throw new Error(`Unexpected migration file name: ${f}`);
  return sorted.filter((f) => !done.has(f));
}

/** Same rules as .github/workflows/migrations.yml: filename order, one transaction each, recorded in app.applied_migrations. */
export async function migrate() {
  const dir = path.join(ROOT, "supabase/migrations");
  await sql(`create schema if not exists app;
    create table if not exists app.applied_migrations (filename text primary key, applied_at timestamptz not null default now(), applied_by text not null default current_user, checksum text);
    revoke all on app.applied_migrations from public, anon, authenticated;`);
  const applied = (await sql("select filename from app.applied_migrations")).map((r) => r.filename);
  const pending = pendingMigrations(readdirSync(dir), applied);
  for (const name of pending) {
    const text = readFileSync(path.join(dir, name), "utf8");
    const sum = createHash("sha256").update(text).digest("hex");
    try {
      await sql(`begin;\n${text}\ninsert into app.applied_migrations(filename, checksum) values ('${name}', '${sum}');\ncommit;`);
    } catch (e) {
      throw new Error(`${name}: ${e.message}`);
    }
    console.log(`applied ${name}`);
  }
  console.log(`${pending.length} migration(s) applied, ${applied.length} already there.`);
}
