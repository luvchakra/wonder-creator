# Feature flags

The owner, 25 Dec 2026: keep only the minimum useful features for creators and communities in the app. Whatever is half
finished, not designed well enough or not very useful is off by default, and can be switched on later.

**Platform admin › Feature flags** (`/admin/features`, platform administrators only) lists every switchable feature with
what it does and why it starts on or off. Each has two switches (owner, 26 Dec 2026): **Admins**, for platform administrators,
and **Users**, for everyone else, so a feature can be tried on the live site before anyone else sees it. They are
independent. A switch reaches the people it is for within about half a minute, and is audited (`admin.feature_switched`).

## What starts off

| Feature | Flag | Why |
|---|---|---|
| Books | `books_enabled` | Sending to Kindle not confirmed; not part of creating |
| CreativeRadio | `soundtrack_enabled` | Nice to have. An Audio Creation's own background music is separate and stays |
| DejaVu | `dejavu_enabled` | Takes explaining. Takes the AI connections built on it along |
| Personal sources | `personal_sources_enabled` | Gmail and Calendar not connected |
| Photo album | `photo_album_enabled` | Overlaps with the Scrapbook and Creations |
| Testimonials | `testimonials_enabled` | Little use until many people are here |
| Publishing elsewhere | `destinations_enabled` | Webhooks and scheduling only; no other network connected |
| Licences and fees | `licensing_enabled` | Payments off. The Rights record stays |
| Brand work and business | `brand_work_enabled` | For creators who already work with brands |

**Teasers & videos** (`video_books_enabled`) can be switched too, and starts on. It includes starting from what's trending,
which had a flag of its own until the two became one feature (25 Dec 2026). **Feedback / complaints** (`feedback_enabled`) starts on too (`feedback.md`),
and so does **Where new members come from** (`member_sources_enabled`), where only the Users switch counts (`member-sources.md`).

Sign-in and sign-up have a page of their own, Platform admin › Sign-in and sign-up (`coming-soon.md`): administrators always get in.

Everything else is on: Home, capture, Materials, the six formats, CreativeMind, versions, sharing, publishing to a page,
Creator Page, Profile, Scrapbook, Creative Rooms, Pulse, Huddles, People, Messages, notifications, Creative
Memory, approvals, Settings, Help and Feedback / complaints.

## Rules

- **Off means gone, not lost.** No links, pages, Help topics, notifications or API for that audience. Rows are never
  deleted; switching it on brings everything back.
- **The server refuses.** Pages call `notFound()`; `withApi` answers 404 (`{ feature }` on the route, or the address list in
  `flags.ts` › `apiFeature`). Hiding a link is never the only thing in the way.
- **Still working while off:** payment providers' reports about money already paid; a post approved earlier goes out, and
  can be cancelled on its Creation's Publish page.
- **What isn't made for one person follows the Users switch:** public pages, the welcome page and the daily background
  work (so while Personal sources is on for administrators only, theirs sync when they ask, not daily). Someone is only
  emailed about a feature that is on for them.
- **Who wins:** the saved switch (`public.feature_flags`, server only: `enabled` for users, `enabled_for_admins` for
  administrators; no row means "as built"), then
  `WONDERCREATOR_FLAG_<NAME>`, then the default. If the table can't be read, the last known answer stands.
- `WONDERCREATOR_OPTIONAL_FEATURES=on` starts them all on, for development and the end-to-end tests. Never in production.

## Adding one

1. `apps/web/src/lib/flags.ts`: add it to `FLAG_STAGE`, to `OPTIONAL_FLAGS` if it starts off, and its pages and API to
   `PAGES` and `APIS`.
2. `apps/web/src/lib/feature-switches.ts`: its name and words, which is what makes it switchable.
3. Read it with `await flagOn(…)` on the server (`lib/features.ts`), which answers for the person signed in, or with
   `(await flagsFor("users"))` where nobody in particular is looking (it must not read the session on a page built ahead); `useFeature(…)` in a client component, `linkOn(flags,
   href)` for a list of links.
4. Help: `feature: "…"` on a topic or term, `[[flag:words]]` inside a line (`lib/help/content.ts`).

Tests: `flags.test.ts`, `help/content.test.ts`, `e2e/feature-flags.spec.ts`, and the database sweep.
