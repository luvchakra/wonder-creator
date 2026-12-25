# Branding

Platform admin › Branding (`/admin/branding`) sets how the app presents itself, for everyone: name, short name, tagline,
description, four colours, logo and icon (Kunal, 25 Dec 2026: "the entire application can be managed from one place as far as
branding is concerned"). An empty field means the original. With nothing set, the app looks exactly as it was designed.

## Where it lives

- One row in `platform_branding` and the private `brand` storage bucket, both reached by the server only.
- `apps/web/src/lib/branding-rules.ts`: the defaults, limits and colour maths, safe for the browser. Every other shade comes
  from the four colours, and is darkened where words would be hard to read.
- `apps/web/src/lib/branding.ts`: the server's read, cached under the tag `branding`. Saving clears it, so pages built ahead
  of time change at once too. If the read fails, the last known or original brand shows.
  A change made straight in the database can take up to an hour to show, so use the page.
- `apps/web/src/lib/branding-admin.ts`: saving, administrators only, with an audit entry. Uploads go through `inspectUpload`
  and are redrawn as PNG.
- `/brand-files/*` serves the uploaded pictures, the browser-tab icon and the home-screen icons.

## Writing the name in new code

Never write the app's name straight onto a page; `branding-rules.test.ts` fails when one does.

| Where | Use |
|---|---|
| Words in a component | `<AppName />` |
| Labels, placeholders, titles in a client component | `const rename = useBrandText()`, then `rename("…")` |
| Server code: metadata, notifications, errors, files | `await brandText("…")` |
| The logo and tagline | `<Logo />`, `<Tagline />` |
| Emails | `sendAppMail` does it; a new sender passes `await mailBrand()` |
| Colours | brand tokens, never a hex value |

## Choices

- Renamed without a logo of its own, the app shows its icon with the new name in words beside it, because the supplied logo
  has the old name drawn into it.
- Changing the name doesn't ask creators to agree to the terms again.
- Fonts can't be changed here.
- The names the app gives itself when it fetches other sites (`WonderCreatorBot`) stay, so site owners' rules keep working.

## What can't follow

- **The three sign-in emails** (confirm address, reset password, change email). Supabase sends them from its own copy. After
  a rename, change the words in `mail-layout.test.ts`, regenerate the templates and send them to the project's
  Authentication settings (`docs/emails.md`, `docs/sign-in-emails.md`).
- The web address and the address emails come from.
- The name on Google's sign-in screen and on payment providers' pages, set in those accounts.
- Apps already on someone's home screen (the phone decides when to refresh them), and emails already sent.
- Painted illustrations, fixed tints over pictures, and the book reader's own themes.
- Who operates the app ("WonderApps"): a legal detail, set on its own.
