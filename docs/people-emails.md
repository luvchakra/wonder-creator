# Emails about messages and invitations

CREATOR-23 (25 Dec 2026). Code: `apps/web/src/lib/people-mail.ts`; migration 116; tests `people-mail.test.ts`,
`tests/db/people-emails.test.ts`, `e2e/people-emails.spec.ts`.

## What is emailed

| Switch | Emailed when | Not emailed |
|---|---|---|
| Messages | Someone sends you a direct message and you haven't read it 30 seconds later. Once per conversation until you read it, or a week passes | Creative Room chat |
| Invitations and licence requests | You're invited to a crew, a part, a campaign, a Huddle or a Limited conversation; you're added to a Creation; someone asks for a licence, or answers yours. Once a day for the same thing | Requests to join your Huddle, questions about an invitation, shares, testimonials: these stay in the bell |

## Rules

- Never what anyone wrote, and no titles: only the person's name, what they did and a link. A private profile's name is left
  out, and so is a name that is long or looks like an address or link (`nameForMail`), since anyone can choose their name.
- Both switches are on until the creator turns them off: Settings › Privacy & Security › Your data & choices, or the link in
  the email. That link works signed out, for one person and one switch, and only turns it off. Opening the page changes
  nothing, because mail scanners open links. Mail apps can show their own Unsubscribe button (RFC 8058).
- `email_notice_claim` decides and records in one step: switches, blocks either way, a confirmed address, already told, and
  at most 20 a day per person. The app adds 30 an hour per sender and 100 an hour in all.
- Sent after the response, through the mailbox in Platform admin › Platform connections. No mailbox: nothing is sent, and Settings
  says so. A failed send is forgotten, so the next one can go, and shows in App errors.
- They share one look with every other email: `docs/emails.md`.
- A new kind of invitation calls `emailPeople` from its route, after the domain service has accepted it.
