# Landing page

Owner brief, 2 Oct 2026: "Redesign the Wonder Creator Landing Page". What signed-out visitors see at `/` (the proxy
rewrites to `/welcome`). Signed-in creators still get Home.

The owner, 27 Dec 2026: up to date, compact and recent; no extra information; not too technical or pitchy, "not an investor
page"; "tell how the features or the application is valuable for the end customer and user".

## Direction

Warm cream with paper grain, lavender and peach washes, Playfair Display for statements (italic for the one word that
carries the feeling) and Inter for everything else. Everyday words: say what someone can do and why it helps them. One
dominant action, **Start Creating** (`/sign-up`), plus a quiet "See how it works" link. No bottom navigation.

While sign-up is closed (`coming-soon.md`), its buttons are grey and say "Start Creating · Coming soon".

## Sections

1. **Hero** — "Everything begins with a little *wonder*." What the app does in two sentences; a note, a photograph and a
   voice memo drift toward one finished Creation.
2. **How it works** — Keep it, Make it, Share it.
3. **What will you make?** — the six formats with a line each, the Studio, and what CreativeMind helps with. Video is a
   shot-by-shot plan: no video service is connected, so never show or promise a finished film.
4. **Together** — Pulse, Creative Rooms, Huddles. No likes or rankings. Product scenes from `md`; painted cards on a phone.
5. **A beautiful home for your work** — the Creator Page (marked "Example page"), then **Also inside**: Teasers & videos,
   Books, CreativeRadio and DejaVu, each only while its **Users** switch is on (`feature-flags.md`). Books doesn't
   mention Kindle until sending is confirmed on a real one.
6. **Final call** — "What's on your *mind*?" with Start Creating.
7. **Footer** — app links; Trust: Privacy notice, Security, Terms, Data & subprocessors (the real pages); the small
   free-use line; copyright.

## Rules

* Only what works for users today, by its real name. CreativeMind suggestions are only suggestions. Sample names and lines in scenes are illustrative and never presented as testimonials or real work.
* No certifications, compliance claims, usage numbers or testimonials. Privacy and security live in the footer.
* Approved art only: the Vector Kit logo, washes, painted botanicals, paper texture and supplied photographs.
* Motion: a gentle drift on the hero pieces and one rise on the headline; nothing when reduced motion is set.
* Performance: hero art loads eagerly, everything below the fold lazily, with explicit image sizes.
* Accessibility: scenes are decorative (`aria-hidden`); headings and lines carry the meaning; axe finds no serious
  issues with motion on or off; no horizontal scroll at 390px.

## Where it lives

`apps/web/src/app/welcome/page.tsx` (page), `apps/web/src/components/landing/scenes.tsx` (product scenes), the
`drift` keyframe in `globals.css`. E2E: `e2e/landing.spec.ts`.

## About and Contact (owner, 3 Oct 2026)

* `/about` — what Wonder Creator is and four things it holds to, each describing how the product works today
  (privacy and no AI training on your material, CreativeMind only on what you bring and never deciding rights, money or
  deletion, no likes or ranking, ordinary days as material). No founding story, team, numbers or quotes.
* `/contact` — only channels that exist: a general inbox when `WONDERCREATOR_CONTACT_EMAIL` is set, privacy requests
  in Settings (plus `WONDERCREATOR_PRIVACY_CONTACT` and the Grievance Officer when set), security reports
  (`WONDERCREATOR_SECURITY_CONTACT` when set, and the Security page), and reporting, muting and blocking inside the
  product. Contacts may be `mailto:`, `https:` or a plain address (`contactLink`).
  * **Send us a message** (owner, 8 Oct 2026: "implement similar to [WonderWorks]"): a form on `/contact` — name, email,
    what it's about (question · help · feedback · working together · privacy · security), message — open to anyone.
    `POST /api/v1/contact` saves it first (`contact_messages`: service role only, kept 12 months, one row per
    `clientId` so a retry lands once), then emails the team after the response (`lib/contact-mail.ts`, SMTP through the
    operator's own mailbox, Reply-To the sender). It goes to `CONTACT_NOTIFY_EMAILS` or, if unset,
    `WONDERCREATOR_CONTACT_EMAIL`; without `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS` it says so in the server log and the row
    stays unmarked (`notified_at` empty) — the sender is never told it was emailed. Throttled per address (5 a minute,
    10 an hour) with a hidden bot-trap field (a bot is told it worked; nothing is kept).
* Both share the public header and footer (`components/public/site-chrome.tsx`) with the landing page; the legal pages'
  navigation links to Contact. E2E: `e2e/about-contact.spec.ts`.

## Help (owner, 8 Oct 2026)

* `/help` — searchable guides to what the product does today, with a "something isn't working" section. Same public header and
  footer; the footer's Wonder Creator column links to it, and signed in the account menu's **Get help** does too. Contract:
  `docs/help.md`. E2E: `e2e/help.spec.ts`.
