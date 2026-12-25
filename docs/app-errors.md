# App errors

When something breaks for a creator, the team hears of it without waiting for a complaint (Kunal, 24 Dec 2026).

## What is caught

- Every `log("error", …)` on the server: an API request that failed on our side, a connected service that failed, CreativeMind
  failing, background work that failed for good, an email (Contact, Send to Kindle) that wouldn't send.
- Every page or action that threw (`onRequestError`).

Not caught: refusals and "not found" (answers, not failures); "not connected"; a crash inside the browser only; the site or
the database being down altogether (nothing is running to notice, or nowhere to write it).

So: something the team should act on is logged as `error`; anything expected or retried is `warn`.

## What is kept (`app_errors`, migration `20261224000107`)

One row per kind of failure: what failed, the route with its ids and names taken out, a cleaned message, how many times, when,
and the last request id or page digest to find it in the server log. **Never who it happened to, or what they wrote**
(`cleanDetail` drops quoted words, addresses, links, ids and long numbers). The 500 most recent kinds; gone 90 days after
last seen. An instance writes the same failure at most every ten seconds and carries the count, so counts can fall short.

## Telling the team

- **Platform admin › App errors** (`/admin/errors`), platform administrators only (`WONDERCREATOR_PLATFORM_ADMIN_EMAILS`); anyone
  else gets "not found". Open and Fixed lists; **Mark fixed** is audited. One that happens again is open again.
- **Email** to those administrators (else the Contact inbox) when a mailbox is connected (Platform admin › Platform connections ›
  Email): the first time, when a fixed one returns, and once a day while it goes on. At most ten an hour. The page says when
  alerts aren't being emailed.

- **Send a test alert**, on the same page once a mailbox is connected, logs a made-up failure (`alerts.test`) that goes the
  same way as a real one: counted, listed, emailed. Press it after changing the mailbox. The email says nothing is broken;
  mark the row fixed afterwards. Each test is emailed again, within the limit of ten an hour.

## Code and tests

`apps/web/src/instrumentation.ts`, `lib/app-errors/` (`describe.ts` pure, `report.ts` the sink and email, `service.ts` reading),
`setErrorSink` in `packages/core/src/log.ts`, `/api/v1/admin/errors/[id]`,
`/api/v1/admin/errors/test`. Tests: `lib/app-errors/*.test.ts`,
`tests/db/app-errors.test.ts`, `e2e/app-errors.spec.ts`.
