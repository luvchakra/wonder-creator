# The test site

A lasting copy of Wonder Creator to try things on before they reach real people (owner, 25 Dec 2026: set it up now, keep it
ready). It has its own address, its own database and only made-up people.

| | Live | Test |
|---|---|---|
| Address | https://creator.wonderapps.biz | https://wonder-creator-test.vercel.app |
| Supabase project | `wonder-creator` (`dgyjzyyhayctcdrpgyji`) | `wonder-creator-test` (`gjkjlhpzijldqmsorwxa`), Free plan, Mumbai |
| Vercel project | `wonder-creator`, builds every merge to `main` | `wonder-creator-test`, builds only when told to |
| AI | Gemini | the free offline model: placeholder drafts, labelled as such |
| Email, Huddle voice and video, Google sign-in, payments, Careers | as connected | not connected, and each says so |
| Search engines | public pages | asked to stay away (`X-Robots-Tag`) |

Every page of the test site has a "Test site · made-up data only" strip (`WONDERCREATOR_TEST_SITE=on`,
`apps/web/src/lib/test-site.ts`). The switch is set nowhere else.

## Today, and later

**Today** changes still go straight to live when their pull request is merged. The test site doesn't change that.

**When the owner says to start testing first** (before launch): a change is put on the test site from its branch, the owner tries it
there, and only then is it merged, which puts it live. Migrations are tried on the test database the same way.

## Keeping it up to date

```bash
npm run test-site -- update            # new migrations, then the code on main
npm run test-site -- update <branch>   # check the branch out first: its migrations come from the working copy
npm run test-site -- settings          # after changing sign-in rules or Vercel settings in scripts/test-site/
npm run test-site -- seed [password]   # the made-up people; on a later run it only changes their password
TEST_SITE_PASSWORD=… npm run test-site -- admin <email>   # a real person as administrator; then deploy
```

In the project's cloud sessions the network adds the Supabase and Vercel tokens. Elsewhere set `SUPABASE_ACCESS_TOKEN` and
`VERCEL_TOKEN`. The scripts hold the test database's reference and refuse any other (`scripts/test-site/supabase.mjs`).

Each `update` or `deploy` spends one of the 100 deployments a day the Vercel team shares with live. The Vercel project is
deliberately **not linked** to the repository: linked, every merge would build twice (`docs/performance.md` › Build slots).

A migration that was applied to the test database and then edited isn't applied again. Correct it with a new migration, or
undo it on the test database by hand and delete its row from `app.applied_migrations`.

## People

`test-admin@example.com` (platform administrator), `test-asha@example.com` and `test-ravi@example.com`. They follow each
other and share a Creative Room. `example.com` can't receive email. The password isn't in the repository, which is public:
run `seed` with a new one. Anyone may also sign up on the test site; accounts are confirmed at once. The app sends no
email there. A password reset is written and sent by the live site instead, marked "Test site", and only to an administrator's
own mailbox (`docs/sign-in-emails.md`).

A real person who manages the site (26 Dec 2026) has an account made with `admin`. The address is kept in the test database
and in Vercel, never in this public repository. `update`, `deploy` and `seed` don't touch that account; `settings` keeps every
administrator already there. At the first sign-in they agree to the terms and choose a name and handle themselves.

## Rules

- Made-up data only. Never copy live data here.
- Nothing that costs money. Don't save a paid AI key, a mailbox, or a payment key on the test site without the owner's yes.
- Nothing is sent to real people. A new account's address is never written to.

## What it costs

Nothing (checked 25 Dec 2026). Supabase Free allows two active projects per owner, and live and test are those two, so
another needs a paid plan or a paused project. Vercel Hobby allows 200 projects; the two sites share its monthly limits, and going
over pauses use instead of charging. Supabase pauses a Free project after about a week without activity. The daily background
job queries the test database, which should keep it awake; if it is paused, resume it from the Supabase dashboard.
