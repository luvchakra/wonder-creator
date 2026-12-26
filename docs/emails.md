# How emails look

CREATOR-08 (Kunal, 25 Dec 2026: "format it nicely"). Code: `apps/web/src/lib/mail-layout.ts`; tests `mail-layout.test.ts`.

Every email has one look: the logo, a title, a few lines, at most one button, and a small footer that says why it came. The
caller passes a `MailBody` (words only) to `sendAppMail`, never HTML. The same words go out as plain text beside it. A book
sent to a Kindle is the exception: only Amazon reads that one.

A link opened signed out leads to its page after signing in: the proxy notes the page asked for and `requireSession` passes it
on (`apps/web/src/lib/asked-path.ts`).

## One email, one line in the inbox

Gmail puts emails with the same sender and subject in one conversation and folds away whatever repeats the one before, button
included (HUB-35, 26 Dec 2026). So the sign-in emails and confirmation codes end their subject with a short request number: for
Supabase's, four characters from the middle of the link's own token (`slice .TokenHash 8 12` in `supabase/config.toml`; too
few to be any use), because its subjects can't hold a time. Everything else the app sends carries a new `X-Entity-Ref-ID`.

## Staying out of spam

- Nothing loads from the web, so no mail app asks "show images?", even the first time (Kunal, 25 Dec 2026: "so that none of
  the emails face this issue"). The logo travels inside the email, with no file name, so it isn't listed as an attachment.
- Every link starts with the app's address. No link shorteners or trackers, no hidden preview text, no scripts, and the HTML
  stays under 10 KB. Tests hold all of this, for every place that sends and every template file.
- Always a plain-text part, and a From that is the signed-in mailbox. Emails that can be turned off keep their
  `List-Unsubscribe` headers.
- `wonderapps.biz` publishes SPF, DKIM and DMARC records for the GoDaddy mailbox (looked up 25 Dec 2026). Changing the mail
  provider means changing those records first.
- Plain words: no capitals, exclamation marks or urgency.

## The sign-in emails

These don't follow Platform admin › Branding: update them by hand after a rename.

Supabase sends these from `supabase/templates/*.html`, which come from the same layout. Change the words in
`mail-layout.test.ts`, then run `npx vitest run apps/web/src/lib/mail-layout.test.ts -u`; without `-u` the test fails when a
file and the layout differ. The live project has its own copy: after merging, send the three files to the project's
Authentication settings (`docs/sign-in-emails.md`). They go out as HTML only, and Supabase can't put a picture inside an
email, so the name in words takes the logo's place.

## The logo

The name, logo and colours follow Platform admin › Branding (`docs/branding.md`), except in the sign-in emails. What follows is
the original logo, used until another is uploaded.

`node scripts/prepare-email-logo.mjs` writes the supplied logo as a PNG into `packages/ui/src/brand/email-logo.ts`, on white so it
survives dark mode. It is 96 px wide and under 3 KB on purpose: with the 21 KB one, Gmail showed a paperclip beside every
email in the inbox list, and with this one it doesn't (HUB-36, tried in a real inbox, 26 Dec 2026). The file name and the
Content-ID made no difference. An uploaded logo is made as small when an email is sent. Emails sent on 25 Dec 2026 load `brand/kit/email-logo.*.png` from the site: don't delete that file.
