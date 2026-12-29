# Sign-up, password reset and email change messages

Supabase Auth keeps the accounts and makes the links. The app writes and sends the emails (CREATOR-83, owner, 26 Dec 2026):
Supabase's **Send Email Hook** calls `app.send_auth_email` in the database, which hands each one to `POST /api/v1/auth-email`
(`apps/web/src/lib/auth-mail.ts`). That sends it from the mailbox in Platform admin › Platform connections, in the look and branding every email has (`docs/emails.md`).

- Why through the database: Supabase gives a web address 5 seconds to answer and refuses the sign-up or reset without one, and
  after a quiet spell the app took longer (seen twice, 26 Dec 2026). The function leaves the request with `pg_net` and answers at
  once; the request goes out when the sign-up is saved, so a link never arrives before its account.
- Every request is signed with a shared secret (Standard Webhooks) and refused without it or when older than 5 minutes. The app
  reads it from `WONDERCREATOR_AUTH_EMAIL_SECRET`, the database from Vault (`auth_email_hook_secret`). Never write it down here.
- The person isn't told when an email fails, so the database looks after it. Each one waits in `app.auth_emails` until the app
  says it was sent; `app.auth_emails_check` (every minute, `pg_cron`) asks again, three times in all. After that it is in App
  errors ("An email couldn't be sent") and the administrators are emailed, at most once a day, as soon as the app can send at all.
  A newer request for the same email replaces an older one, whose link no longer works. The app's answers are in
  `net._http_response` for 6 hours.
- **An email doesn't arrive?** Switch the hook off (Authentication › Hooks › Send Email, or `hook_send_email_enabled: false`).
  Supabase then sends its own copy of the templates through its own copy of the mailbox, both kept for this.
- To change the secret: save the new one in the hosting settings, deploy, then change it in Vault. In between, emails fail.
- The test site has no mailbox, so its database calls the live site too, signed with `WONDERCREATOR_AUTH_EMAIL_SECRET_TEST`. Those
  emails say "Test site", link only there, and go only to platform administrators' own mailboxes ("+" addresses included).

## Live settings

Not in the repository (project `dgyjzyyhayctcdrpgyji`, Authentication):

| Setting | Value | Why |
|---|---|---|
| Send Email Hook | `pg-functions://postgres/app/send_auth_email`, on | The app sends the emails |
| Before User Created and Custom Access Token hooks | `pg-functions://postgres/app/before_user_created` and `pg-functions://postgres/app/before_sign_in`, on | "Coming soon" for sign-in and sign-up (`coming-soon.md`) |
| SMTP | The mailbox saved in Platform admin › Platform connections › Email | For when the hook is off. Without it, Supabase only emails its own team members, 2 an hour. Saving a new mailbox or password in the app does not change this copy: update both |
| Site URL | `https://creator.wonderapps.biz` | All lowercase. The email links start with it |
| Redirect URLs | `https://creator.wonderapps.biz/auth/callback**` | All lowercase: the match is case-sensitive. Google sign-in and older links return here |
| Confirm signup, Reset password and Change email address templates | `supabase/templates/confirmation.html`, `recovery.html`, `email_change.html` | They link to `/auth/confirm`. Generated, never edited by hand: `docs/emails.md` |
| Subjects | As in `supabase/config.toml` | Each names the app, because one mailbox sends for several, and ends with a request number (`docs/emails.md`). Update by hand after a rename |
| Require current password when updating | On | A second layer: the database already refuses a password the server hasn't checked (`docs/security.md`) |
| Secure email change | On | A new sign-in email needs the link in both the old and the new inbox |
| Emails per hour | 30 | Set under Rate limits |

`/auth/confirm` takes the link's one-time token. It works in any browser (the older `/auth/callback?code=…` links only work
in the browser that asked), and it waits for a button press, so a mail scanner that opens links can't use the token up.
A sign-up goes on to onboarding; a reset goes on to `/reset-password`, with the two-step code first when that is on.
The Terms aren't asked about twice: the box ticked on the sign-up form travels with the sign-up (`agreed_notice`) and is
recorded when the link is confirmed, unless the notice has changed since.

A new sign-in email (Settings › Privacy & Security) is asked for through `/api/v1/account/email` after step-up. Both
addresses get a link, in any order; the second one makes the change and signs in there. Someone who joined with Google
keeps signing in with the same Google account. The local stack confirms addresses by itself (`enable_confirmations =
false`), which also makes one link enough there; the live project needs both.

Release order: the page must be live before the templates point to it.

Tests: `e2e/sign-in-emails.spec.ts` reads real messages from the local stack's mail catcher. After changing
`config.toml` or a template, run `npx supabase stop && npx supabase start`.
