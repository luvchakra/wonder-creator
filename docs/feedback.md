# Feedback / complaints about Wonder Creator

Owner, 23 Dec 2026: "create option for users to provide feedback on the features, functionalities, idea, issues, comments
of the application."

Owner, 29 Dec 2026: "make it feedback/complaints … add an option for complaints". The name is `FEEDBACK_NAME` in
`lib/feedback/options.ts`; paths, the table and the flag keep `feedback`. Every submission
also becomes a customer ticket (below).

## For creators: `/feedback`

Easy to find (owner, 25 Dec 2026: "make the feedback option prominent so users can give their feedback"). One way in for
each width, all in `components/feedback/feedback-entry.tsx`, all carrying the page they were on:

- **From 768px:** a labelled **Feedback / complaints** button in the top bar, on every signed-in page.
- **On a phone,** where the bar is full: a tinted **Feedback / complaints** row on Home, between its two cards, and the first item
  in the account menu, reachable from every page.

Not in the Palette and not on content pages (nothing appears twice).

**Switching it off.** Platform admin › Feature flags › Feedback / complaints (`feedback_enabled`), on by default. While it's off every way in is gone, `/feedback` is not
found and the API refuses. Nothing sent is lost: the inbox below stays.

- **What it's about** (one, never preselected): A feature · How something works · An idea · An issue · A complaint · A comment.
- **The words**, 5 to 4,000 characters. Characters nobody can see don't count.
- The page they came from, as a path only; its query and fragment are dropped because they can hold searches or tokens.
  The form says it will be noted. Anything that isn't a page of this app is ignored, never a reason to refuse the words.
- Below the form: the last 20 they sent and where each stands (**Received, Planned, Done, Closed**).

If sending fails, the words stay in the form. One id per piece of feedback (`client_id`) makes a double tap or a retry land
once; changing the words makes it a new piece.

**Free until 31 March 2027** (owner, 25 Dec 2026; "keep this free message subtle not in middle of pages", 26 Dec). One small
line at the foot of Home, sign-up and the public pages (`components/free-note.tsx`): free until then, any payment plans
published after that, feedback welcome. Never a card or in the middle of a page. The words and the date are in
`apps/web/src/lib/free-period.ts`; it goes by itself when the day is over. With feedback switched off it doesn't ask for any.
Help: "What Wonder Creator costs". "(paid)" in Teasers & videos (from what's trending) means the AI behind a step costs
money, never a charge by Wonder Creator, and the page says so.

## For administrators: Platform admin › Feedback / complaints inbox (`/admin/feedback`)

Platform administrators only (`WONDERCREATOR_PLATFORM_ADMIN_EMAILS`); anyone else gets "not found", page and API alike.
Newest first, 30 a page, filtered by status and by what it's about. Setting a status saves at once, the writer sees it on
their Feedback page, and it is audited (who, from, to; never the words).

When a mailbox is connected (Platform admin › Platform connections › Email) each new piece is also emailed to the Contact inbox,
with Reply-To set to the writer. Without one it waits in the inbox; nothing claims to have been emailed.

## Customer tickets in the WonderApps portal

Owner, 29 Dec 2026: "once that is submitted, whether it's feedback or complaint or whatever, create a ticket in the system."
Built, and **off on the live site** until the portal's side is live and the owner has agreed the privacy notice's wording.

- **Saved here first.** Then, behind the response, the server hands it over (`lib/feedback/tickets.ts`). The person never waits
  for it or sees it fail. What isn't taken is tried again by the daily job, always with the message's own id as `ref`, for
  which the portal makes one ticket however often it arrives.
- **What leaves the app:** the id, the kind, the words, when, and a link to `/admin/feedback?id=…`. Never a name, an address or
  an account. How something works, A feature and A comment go as `feedback`, An issue as `problem`.
- **The answer** is the ticket's number, shown beside the message in the inbox. A message the portal refuses (400, 413), or
  one that waited a week, stays in the inbox without one and the administrators hear of it. A run stops at the first sign
  that the portal is away or busy.
- **Deleting an account** asks the portal to forget the words too, by the next daily job, and again until it says yes. The
  database notes it by itself (`feedback_ticket_forgets`), also when a try got no answer.
- **To switch on:** set `WONDERCREATOR_CUSTOMER_TICKETS_FROM` on the live Vercel project to the moment to start from, and
  redeploy. Nothing sent before it goes. It uses the live site's `PORTAL_EMAIL_KEY`; a test site never sends. Until then the daily job
  only asks the portal whether it knows this app (`ping`) and logs the answer, `feedback.ticket_portal_checked`.
- Test: `tests/db/feedback-tickets.test.ts`.

## Rules

- `app_feedback` (migration `20261223000103`; complaints `20261229000137`): row-level security lets a creator insert and read their own rows. Status,
  dates and the emailed mark aren't theirs to set, and nobody updates or deletes from the browser. The status changes only
  through `app_feedback_set_status` (service role).
- The words are untrusted: shown as plain text, and the noted page is never a link.
- Up to 20 an hour for each creator.
- In the personal data export; deleted with the account.

## Code and tests

`apps/web/src/lib/feedback/` (`options.ts` for the browser, `service.ts` for the server), `components/feedback/`,
`/api/v1/feedback`, `/api/v1/admin/feedback/[id]`. Tests: `lib/feedback/feedback.test.ts`, `tests/db/app-feedback.test.ts`,
`e2e/feedback.spec.ts`.
