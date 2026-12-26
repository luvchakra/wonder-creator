# Feedback on Wonder Creator

Owner, 23 Dec 2026: "create option for users to provide feedback on the features, functionalities, idea, issues, comments
of the application."

## For creators: `/feedback`

Easy to find (owner, 25 Dec 2026: "make the feedback option prominent so users can give their feedback"). One way in for
each width, all in `components/feedback/feedback-entry.tsx`, all carrying the page they were on:

- **From 768px:** a labelled **Feedback** button in the top bar, on every signed-in page.
- **On a phone,** where the bar is full: a tinted **Give feedback** row on Home, between its two cards, and the first item
  in the account menu, reachable from every page.

Not in the Palette and not on content pages (nothing appears twice).

**Switching it off.** Platform admin › Feature flags › Give feedback (`feedback_enabled`), on by default. While it's off every way in is gone, `/feedback` is not
found and the API refuses. Nothing sent is lost: the inbox below stays.

- **What it's about** (one, never preselected): A feature · How something works · An idea · An issue · A comment.
- **The words**, 5 to 4,000 characters. Characters nobody can see don't count.
- The page they came from, as a path only; its query and fragment are dropped because they can hold searches or tokens.
  The form says it will be noted. Anything that isn't a page of this app is ignored, never a reason to refuse the words.
- Below the form: the last 20 they sent and where each stands (**Received, Planned, Done, Closed**).

If sending fails, the words stay in the form. One id per piece of feedback (`client_id`) makes a double tap or a retry land
once; changing the words makes it a new piece.

**Free until 31 March 2027** (Kunal, 25 Dec 2026; "keep this free message subtle not in middle of pages", 26 Dec). One small
line at the foot of Home, sign-up and the public pages (`components/free-note.tsx`): free until then, any payment plans
published after that, feedback welcome. Never a card or in the middle of a page. The words and the date are in
`apps/web/src/lib/free-period.ts`; it goes by itself when the day is over. With feedback switched off it doesn't ask for any.
Help: "What Wonder Creator costs". "(paid)" in Teasers & videos (from what's trending) means the AI behind a step costs
money, never a charge by Wonder Creator, and the page says so.

## For administrators: Platform admin › Feedback inbox (`/admin/feedback`)

Platform administrators only (`WONDERCREATOR_PLATFORM_ADMIN_EMAILS`); anyone else gets "not found", page and API alike.
Newest first, 30 a page, filtered by status and by what it's about. Setting a status saves at once, the writer sees it on
their Feedback page, and it is audited (who, from, to; never the words).

When a mailbox is connected (Platform admin › Platform connections › Email) each new piece is also emailed to the Contact inbox,
with Reply-To set to the writer. Without one it waits in the inbox; nothing claims to have been emailed.

## Rules

- `app_feedback` (migration `20261223000103`): row-level security lets a creator insert and read their own rows. Status,
  dates and the emailed mark aren't theirs to set, and nobody updates or deletes from the browser. The status changes only
  through `app_feedback_set_status` (service role).
- The words are untrusted: shown as plain text, and the noted page is never a link.
- Up to 20 an hour for each creator.
- In the personal data export; deleted with the account.

## Code and tests

`apps/web/src/lib/feedback/` (`options.ts` for the browser, `service.ts` for the server), `components/feedback/`,
`/api/v1/feedback`, `/api/v1/admin/feedback/[id]`. Tests: `lib/feedback/feedback.test.ts`, `tests/db/app-feedback.test.ts`,
`e2e/feedback.spec.ts`.
