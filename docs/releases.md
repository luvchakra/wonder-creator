# Releases: from a merge to the live site

Wonder Creator is part of the release pipeline the WonderApps portal runs for every app. The full description is
`docs/releases.md` in the `wonder-apps` repository; this file holds what is particular to Wonder Creator (26 Dec 2026).

| Stage | What runs here | Holds the release? |
|---|---|---|
| Checks | `ci.yml` on the pull request, reported to the portal | As before: merge only when green |
| Tests | Every unit test, on `main`'s new commit (`release.yml`) | Runs only when tests may stop a release |
| Final check | The read-only key-page check in `smoke/`, on the exact version Vercel built, at its private address (`release.yml`) | Runs only when tests may stop a release |
| Go live | The commit status "Release gate" turns green and Vercel switches the live address | A version Vercel can't build never goes live |
| Live check | `smoke/` against https://creator.wonderapps.biz (`release-tests.yml`) | No. The version is already live; a failure is reported |
| Tests beside it | Every unit test and the whole browser suite, on a temporary copy (`release-tests.yml`) | No. Runs only when tests are switched on |

## The switches

They are in the WonderApps portal: CI/CD › Wonder Creator › Tests. A change counts from the next release.

| Switch | Default | On |
|---|---|---|
| Run automatic tests | **off** (owner, 26 Dec 2026) | The tests run beside each version |
| Tests can stop a release | **off** (owner, 26 Dec 2026) | The unit tests and the key-page check run first and a failure stops the release. The whole browser suite still runs beside it and never stops one |
| Check the live site | on | The live check runs after each release |

With both test switches off a version goes live as soon as it is built. The nightly browser run is separate and stays on.

A release starts **at the merge**, beside Vercel's build, so only the build itself is waited for. When tests can stop a release it
starts once the version is built, because the tests need its address. If the merge doesn't start it, Vercel's signal does
(`release-start.yml`). Each helper is started once, by the release itself: `release-tests.yml` when the version is live, and
`release-start.yml` when a release is left for later. `release-approved.yml` looks every hour for a start that got lost.

**The database goes first.** `migrations.yml` runs beside the release after the same merge. `scripts/await-migrations.mjs` keeps
the gate closed until every migration up to that commit is on live. If one failed or was refused, the version is kept off.

The portal gets a change request (`CHG-…`) for each version, with its tickets, test results and history. Reports carry
GitHub's own signed identity, so there is no shared secret.

## What a pull request says

- `Fixes CREATOR-12` closes the ticket once the change is live. `Refs CREATOR-12` only comments on it.
- `Founder check:` and steps, one per line, shows them on the change request. It is a note; it holds nothing.
- Ticket numbers only, never a ticket's text: the repository and its logs are public.

## When the owner is asked

**Releases go live by themselves. The owner is asked only when a change could delete data or can't be undone** (owner, 26 Dec
2026: "remove all these dependencies on me, unless it can destroy the website"). In practice that is a migration that can
lose or break stored data: drop, truncate, delete, rename, change of type, `set not null`, or an `update` or upsert that
overwrites a column or table the same file didn't add. Spending money and sending messages to people are still the owner's to decide, but they aren't part of a release.

A version Vercel can't build stays off the site. A version that was on its way when the site was rolled back is kept off, and
goes out with the next release. Neither asks anyone.

## Database changes that can lose data

`migrations.yml` applies a migration to live **when it is merged**, and there are no backups. So the question comes before the merge:

1. Open the pull request first. The check **"Stored data"** (`ci.yml`) is green when nothing in it can lose data. Otherwise it is
   red and the owner gets the question in the portal.
2. **Never merge while it is red, and never run such SQL on live by hand.** `main` has no required checks, so GitHub won't stop you.
3. After a yes the check runs again by itself (`release-approved.yml`) or by hand. The release then asks nothing more. The yes covers
   those exact files: edit one and it is asked again.

An insert that overwrites rows already there (`on conflict … do update`, `merge`) asks too. Tables and columns made in the same
file don't count, but `create table if not exists` does, because the table may be there already.

The check reads the SQL in the pull request, including `DO` blocks, functions the same file creates and runs, and SQL written as
text inside them. **It can't see what a function already in the database does**, nor a function of the same file that runs inside an
`insert … select`, or whose name is joined into the SQL as text (`execute 'select ' || name`). If a migration does one of these
and that could change or remove stored rows, say so in the pull request and wait for the owner's yes before it is merged.

If one is merged anyway, `migrations.yml` refuses to run it: it asks `release.mjs may-migrate` about every waiting file, so a later
merge can't bring in an earlier unapproved one. The new version is kept off too. Once it is approved and its check is green, run
Database migrations again and then Release, with that commit. Don't open a trial pull request with a risky migration: it sends the owner a real question.

A pull request opened before this check existed needs `main` merged into it, or its migration is refused.

**Add first, remove later.** The live version keeps running for a few minutes after the database has changed, so it must
keep working. One release adds the new column or table; a later one, when no live code uses the old one, removes it.

## What is different from the other apps, and why

- **The test site isn't used.** Updating https://wonder-creator-test.vercel.app from GitHub would need Vercel and Supabase keys
  stored in GitHub. Nobody has approved that. It is still updated with `npm run test-site -- update`.
- **The private address.** Each version's own Vercel address is behind Vercel's sign-in. The checks get in with a pass GitHub
  signs for that run, so no key is stored (owner, 26 Dec 2026). The rule is on the live Vercel project under Deployment
  Protection › Trusted Sources: this repository, `main` only, production only. Everyone else still meets the sign-in, which
  the checks also test. These builds use the live data: checks there only read, and never follow a redirect with the pass.
- **No one-click rollback**: it needs a hosting key. Roll back in Vercel › Deployments.

## When something is stuck

- **A new version isn't going live.** The "Release gate" status on its commit says why. Pending: it is being tested, or waits for
  an answer (then run `release-approved.yml` by hand from the Actions tab after the yes; GitHub can start its schedule hours late). Failed: Vercel couldn't build
  it, or its database change wasn't applied. Missing: `release.yml` didn't start, and `release-start.yml` will start it; or run it
  by hand with the commit (and the address Vercel gave the build, if tests come first).
- **`release-start.yml` never hears from Vercel.** Vercel must send GitHub its deployment events: `gitProviderOptions.disableRepositoryDispatchEvents`
  is off on the live Vercel project.
- **The portal is down.** Vercel › Deployments › the version › Promote skips the gate. For emergencies only.

## The gate itself

The "Release gate" deployment check is a setting of the live Vercel project (production only), added only after the pipeline has
worked once: without a working pipeline it would block every release. Without it, a merge goes live at once and the
pipeline tests and records it afterwards.

`scripts/release.mjs` is a copy from `wonder-apps`; change it there first. Check the live site by hand:
`SMOKE_URL=https://creator.wonderapps.biz npx playwright test -c playwright.smoke.config.ts`.
