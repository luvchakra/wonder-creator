# How emails look

CREATOR-08 (Kunal, 25 Dec 2026: "format it nicely"). Code: `apps/web/src/lib/mail-layout.ts`; tests `mail-layout.test.ts`.

Every email has one look: the logo, a title, a few lines, at most one button, and a small footer that says why it came. The
caller passes a `MailBody` (words only) to `sendAppMail`, never HTML. The same words go out as plain text beside it. A book
sent to a Kindle is the exception: only Amazon reads that one.

A link opened signed out leads to its page after signing in: the proxy notes the page asked for and `requireSession` passes it
on (`apps/web/src/lib/asked-path.ts`).

## One email, one line in the inbox

Gmail puts emails with the same sender and subject in one conversation and folds away whatever repeats the one before, button
included (HUB-35, 26 Dec 2026). So the sign-in emails and confirmation codes end their subject with a short request number: for a
link, four characters from the middle of its own token, too few to be any use. Everything else the app sends carries a new `X-Entity-Ref-ID`.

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

Sign-up, password reset and email change go out like every other email, so they carry the logo and follow Platform admin ›
Branding. Their words are in `apps/web/src/lib/sign-in-mail.ts`; Supabase makes the link and `auth-mail.ts` writes and sends
(`docs/sign-in-emails.md`).

`supabase/templates/*.html` hold the same words for when the hook is switched off, and for local development. After changing the
words, run `npx vitest run apps/web/src/lib/mail-layout.test.ts -u` (without `-u` the test fails when a file and the words
differ) and send the files to the live project's Authentication settings. Sent that way they can't hold a picture, so the name
in words takes the logo's place.

## The logo

The name, logo and colours follow Platform admin › Branding (`docs/branding.md`). What follows is the
original logo, used until another is uploaded.

`node scripts/prepare-email-logo.mjs` writes the supplied logo as a PNG into `packages/ui/src/brand/email-logo.ts`, on white so it
survives dark mode. It is 96 px wide and under 3 KB on purpose: with the 21 KB one, Gmail showed a paperclip beside every
email in the inbox list, and with this one it doesn't (HUB-36, tried in a real inbox, 26 Dec 2026). The file name and the
Content-ID made no difference. An uploaded logo is made as small when an email is sent. Emails sent on 25 Dec 2026 load `brand/kit/email-logo.*.png` from the site: don't delete that file.
