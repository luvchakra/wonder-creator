# Platform admin and Settings

Two places, two permissions (owner, 25 Dec 2026: "two different pages, different permissions", for every setting).

| | Settings (`/settings`) | Platform admin (`/admin`) |
|---|---|---|
| About | One creator: their profile, preferences, privacy, keys, sources, apps | Wonder Creator itself, for everyone |
| Who | Every signed-in creator, their own only (RLS) | `WONDERCREATOR_PLATFORM_ADMIN_EMAILS` only; anyone else gets "not found", page and API alike |
| Way in | Account menu › Settings | Account menu › Platform admin (shown to administrators only) |

**Where a setting goes:** if changing it affects anyone but the person changing it, it belongs in Platform admin.

- Settings: Account & Profile, Creative Identity, Creative Preferences, Collaboration, Brand work, AI & CreativeMind,
  Privacy & Security (with Security & activity), Books & Kindle, Creative Memory, Your AI keys (`/settings/ai`), Personal
  sources, Connected apps.
- Platform admin: Branding (name, logo, icon, words and colours, `branding.md`), Reports, Privacy requests, Feedback / complaints inbox, Waitlist (`coming-soon.md`), App errors, Sign-in and sign-up, Pilot invites (`coming-soon.md`), Feature flags, for admins and for users (`feature-flags.md`), Platform connections (the app's own Gemini,
  YouTube, Instagram, video and email details), Careers, Legal details (the Grievance Officer named on the privacy
  notice and Contact page), and what's connected (AI, email, Huddle voice and video, licence payments).

**Your AI keys** says which key CreativeMind uses for that creator. The app's own key, provider and model are never shown there:
it reads "The AI included with Wonder Creator", or "Not connected".

**Code.** Every page under `/admin` starts with `requireAdminSession()` (`apps/web/src/lib/session.ts`); every handler under
`/api/v1/admin` calls `requirePlatformAdmin(db)`. `apps/web/src/lib/admin-guard.test.ts` fails when one doesn't. The menu entry
is only a convenience. The old addresses (`/settings/connections`, `careers`, `reports`, `privacy-requests`, `feedback`,
`errors`) redirect in `next.config.ts`.
