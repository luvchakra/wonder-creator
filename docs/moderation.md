# Reports and privacy requests: the administrators' side

The owner, 24 Dec 2026: reports about people and posts, and privacy requests, were saved but nobody was told and nothing listed
them. Both pages are for platform administrators only (`WONDERCREATOR_PLATFORM_ADMIN_EMAILS`); anyone else gets "not found",
page and API alike. Settings shows how many wait.

## Platform admin › Reports (`/admin/reports`)

Waiting and Dealt with, newest first, 30 a page. Each shows the reason, what the reporter added, who reported it, and **the
item itself** as it stands now, pictures included. Who wrote it comes from the item, never from the report; for a person or
a Huddle it is whoever the report is about. Huddles aren't kept, so there is nothing to show for one.

| Reported | What can be done |
|---|---|
| Conversation, conversation reply | **Remove** (only its writer still sees it); **Put it back** from Dealt with |
| Scrapbook post or reply | **Remove** deletes it for good: Scrapbook has no hidden state. Asked first |
| A person, a Huddle | **Mark dealt with**. There is no way to suspend an account yet |
| Any | **No action needed** |

Removing settles every open report about the same item. Every action is audited (`admin.report_*`: who, which report; never
the words). The reported person isn't told who reported.

`platform_moderators` is separate: it lets someone moderate from the conversation itself. Nobody needs to be in it for this.

## Platform admin › Privacy requests (`/admin/privacy-requests`)

Waiting, soonest due first, with late ones marked; and Answered. An administrator marks one in progress or answers it (done
or declined). An answer needs words, is what the person reads in Settings › Privacy & Security, and is final: it is the
evidence that the request was handled. Audited (`admin.privacy_request`). Marking one done changes nothing by itself: do what
was asked first (docs/compliance/privacy.md › Handling a privacy request).

## Emails

When a mailbox is connected (Platform admin › Platform connections › Email), else each page says they aren't emailed:

- To the administrators: each new report (at most 5 an hour from one person and 30 an hour in all; every report is on the
  page regardless), each new privacy request, and once a day while requests are due within a week or late.
- To the person: that their privacy request has an answer.

None of them carries what anyone wrote.

## Code and tests

`apps/web/src/lib/moderation/`, `lib/privacy-requests/service.ts`, `lib/admin-mail.ts` (shared with App errors),
`lib/admin-audit.ts`, `components/moderation/`, `/api/v1/admin/reports/[id]`, `/api/v1/admin/privacy-requests/[id]`. No
migration. Tests: `lib/moderation/mail.test.ts`, `e2e/admin-inboxes.spec.ts`.
