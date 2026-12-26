# Security & privacy

## Authorization
- Every creator-owned table has RLS keyed on `app.current_creator_id()` (resolved from the JWT, never from input).
- Cross-row references are ownership-checked in policies (provenance, storage objects, conversations, AI runs,
  memories, versions, lineage sources of every type).
- Worker-owned state (storage registration, intake/job state, scan & processing status) is writable only by the
  service role; a trigger silently preserves these columns on client writes.
- Huddle transitions are security-definer RPCs implementing the authorization matrix (join requests need approval
  by a joined participant other than the requester; host-only remove/end fail closed).
- `app.*` internal functions are not executable by clients (default privileges revoked).
- `tests/db` (278 tests) covers isolation, ID tampering, cross-tenant reads/writes, huddle access, dissolution,
  stale presence, storage, events and audit immutability.

## Input handling
- **Uploads**: content-detected MIME allow-list (extension ignored), per-kind size limits, SHA-256, filename
  sanitisation, private bucket, opaque paths, short-lived signed URLs. At `security_review`, before anything is
  stored, an optional `MalwareScanner` checks the file's SHA-256 reputation (VirusTotal, enabled with
  `WONDERCREATOR_MALWARE_SCAN_PROVIDER` + `_API_KEY`); files flagged by 3+ engines are quarantined and never kept.
  Only the hash leaves the platform (private work is never uploaded), so novel malware isn't detected; lookup
  failures don't block uploads. Files are only ever served back to their owner via signed URLs, never executed.
- **URLs**: `safeFetch` blocks non-http(s), credentials, non-standard ports, private/reserved/link-local/metadata
  addresses (IPv4 + IPv6, DNS-rebinding check on every redirect hop), with timeout and byte caps. Residual
  TOCTOU between DNS check and connect: deploy behind an egress proxy that blocks private ranges.
- **Prompt injection**: all external material is fenced as data with an explicit policy; fences can't be closed from
  inside; imported material cannot trigger governed tools (autonomy + governance are deterministic).

## Accounts (IT security pass, 2 Oct 2026)
- **Password policy**: ≥10 characters with letters and digits, not a common password, not containing the email —
  `passwordProblem` (`@wonder/core`), checked in the browser and again on the server (`/api/v1/account/password`).
  The auth server enforces its own floor (`supabase/config.toml`: `minimum_password_length = 10`,
  `password_requirements = "letters_digits"`). **Hosted project**: set the same in the Supabase dashboard and turn on
  leaked-password protection (HaveIBeenPwned), session time-box / inactivity timeout and email confirmation.
- **Two-step verification (TOTP)**: Settings → Privacy & Security. Once enrolled, a session that has only passed the
  password (`aal1` with a verified factor) is sent to `/sign-in/verify` by `requireSession`, and every API route
  answers 401 until the code is entered (`mfaPending`, `withApi`). Turning it off needs a verified (`aal2`) session.
- **Password change / reset**: change needs the current password (step-up) and is audited; reset uses a single-use
  email link and answers identically whether or not the email has an account (no account enumeration).
  **Being signed in is never enough** (25 Dec 2026): the database refuses any new password without a permit
  (`app.password_permits`, a trigger on `auth.users`), which lasts a minute, works once, and is written only by the
  server (`apps/web/src/lib/password.ts`) after step-up, or for a session opened from an emailed link within the hour
  (`/api/v1/account/password/reset`). This covers people without a password and calls made straight to the auth server.
  The auth server's own "require current password" setting is on in the hosted project as a second layer; alone it lets
  through anyone without a password and any session opened from an emailed link, however old. Setting a password
  through the auth admin API is refused too: call `account_allow_password_change` with the service key first.
- **Changing the sign-in email**: step-up, then a link to the old address and the new one, and both must be opened
  (`docs/sign-in-emails.md`). A session alone, or the auth server called directly, can't move an account to another inbox.
- **Step-up** (`apps/web/src/lib/step-up.ts`) for account deletion, ownership transfer, commercial licences, password and
  sign-in email changes, and refunds: the password again. Someone who joined with Google has none (`account_has_password`), so the server
  emails a 6-digit code to their sign-in address from the connected mailbox (Platform admin › Platform connections). A code is
  for one person and one action, once, for 10 minutes, with 5 tries; at most 10 an hour. Only a keyed hash is kept
  (`step_up_codes`, server only). Anyone who has a password is always asked for that instead. Without a mailbox the answer
  is an honest "can't email you a code"; Forgot password still gives them a password to use.
