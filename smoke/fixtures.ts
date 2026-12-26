import { test as base, type Route } from "@playwright/test";

/**
 * Vercel builds each version at an address of its own, behind Vercel's sign-in. The release workflow gets in with a
 * short-lived pass GitHub signs for it (Vercel › Deployment Protection › Trusted Sources: this repository's main branch
 * only, docs/releases.md). Nothing is stored. The pass goes only to that address: a header added with `route.continue` would
 * travel on with a redirect, so each request is sent on its own and a redirect is never followed.
 */
const site = new URL(process.env.SMOKE_URL!);
/** The site under test is one of the live project's own Vercel addresses, not the public one. */
export const closed = /^wonder-creator-[a-z0-9]+-wonder-team4\.vercel\.app$/.test(site.hostname);

let pass = "";
let until = 0;
async function entry(): Promise<Record<string, string>> {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: ask, ACTIONS_ID_TOKEN_REQUEST_TOKEN: as } = process.env;
  if (!closed || !ask || !as) return {};
  if (Date.now() > until) {
    const res = await fetch(`${ask}&audience=${encodeURIComponent("https://github.com/luvchakra")}`, { headers: { Authorization: `Bearer ${as}` } });
    if (!res.ok) throw new Error(`GitHub gave no identity token (${res.status}).`);
    pass = ((await res.json()) as { value: string }).value;
    until = Date.now() + 2 * 60_000;
    console.log(`::add-mask::${pass}`);
  }
  return { "x-vercel-trusted-oidc-idp-token": pass };
}

/** Sends one request with the pass. A redirect comes back as an answer without its address, so the browser can't follow it. */
export async function send(route: Route, headers: Record<string, string>) {
  const response = await route.fetch({ headers: { ...route.request().headers(), ...headers }, maxRedirects: 0 });
  const answer = response.headers();
  if (response.status() >= 300 && response.status() < 400) delete answer.location;
  await route.fulfill({ response, headers: answer });
}

export const test = base.extend({
  context: async ({ context }, run) => {
    if (closed) await context.route((url) => url.origin === site.origin, async (route) => send(route, await entry()));
    await run(context);
    // Pages may still be fetching ahead when a check ends; those requests don't matter.
    await context.unrouteAll({ behavior: "ignoreErrors" });
  },
  request: async ({ playwright }, run) => {
    const request = await playwright.request.newContext({ baseURL: site.origin, extraHTTPHeaders: await entry(), maxRedirects: 0 });
    await run(request);
    await request.dispose();
  },
});
export { expect } from "@playwright/test";
