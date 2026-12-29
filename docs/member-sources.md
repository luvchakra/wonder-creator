# Where new members come from

CREATOR-84 (Kunal, 27 Dec 2026, for every WonderApps app): "if new users join the apps, keep track of the source from where
they are coming". The codes, tags, order and view follow one spec shared by all six apps. Never rename them; only add.

## What is saved

One row per account in `public.member_sources`, written once and never changed: `source` (a code), `medium` and `campaign`
(the link's own tags, or empty) and `landing` (the kind of page opened first, never its address). Not saved: IP address,
device, the full address they came from, search words, or anything about people who don't join. Members from before this, or
whose record is missing, count as `unknown`.

## How it gets there

1. `JoinSourceKeeper` (root layout) works the four values out on the first page of a visit (`lib/member-source.ts`) and keeps
   them in `sessionStorage`, in that tab only. It never does so for someone signed in, or on pages opened from an email.
2. **Email sign-up** sends them with the sign-up itself, as `join_source`. A trigger on `auth.users` saves them and takes
   them out of the account's details at once, because those end up in the sign-in cookie.
3. **Google sign-in** comes back in the same tab. After they have agreed to the Privacy notice, the keeper sends the values
   once to `POST /api/v1/account/source`. Never from the sign-in pages: until the two-step code is entered the server refuses it.
4. `app.save_member_source` is the only writer. It checks every value again, and saves only for an account made in the last 24
   hours that has no record. A failure never stops or slows a sign-up.

Links from wonderapps.biz carry no tags, so they are read from the site they were on: `wonderapps` with medium `ad`; one of the
other apps is `wonderapps` with no medium.

Someone who arrives at a Creative Room, Huddle or conversation signed out was invited, so they count as `share` whatever the
tags say. Links people copy or share from the app carry `utm_source=share&utm_medium=member` (`sharedLink`).

**A new public page** needs its name in `LANDINGS` (`lib/member-source.ts`) and in `app.save_member_source`, else it is `other`.

## Switching it off

Platform admin › Feature flags › **Where new members come from**, the Users switch. The database stops saving at once, and
browsers stop keeping it as pages refresh (up to an hour). Nothing already saved is deleted. The Privacy notice says this is
saved, so change its words too.

## What the portal reads

`wonderapps_dashboard.new_members_by_source`: `day` (India time, the day the account became usable), `source`, `medium`,
`campaign`, `landing`, `members`. The portal's role can read this view and nothing behind it, and the public API can't reach
the schema.

Unconfirmed and deleted accounts don't count, nor does anyone in the list below.

## Who is left out

Kunal, 28 December 2026: no number on the portal may include test accounts, or accounts used for development. One list,
`wonderapps_dashboard.left_out` (`id`, `kind`), says who that is, by both the sign-in's and the creator's id:

- reserved test domains (`example.com`, `.test` and the like);
- addresses matching a pattern in `wonderapps_dashboard.own_addresses`: `LIKE` patterns in lower case, readable by nobody but
  the database's owner. **Type them only into the live database, never into this repository**;
- ids in `wonderapps_dashboard.excluded_accounts` (`account_id` is a creator's or a sign-in's id; never an email address), for
  accounts the first two miss. Platform administrators are named in the server's settings, which the database can't see, so
  **add a new administrator's id to that table by hand**, unless a pattern already covers it.

The view above follows it. So do the app tables the portal counts, through the row policy `wonderapps_dashboard_read` on each:
WonderApps' shared script `leave-out-own-accounts.sql`, run on the live database as its owner, writes those policies. Run it
again whenever the portal's role script was run, or the portal is given another table.
`select * from wonderapps_dashboard.left_out_check` lists the tables still counted whole; it should be empty.

## The list of members

Kunal, 29 December 2026, for the portal's Users page: a list of users with what is known about each, in pages.
`wonderapps_dashboard.users_list` (migration 135) has one row per account: `id` (the sign-in's), `name`, `email`, `joined_at`,
`last_seen_at` (last visit to Home or last sign-in, whichever is later), `sign_in_method`, `source`, `plan`, `status` and
`details` (plain labels and simple values). The columns are shared by every WonderApps app: never rename them. It leaves out
deleted accounts and everyone in the list above. Accounts whose email isn't confirmed are in it, with that status.

Only the portal's role can read it, and it can read nothing behind it. Never add passwords, keys, codes, sign-in links, card
details, IP addresses, or anything a person wrote or keeps in the app.

Left out until the Privacy notice allows it:

- `source` is always empty: the notice says where someone came from is used *only* to see which posts and pages help.
- The counts of what someone made show only while they say yes to usage measures (Settings › Privacy): the notice says those
  are used only if they turn them on.
- The notice also doesn't say in so many words that the people running the app see each member's name, email address, last
  visit and profile details in the WonderApps portal. Say so there before sign-up opens to everyone.

`plan` is always empty: the app has no plans.

## Tests

`lib/member-source.test.ts` (the rules), `tests/db/member-sources.test.ts` (saving, access, the views),
`e2e/member-sources.spec.ts` (in a browser). Google's own screen can't run in tests; a first sign-in in the same tab stands in.