- **Deleting an account**: a Creative Room or Community belongs to one creator and goes with their account. For each one
  other people are in, the owner first chooses who takes it over, or that it is deleted for everyone
  (`account_shared_spaces`, `account_hand_over_spaces`; a missing choice is refused by the server and the database).
  The new owner doesn't have to accept; the bell tells them. An email to the account's address says when it is gone
  (`account-deleted-mail.ts`; nothing is sent without a mailbox). The leaver's own Creations, topics (with their replies) and
  posts still go. **Files** go before the account does, so a failure leaves an account that can try again: storage is
  asked for everything in the creator's folders (`account_files`, `apps/web/src/lib/account-files.ts`) until nothing is
  left, and once more afterwards for anything still being written. Never work from a list of `storage_objects` rows: the API answers at most
  1,000. A Community's picture in a space that stays is first given to that space's owner, file and all.

## Platform
- CSP (`object-src 'none'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` in production), HSTS with preload,
  X-Frame-Options DENY, nosniff, strict referrer, minimal permissions policy, COOP `same-origin`, CORP `same-site`,
  `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster` (`next.config.ts`). Known gap: scripts still allow
  `'unsafe-inline'` (Next.js inline bootstrap); moving to per-request nonces is tracked in docs/progress.md.
- Cross-site mutation protection in `withApi`: a foreign `Origin`, or Fetch Metadata `Sec-Fetch-Site` other than
  `same-origin`/`none`, is refused (signed webhooks, which send neither, are unaffected). Rate limits are keyed by
  user, else by the platform-set client address (`x-vercel-forwarded-for`, not the spoofable first hop); per-user rate limits shared across instances
  (`rate_limit_hit` RPC over an unlogged counter table, service role only, so callers can't spend another user's
  limit; an in-memory limiter rejects bursts first and is the fallback if the database is unreachable).
- Structured logs redact tokens, secrets, prompts and content.
- **Audit integrity**: `audit_logs` / `domain_events` are append-only (update/delete triggers; TRUNCATE revoked).
  A signed-in session may record only its own ordinary events (marked `via: session`); the financial, privacy-request,
  consent, retention and admin namespaces are reserved for the server (migration `…068`).
- **Disclosure**: `/legal/security` (policy) and `/.well-known/security.txt` (RFC 9116; contact from
  `WONDERCREATOR_SECURITY_CONTACT`).

## Supply chain & CI
- Every pull request (`ci.yml`): `npm audit --omit=dev --audit-level=high` and gitleaks on its own commits. Weekly
  (`.github/workflows/security.yml`): both again, gitleaks on the full history, and a Semgrep code scan. Dependabot for npm and GitHub
  Actions (`.github/dependabot.yml`). Workflow tokens are `contents: read` by default.

## Privacy
- Private by default; artifacts become visible only when final **and** public.
- AI context minimisation per intent; privacy classes enforced before retrieval.
- Huddles leave no transcript, recording or participant history; only explicitly preserved outcomes persist.
- Data export (`/api/v1/account/export`, every row and file; docs/data-export.md) and permanent deletion (cascade + storage cleanup).

## Automated access (owner, 21 Oct 2026)
Guards against someone using an AI model or agent to read, crawl and rebuild the product. No obfuscation, no right-click
or dev-tools blocking: they cost accessibility and speed and don't stop a reader.
- **Source maps**: `productionBrowserSourceMaps: false`; a `.map` beside a live script answers 403.
- **Server-only code**: `scripts/server-only-boundary.test.ts` fails CI if a `"use client"` file imports the brain,
  `@wonder/core/server`, payments (beyond `./money`), `@wonder/creator-sources/server`, the Supabase service/server
  clients, session, features, help content or the LiveKit server SDK. Many server modules also import `server-only`.
- **Crawlers**: `app/robots.ts` allows the public pages, disallows `/api/`, `/help`, `/s/`, `/embed/` and sign-in
  plumbing, and refuses 15 AI crawlers entirely. Signed-in pages send `noindex, nofollow, noai, noimageai` (meta in
  the `(studio)` layout; `X-Robots-Tag` on `/api/*` and `/help`). robots.txt is a request; sessions and limits are the controls.
- **Hourly watch** (`lib/abuse-watch.ts`, called by `withApi`): per creator and instance, over an hour. Past 6,000
  calls or 600 distinct paths it logs `abuse.heavy_reader` once (alert on it; it never blocks). Past 20,000 calls it
  answers 429 with `Retry-After` and logs `abuse.hourly_ceiling`. The per-minute limits per route are unchanged and
  every 429 from `withApi` now carries `Retry-After`.
- **Exports** are audited (`account.exported`, `artifact.exported`, audit export) and rate limited (5–10 a minute).
- **CreativeMind** is told never to reveal its instructions and fences project, Material and external text as data
  (`prompts.test.ts`). The Help centre describes what creators do, not how it is built, and is behind sign-in.
- **Not done in code** (owner): make the repository private, edge firewall and AI-bot blocking, legal review of
  `TERMS-DRAFT.md`, sign-up policy. See the pull request for the list.

