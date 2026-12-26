// Made-up people and work for the test site (docs/test-site.md). Never a copy of live data. Everything is made through the
// app's own API, as each person, so it obeys the same rules as real use. example.com can't receive email (RFC 2606).
import { randomBytes, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { SITE, SUPABASE_URL, keys } from "./supabase.mjs";

export const PEOPLE = {
  admin: { email: "test-admin@example.com", name: "Test Admin", handle: "test_admin", bio: "Runs the test site.", disciplines: ["Writing"] },
  asha: { email: "test-asha@example.com", name: "Asha Verma", handle: "test_asha", bio: "Poems and small stories about the coast. (A made-up person.)", disciplines: ["Writing", "Poetry"] },
  ravi: { email: "test-ravi@example.com", name: "Ravi Menon", handle: "test_ravi", bio: "Songs, field recordings and the odd short film. (A made-up person.)", disciplines: ["Music", "Filmmaking"] },
};

/** Creates the account, or updates an existing one. With no password a new account can't be signed in to, and an old one keeps its own. */
export async function ensureUser({ email, name }, password, secret) {
  const headers = { apikey: secret, "content-type": "application/json" };
  const list = await (await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=1000`, { headers })).json();
  const existing = list.users?.find((u) => u.email === email);
  if (existing && password) {
    // The database refuses a new password without the server's one-minute permit (docs/security.md): ask for it, as the app does.
    const permit = await fetch(`${SUPABASE_URL}/rest/v1/rpc/account_allow_password_change`, { method: "POST", headers, body: JSON.stringify({ p_user: existing.id }) });
    if (!permit.ok) throw new Error(`${email}: no permit to change the password (${permit.status})`);
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users${existing ? `/${existing.id}` : ""}`, {
    method: existing ? "PUT" : "POST",
    headers,
    body: JSON.stringify({ email, email_confirm: true, ...(password ? { password } : {}), ...(name ? { user_metadata: { display_name: name } } : {}) }),
  });
  if (!res.ok) throw new Error(`${email}: ${res.status} ${await res.text()}`);
}

/** Signs in and returns a client for the test site's API carrying that person's session cookies. */
async function signIn(person, password, publishable) {
  const jar = new Map();
  const auth = createServerClient(SUPABASE_URL, publishable, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (all) => all.forEach((c) => jar.set(c.name, c.value)) },
  });
  const { error } = await auth.auth.signInWithPassword({ email: person.email, password });
  if (error) throw new Error(`${person.email} can't sign in: ${error.message}`);
  const cookie = [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
  return async (method, route, body) => {
    const res = await fetch(`${SITE}/api/v1${route}`, { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const text = await res.text();
    if (!res.ok) throw new Error(`${person.handle} ${method} ${route}: ${res.status} ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : null;
  };
}

async function onboard(api, person) {
  await api("POST", "/privacy/consents", { method: "consent_prompt", choices: ["terms", "privacy_notice", "age_confirmation"].map((purpose) => ({ purpose, granted: true })) });
  await api("POST", "/creators/onboarding/about", { displayName: person.name, handle: person.handle });
  await api("PUT", "/creators/me/about", { displayName: person.name, handle: person.handle, bio: person.bio, location: "", showLocation: false, languages: ["English"] });
  await api("PUT", "/creators/me/identity", { disciplines: person.disciplines, skills: [], interests: [] });
}

export async function seed(password = `Test-${randomBytes(6).toString("hex")}`) {
  const { publishable, secret } = await keys();
  const creators = await rest(secret, "creators?select=id,handle");
  const fresh = !creators.some((c) => c.handle === PEOPLE.asha.handle);
  const api = {};
  for (const [key, person] of Object.entries(PEOPLE)) {
    await ensureUser(person, password, secret);
    api[key] = await signIn(person, password, publishable);
    if (!creators.some((c) => c.handle === person.handle)) await onboard(api[key], person);
  }
  if (fresh) await addWork(api, secret);
  console.log(`${fresh ? "Made-up people and work added" : "People were already there; only the password changed"}.`);
  console.log(`Sign in at ${SITE}/sign-in as ${Object.values(PEOPLE).map((p) => p.email).join(", ")}\nPassword: ${password}`);
}

const rest = (secret, query) => fetch(`${SUPABASE_URL}/rest/v1/${query}`, { headers: { apikey: secret } }).then((r) => (r.ok ? r.json() : r.text().then((t) => Promise.reject(new Error(`${query}: ${r.status} ${t}`)))));

async function addWork({ asha, ravi }, secret) {
  const id = Object.fromEntries((await rest(secret, "creators?select=id,handle")).map((c) => [c.handle, c.id]));
  await asha("POST", `/creators/${id.test_ravi}/follow`, { on: true });
  await ravi("POST", `/creators/${id.test_asha}/follow`, { on: true });
  const note = (api, text) => api("POST", "/capture", { kind: "note", clientId: randomUUID(), text });
  await note(asha, "The ferry was late again and nobody minded. Everyone looked at the water.");
  await note(asha, "Idea: a story told only through things left behind on the jetty.");
  await note(ravi, "Rain on the tin roof, about 90 beats a minute. Record it properly next time.");
  const { artifact: poem } = await asha("POST", "/artifacts", { artifactType: "poem", title: "Late ferry", content: "The ferry was late.\nNobody minded.\n\nWe lent our faces to the water\nand it gave them back, moving." });
  await asha("POST", "/artifacts", { artifactType: "story", title: "What the jetty kept", content: "A blue umbrella. One sandal. A radio, still warm.\n\nMira wrote each of them down before the tide could change its mind." });
  await ravi("POST", "/artifacts", { artifactType: "lyrics", title: "Tin roof", content: "Verse 1\nCount the rain with me\nninety to the minute\n\nChorus\nTin roof, tin roof\nplay it again" });
  await asha("POST", "/scrapbook", { body: "First lines are easy. It's the second line that decides everything." });
  await ravi("POST", "/scrapbook", { body: "Spent the morning recording a gate. It has three notes." });
  const { conversation } = await asha("POST", "/open-conversations", { intent: "critique", title: "Does this poem end too soon?", body: "It's four lines and a turn. I keep wanting to add more.", visibility: "community", source: { type: "creation", id: poem.id } });
  await ravi("POST", `/open-conversations/${conversation.id}/replies`, { body: "Leave it. The last line is still moving when it stops." });
  const { project } = await asha("POST", "/projects", { title: "Songs from the jetty", brief: "Asha's words, Ravi's tunes. Three short songs.", status: "active", template: "song" });
  const { crew } = await asha("POST", `/projects/${project.id}/crew`, {});
  await asha("POST", `/crews/${crew.id}/members`, { creatorId: id.test_ravi, roleTitle: "Music" });
  await ravi("POST", `/crews/${crew.id}/respond`, { accept: true });
}
