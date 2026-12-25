# How emails look

CREATOR-08 (Kunal, 25 Dec 2026: "format it nicely"). Code: `apps/web/src/lib/mail-layout.ts`; tests `mail-layout.test.ts`.

Every email has one look: the logo, a title, a few lines, at most one button, and a small footer that says why it came. The
caller passes a `MailBody` (words only) to `sendAppMail`, never HTML. The same words go out as plain text beside it. A book
sent to a Kindle is the exception: only Amazon reads that one.

## Staying out of spam

- Our own address only: every link and the one picture start with the app's address. No link shorteners, trackers or
  attachments, no hidden preview text, no scripts, under 10 KB. A test holds these.
- Always a plain-text part, and a From that is the signed-in mailbox. Emails that can be turned off keep their
  `List-Unsubscribe` headers.
- `wonderapps.biz` publishes SPF, DKIM and DMARC records for the GoDaddy mailbox (looked up 25 Dec 2026). Changing the mail
  provider means changing those records first.
- Plain words: no capitals, exclamation marks or urgency.

## The sign-in emails

Supabase sends these from `supabase/templates/*.html`, which come from the same layout. Change the words in
`mail-layout.test.ts`, then run `npx vitest run apps/web/src/lib/mail-layout.test.ts -u`; without `-u` the test fails when a
file and the layout differ. The live project has its own copy: after the merge is live (the logo must be there first), send
the three files to the project's Authentication settings (`docs/sign-in-emails.md`). They go out as HTML only.

## The logo

`node scripts/prepare-email-logo.mjs` renders the supplied logo to a PNG, on white so it survives dark mode. Never delete an
earlier PNG: emails already sent still point to it.
