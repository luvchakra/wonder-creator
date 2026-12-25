# Sign-up and password reset emails

Supabase Auth sends these, not the app. They need live settings that are not in the repository (project
`dgyjzyyhayctcdrpgyji`, Authentication):

| Setting | Value | Why |
|---|---|---|
| SMTP | The mailbox saved in Settings › Platform connections › Email | Without it, Supabase only emails its own team members, 2 an hour. Saving a new mailbox or password in the app does not change this copy: update both |
| Site URL | `https://creator.wonderapps.biz` | All lowercase. The email links start with it |
| Redirect URLs | `https://creator.wonderapps.biz/auth/callback**` | All lowercase: the match is case-sensitive. Google sign-in and older links return here |
| Confirm signup and Reset password templates | `supabase/templates/confirmation.html`, `recovery.html` | They link to `/auth/confirm` |
| Require current password when updating | On | A second layer: the database already refuses a password the server hasn't checked (`docs/security.md`) |
| Emails per hour | 30 | Set under Rate limits |

`/auth/confirm` takes the link's one-time token. It works in any browser (the older `/auth/callback?code=…` links only work
in the browser that asked), and it waits for a button press, so a mail scanner that opens links can't use the token up.
A sign-up goes on to onboarding; a reset goes on to `/reset-password`, with the two-step code first when that is on.

Release order: the page must be live before the templates point to it.

Tests: `e2e/sign-in-emails.spec.ts` reads real messages from the local stack's mail catcher. After changing
`config.toml` or a template, run `npx supabase stop && npx supabase start`.
