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
| Run automatic tests | **off** (Kunal, 26 Dec 2026) | The tests run beside each version |
| Tests can stop a release | **off** (Kunal, 26 Dec 2026) | The unit tests and the key-page check run first and a failure stops the release. The whole browser suite still runs beside it and never stops one |
| Check the live site | on | The live check runs after each release |

With both test switches off a version goes live as soon as it is built. Whatever the switches say, a failed build, a founder
check, a risky database change and anything rolled back still hold a release. The nightly browser run is separate and stays on.

The portal gets a change request (`CHG-…`) for each version, with its tickets, test results and history. Reports carry
GitHub's own signed identity, so there is no shared secret.

## What a pull request says

- `Fixes CREATOR-12` closes the ticket once the change is live. `Refs CREATOR-12` only comments on it.
- `Founder check:` and steps, one per line, holds the change for Kunal's answer.
- Ticket numbers only, never a ticket's text: the repository and its logs are public.

A change also waits for an answer when a migration can lose or break stored data (drop, truncate, delete, rename, change of
type, `not null`). There is no hosting key, so an approved change goes live when `release-approved.yml` next runs. It is
scheduled every 10 minutes, but GitHub can be hours late; run it by hand from the Actions tab to go sooner.

## Database changes: add first, remove later

`migrations.yml` applies a migration to live **when it is merged**, before the release and before anyone answers.
So the hold on a risky migration holds only the new code: **the database has already changed when Kunal is asked**.
The version that is live now must therefore keep working with it. One release adds the new column or table; a later one, when no
live code uses the old one, removes it. Rejecting a change doesn't undo its migration. Say so in the pull request.

## What is different from the other apps, and why

- **The test site isn't used.** Updating https://wonder-creator-test.vercel.app from GitHub would need Vercel and Supabase keys
  stored in GitHub. Nobody has approved that. It is still updated with `npm run test-site -- update`.
- **The private address.** Each version's own Vercel address is behind Vercel's sign-in. The checks get in with a pass GitHub
  signs for that run, so no key is stored (Kunal, 26 Dec 2026). The rule is on the live Vercel project under Deployment
  Protection › Trusted Sources: this repository, `main` only, production only. Everyone else still meets the sign-in, which
  the checks also test. These builds use the live data: checks there only read, and never follow a redirect with the pass.
- **No one-click rollback**: it needs a hosting key. Roll back in Vercel › Deployments.

## When something is stuck

- **A new version isn't going live.** The "Release gate" status on its commit says why. Pending: it is being tested, or waits for
  an answer. Missing: `release.yml` didn't start. `release-start.yml` starts it 12 minutes after the merge; or run it by hand with the commit and the address Vercel gave the build.
- **`release.yml` never starts.** Vercel must send GitHub its deployment events: `gitProviderOptions.disableRepositoryDispatchEvents`
  is off on the live Vercel project.
- **The portal is down.** Vercel › Deployments › the version › Promote skips the gate. For emergencies only.

## The gate itself

The "Release gate" deployment check is a setting of the live Vercel project (production only), added only after the pipeline has
worked once: without a working pipeline it would block every release. Without it, a merge goes live at once and the
pipeline tests and records it afterwards.

`scripts/release.mjs` is a copy from `wonder-apps`; change it there first. Check the live site by hand:
`SMOKE_URL=https://creator.wonderapps.biz npx playwright test -c playwright.smoke.config.ts`.
