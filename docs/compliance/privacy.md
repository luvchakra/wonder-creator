# Privacy compliance — GDPR and India's DPDP Act 2023

Status: built to support GDPR (EU/UK) and the Digital Personal Data Protection Act, 2023 (India) and its Rules.
**Not legal advice.** The public texts (`/legal/privacy`, `/legal/terms`) are plain-language drafts that must be
reviewed by counsel before launch, and the controller details below must be completed by the owner.

## Owner actions before launch
- Set `WONDERCREATOR_LEGAL_NAME` and `WONDERCREATOR_LEGAL_ADDRESS` (Vercel, then redeploy). Until then `/legal/privacy` and
  `/legal/terms` say "WonderApps, based in India". If needed, add an EU/UK representative.
- Nobody is appointed yet (24 Dec 2026), so the pages name no one. Appoint a Grievance Officer (DPDP §8(10)) and, if required, a DPO; enter the name in Platform admin › Legal details (shown at once;
  it isn't a change of terms, so leave `NOTICE_VERSION`), and set `WONDERCREATOR_PRIVACY_CONTACT`.
- Sign DPAs with every subprocessor (`apps/web/src/app/legal/subprocessors/data.ts`), with SCCs where data leaves the EU/UK.
- Decide whether Wonder Creator could be notified as a Significant Data Fiduciary (DPDP §10): if so, DPIA + audit.
- Counsel review of the notice, terms, retention periods and the 18+ age policy. Choices in the terms (24 Dec 2026) that
  counsel should confirm: the law and courts of India; liability capped at the greater of 12 months' payments and ₹10,000;
  the indemnity; and the time limits for complaints under India's IT Rules as amended in 2026 (the terms say only "within
  the time the law sets").
- The terms promise that someone whose post is removed is told why: the app doesn't do it, so the administrator writes to them.
- Confirm that the plan bought from each AI provider bars training on what is sent: the notice and terms promise it.
- Before Gmail or Calendar opens to the public: Google's verification, which reads the notice's Google section.

## How the product implements it

| Requirement | GDPR | DPDP | Implementation |
|---|---|---|---|
| Notice before collection | Arts. 12–14 | §5 | `/legal/privacy`, versioned (`NOTICE_VERSION`); linked at sign-up and on `/consent` |
| Consent: free, specific, informed, unambiguous; provable | Art. 7 | §6 | `consent_records` (append-only, per purpose, notice version, method); required consents gate every signed-in page (`requireSession` → `/consent`); re-asked when the notice version changes |
| Withdrawal as easy as giving | Art. 7(3) | §6(4) | Settings › Privacy switches write a `granted: false` row; telemetry checks the latest choice on every event |
| Optional purposes off by default | Art. 25 | §6 | Usage measures and product emails are opt-in |
| Children | Art. 8 | §9 | Service is 18+: declaration at sign-up (`age_confirmation`); no tracking or targeted advertising of anyone |
| Access / portability | Arts. 15, 20 | §11 | `GET /api/v1/account/export` — a .zip with the creator's files and every table holding the creator's rows, however many (docs/data-export.md) (`EXPORT_TABLES`), with a DB test that fails when a new `creator_id` table is neither exported nor excluded with a reason |
| Correction | Art. 16 | §12 | Direct editing; `privacy_requests` kind `correction` for anything else |
| Erasure | Art. 17 | §12 | Per-item delete everywhere; account deletion with step-up cascades all creator data and storage objects; spaces shared with others are handed over or deleted, as the owner chooses |
| Objection / restriction | Arts. 18, 21 | — | `privacy_requests` kind `objection` |
| Nomination | — | §14 | `privacy_requests` kind `nomination` |
| Grievance redressal | Art. 77 (complaint to SA) | §§8(10), 13 | `privacy_requests` kind `grievance`; Grievance Officer in the notice; Data Protection Board / supervisory authority named |
| Deadlines | Art. 12(3): 1 month | Rules | `privacy_requests.due_at` = filed + 30 days; open requests indexed by due date |
| Evidence of handling | Art. 5(2) | §8(1) | Server-written audit (`privacy_request.received`, `privacy_request.<status>`); clients can't write the `privacy_request.*` or `consent.*` audit namespaces |
| Storage limitation | Art. 5(1)(e) | §8(7) | `app.run_retention()` daily from the job worker; each run audited as `retention.run` |
| Security of processing | Art. 32 | §8(5) | `docs/security.md`, `/legal/security` |
| Processors | Art. 28 | §8(2) | Subprocessor list; Included AI: what the creator brings in and makes, with the text of Materials and Creations sent automatically for search, never for training (Gemini: only while billing is on). Own key: the creator's agreement with the provider applies; a free Gemini key allows training, and Settings and Help say so |
| Transfers | Arts. 44–49 | §16 | Adequacy/SCCs; no transfer to countries restricted by notification |
| Cookies / ePrivacy | ePrivacy Art. 5(3) | — | Only strictly necessary auth cookies; no banner needed. Where a visit came from is held in the tab (`sessionStorage`) until sign-up: counsel to confirm that needs no consent in the EU/UK |
| No solely automated decisions with legal effect | Art. 22 | — | AI never decides rights, commerce or account status (governance ceilings) |

## Record of processing activities (Art. 30)

| Activity | Data subjects | Categories | Purpose | Basis | Recipients | Retention |
|---|---|---|---|---|---|---|
| Accounts & sign-in | Creators | Email, password hash, name, handle, MFA factors | Provide the service | Contract | Supabase | Life of account |
| Creative workspace | Creators, people in their material | Materials, Creations, notes, voice, images, documents | Provide the service | Contract / consent | Supabase, Vercel | Until deleted |
| CreativeMind | Creators | Chosen material, prompts, outputs | AI assistance on request | Contract / consent | Gemini or Anthropic (when configured) | Provider: per DPA (no training) on the platform's keys, the creator's own agreement on their key; ours: runs kept with the account, proposals 90 days |
| Huddles | Creators | Live audio/video, chat, presence | Live collaboration | Contract | LiveKit (when configured) | Ephemeral; preserved items until deleted |
| Community & messaging | Creators | Posts, replies, DMs, follows | Social features | Contract | Supabase | Until deleted (soft-deleted replies purged after 30 days) |
| Payments & licensing | Creators, licensees | Amounts, status, provider ids, payer email | Licences, payouts, refunds, accounting | Contract, legal obligation | Stripe, Razorpay | Statutory (8 years India / up to 10 EU) |
| Security & audit | Creators | IP, device, sign-ins, actions | Security, fraud prevention, accountability | Legitimate interests / §7(i) | — | Immutable; de-linked on account deletion |
| Product analytics | Creators who opted in | Named outcome events, counts, timings | Product improvement | Consent | Vercel logs | Log retention of the host |
| Privacy requests | Creators | Request kind, details, outcome | Rights handling | Legal obligation | — | 3 years after closure |
| Contact messages | Anyone who writes from /contact | Name, email, topic, message, page, browser | Answering them | Legitimate interests / §7(i) | Supabase, the operator's mailbox (GoDaddy, when connected) | 12 months |
| Where new members come from (`member_sources`, docs/member-sources.md) | Creators who join from 27 Dec 2026 | Kind of place, the link's tags, kind of first page; no address, IP or device | Seeing which posts and pages help people find the app; the WonderApps portal reads totals only | Legitimate interests / §6 | Supabase | Until the account is deleted |
| Members list in the WonderApps portal (`wonderapps_dashboard.users_list`) | Creators | Name, email, handle, profile basics, dates joined and last seen, sign-in method, consents; counts of what they made only with consent to usage measures | Knowing who uses the app and looking after accounts | Legitimate interests; blank until they agree to the notice of 29 Dec 2026 | The people running the app, through the portal | Read from the account, no copy kept in this app |
| Feedback on the app (`app_feedback`) | Creators | What it's about, message, the page they came from (path only), its status | Improving the product, answering them | Legitimate interests / §7(i) | Supabase, the operator's mailbox (when connected); the words without a name, as a ticket in the WonderApps portal (India), where an AI tool may read them, once switched on | Until the account is deleted; the ticket's words 12 months at most |
| Emails about messages, invitations and licence requests (`email_preferences`, `email_notices`) | Creators | Email address, the other person's name, which item it was about; never what was written | Telling people something is waiting for them; each kind can be turned off in Settings or from the email | Legitimate interests / §7(a) | Supabase, the operator's mailbox (when connected) | Switches: life of account. Notices: 30 days |

## Retention schedule (`app.run_retention`)

| Data | Purged when |
|---|---|
| AI proposals (decided, expired, failed) | 90 days after creation |
| AI proposals pending past expiry | 30 days after expiry |
| Share links | 30 days after expiry |
| Deleted conversation replies, Moment references | 30 days after deletion |
| Moment connections | 30 days after expiry |
| Background jobs (succeeded/dead) | 30 days |
| Capture receipts (idempotency) | 90 days |
| Rate-limit counters | 1 day |
| Privacy requests | 3 years after closure |
| Pilot users (`pilot_users`) | With the account; 30 days for an address that never signed in |
| Contact messages (`contact_messages`) | 12 months after creation |
| Waitlist addresses (`waitlist`) | 12 months after joining. Taken off sooner in Platform admin › Waitlist |
| Which item an email was about (`email_notices`; `purgeEmailNotices` in the daily job) | 30 days after it was sent |
| App errors (`app_errors`: the kind of failure, where, how often; no creator, no content) | 90 days after last seen |
| Payment/ledger records | Statutory period (handled by the financial controls, not this job) |
| Backups (hosted) | None kept: the current Supabase plan has no automatic backups. If enabled, keep ≤30 days |

## A message sent from Contact (operator)
Messages from `/contact` are in `contact_messages` (service role only; not tied to an account, since the sender types their
own address). To answer a request about one, find it by email (`select * from contact_messages where email = …`),
export or delete the row, and set `handled_at` when answered. The daily retention run removes them after 12 months.

## Handling a privacy request (operator runbook)
1. Requests appear in Platform admin › Privacy requests (platform administrators; docs/moderation.md), soonest due first. Each is
   emailed to them when it comes in, with a daily reminder from a week before it is due.
2. Verify the requester is the account holder (they filed it signed in; for nominations, verify the nominee's identity
   and authority out of band).
3. Mark it in progress; act; then answer it there (done or declined) with a plain answer, which is final. Status changes are audited automatically and `closed_at` is stamped.
4. Rejections must give the reason and how to complain (Data Protection Board / supervisory authority).

## Personal data breach procedure
1. **Detect & contain** — revoke keys, rotate secrets, block the vector; preserve logs (audit logs are immutable).
2. **Assess** within 24 hours — what data, whose, how many, likely consequences; record everything in an incident log.
3. **Notify**:
   - GDPR: the lead supervisory authority **within 72 hours** of becoming aware unless unlikely to result in a risk
     (Art. 33); affected people without undue delay when high risk (Art. 34).
   - DPDP: the **Data Protection Board** and **each affected Data Principal** for every breach, in the form and time the
     Rules prescribe (intimation without delay, detailed report within 72 hours) (§8(6)).
   - CERT-In: cyber incidents within **6 hours** of noticing (CERT-In Directions, 2022).
4. **Remediate & review** — root cause, fixes, tests; update `docs/security.md` and this file.

## Changing the notice
Members see a bar at the bottom, one line with a link, a yes and a no (which signs them out), when only the Privacy notice changed, and agree to that alone; when the Terms changed too
(`TERMS_VERSION`), they see the whole step again. What changed is said on the page, not on the step (owner, 29 Dec 2026).

Bump `NOTICE_VERSION` in `packages/creator-identity/src/privacy-options.ts` (with `TERMS_VERSION` for the Terms) when the Terms or Privacy notice change
materially. Every creator is then shown `/consent` ("We've updated our terms") before continuing; their prior optional
choices are kept.
