# Sign-up, password reset and email change messages

Supabase Auth sends these, not the app. They need live settings that are not in the repository (project
`dgyjzyyhayctcdrpgyji`, Authentication):

| Setting | Value | Why |
|---|---|---|
| SMTP | The mailbox saved in Platform admin › Platform connections › Email | Without it, Supabase only emails its own team members, 2 an hour. Saving a new mailbox or password in the app does not change this copy: update both |
| Site URL | `https://creator.wonderapps.biz` | All lowercase. The email links start with it |
| Redirect URLs | `https://creator.wonderapps.biz/auth/callback**` | All lowercase: the match is case-sensitive. Google sign-in and older links return here |
| Confirm signup, Reset password and Change email address templates | `supabase/templates/confirmation.html`, `recovery.html`, `email_change.html` | They link to `/auth/confirm`. Generated, never edited by hand: `docs/emails.md` |
| Subjects | As in `supabase/config.toml` | Each names the app: one mailbox sends for several apps, and Gmail puts the same subject from the same sender in one conversation. Update by hand after a rename |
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
