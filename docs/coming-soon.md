# "Coming soon" for sign-in and sign-up

Kunal, 28 Dec 2026: "show coming soon for signup and sign in for users, grey out the buttons, give option in platform admin
to enable them back. only for platform admin keep option open to login and use it as user or admin".

**Platform admin › Sign-in and sign-up** (`/admin/sign-in`) has a switch for each. Both are audited (`admin.door_switched`).

| | Sign-in off | Only sign-up off |
|---|---|---|
| Landing, About, header, footer | Grey "Coming soon", nothing to press | Sign in works; Start Creating is grey |
| `/sign-in` | Coming soon | The form; "New accounts are coming soon" |
| `/sign-up` | Coming soon (a new account would be signed in) | Coming soon |
| Administrators | `/sign-in/admin`, linked from `/sign-in` and the footer | `/sign-in` as usual |

- **An administrator** is anyone in `WONDERCREATOR_PLATFORM_ADMIN_EMAILS`. They use the app as a creator, and Platform admin
  from the account menu, as always.
- **Someone already signed in stays signed in** (Claude's choice): refreshing a session isn't a new sign-in. They can
  still confirm their password, to delete their account for example.
- Public pages, shared links and the contact form are untouched.
- An emailed link (reset, confirm, change of address) signs in, so it is refused too, unless it is an administrator's.

## The waitlist

Asked for in WonderApps and allowed by Kunal, 28 Dec 2026: "an easy option to join the waitlist". While sign-up is closed, the
landing page, `/sign-in` and `/sign-up` have one email field and one button (`components/public/waitlist-form.tsx`).

- `POST /api/v1/waitlist` saves the address and the time in `public.waitlist` (server only), and answers the same for an address
  already there. It is throttled, and refused while sign-up is open.
- **Platform admin › Waitlist** (`/admin/waitlist`): the list, a download, and Remove for someone who asks. Both are audited.
- Nothing is emailed by itself. Whoever opens sign-up tells the people on the list, once; the page promises no other use.
- An address is deleted after 12 months (`app.run_retention`), as the Privacy notice says.

## Who refuses

Supabase Auth itself, through two functions in the database (migration 132), so calling it directly gets nobody in:

| Hook (Authentication › Hooks) | Function | When |
|---|---|---|
| Before User Created | `app.before_user_created` | Every new account, by email or Google |
| Custom Access Token | `app.before_sign_in` | Every new session, by password, Google or emailed link |

The switches are rows of `feature_flags`, `sign_in_open` and `sign_up_open`; no row means open. The database can't read the
server's settings, so the app copies the administrators' addresses to `app.sign_in_admins` before a door closes and whenever
`/sign-in/admin` opens: after adding an administrator, that page is enough. An empty list is refused.

## If nobody can get in

Any one of these, on the live database or in Supabase:

- `update public.feature_flags set enabled = true where name in ('sign_in_open', 'sign_up_open');`
- Authentication › Hooks: switch Custom Access Token and Before User Created off.

The hooks are settings, not migrations: a new project needs them switched on (`supabase/config.toml` does it locally).

Code: `apps/web/src/lib/doors.ts`, `doors-server.ts`, `(auth)/coming-soon.tsx`, `components/public/closed-button.tsx`.
Tests: `tests/db/sign-in-doors.test.ts`, `e2e/coming-soon.spec.ts`, `doors.test.ts`, and the waitlist in both.
