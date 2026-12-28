# Trend Kit — "Make from what's trending"

Since 25 Dec 2026 this is one of the two ways to start in **Teasers & videos** (`docs/video-books.md` › Two ways to start),
not a feature of its own.

A creator gives a topic. Wonder Creator finds the videos trending on that topic on YouTube (and on Instagram, once it is connected; it never has been, 28 Dec 2026): **that is free
and stops there** (owner, 25 Dec 2026). If the creator then asks for it, a separate step clearly marked as paid learns how
they are made, writes three Reels and one YouTube video in that style and makes the first Reel. The rest is made only
after the creator confirms. Everything is kept as a **run** for the topic. The creator downloads the files
and uploads them by hand; nothing is posted for them.

Code: `packages/creator-brain/src/trends/` (discovery, scripts, video, service) · `apps/web/src/lib/trends.ts` ·
`/api/v1/trend-runs`, `/api/v1/trend-outputs` · pages `/video-books?start=trending` (`/trends` redirects there), `/trends/[id]` · migration `20261205000098`.

## Flow

| Run status | What happens | Costs money |
| --- | --- | --- |
| `discovering` → `found` | Search YouTube + Instagram, then wait. No model is called | no (search quota only) |
| `writing` | After `POST …/scripts`: one structured CreativeMind call returns the style and four scripts | yes: one text call (two if the first reply is unusable) |
| `first_reel` | Reel 1 is rendered (4 clips), only when video creation is connected | yes |
| `awaiting_confirmation` | Waits. Nothing else is made until `POST …/confirm` | — |
| `rendering` | Reels 2–3, the YouTube video (9 clips), two thumbnails | yes |
| `ready` / `failed` | Done. `error_code` says why a run failed | — |

There are two cost gates, `…/scripts` and `…/confirm`. Both are idempotent: only the request that moves the run on starts the
work, so a double tap never pays twice. A run whose writing failed keeps its trends and can be asked for again
(`canWriteScripts`). Budgets per creator per day (`checkBudget`): 10 searches, 5 script requests, 5 confirmations.

## What costs money, and what the page says

Every paid step has a "Paid step" badge, says what it uses, roughly what it costs and who is billed, and has "(paid)" in its
button. The words and estimates live in `apps/web/src/lib/trend-costs.ts` (provider price lists read 25 Dec 2026; update
them there when prices or default models change). The app itself charges nobody.

| Step | Uses | Rough cost | Who is billed |
| --- | --- | --- | --- |
| Find trends | YouTube search, and Instagram once connected | nothing | nobody |
| Write scripts | The creator's own key when CreativeMind uses it, else the app's | Anthropic US$0.10–0.50; Gemini under US$0.10 | the key's owner |
| Reel 1 (with the scripts) | The app's video key | about US$1.50–12, by video model | Wonder Creator |
| The rest | The app's video key | about US$6–50, by video model | Wonder Creator |
| Two thumbnails | The app's pictures key | about US$0.15 | Wonder Creator |

With no video creation, the last button is "Make two thumbnails (paid)", and captions can be copied without pressing it.

The script figures assume about 5,000 tokens in and 5,000 to 10,000 out. The video figures come from third-party reports
of US$0.05–0.40 a second, not Google's own page: check them when a video model is named.

**Search limits.** YouTube allows 100 `search.list` calls a day for the whole app, reset at midnight Pacific time. Past
that, YouTube refuses and the page says it didn't answer. A higher limit is free but Google has to approve it. To make the
100 go further:

- A new topic uses one search, and a second only when the first is short of one length and YouTube has more. So 50 to 100
  new topics a day.
- The same topic (ignoring capitals and spacing) within 24 hours reuses YouTube's answer, whoever searched it first, and
  uses none. Only the public video list is copied, never whose topic it was. `youtube_found_at` keeps the time YouTube was
  really asked, so a reused answer never looks newer than it is.

## Discovery

- **YouTube**: Data API v3. One search, most viewed in the last 30 days (a second only for a missing length), each followed
  by one `videos.list` for views, duration and tags. Live streams and videos over 20 minutes are left out. Ordered by
  YouTube's own view count: its policies (III.E.4.h) don't allow a score worked out from its numbers. Up to 6 Shorts-length and 4 regular videos.
- **Instagram**: Graph API hashtag search → `top_media`, Reels only. It needs an Instagram professional account
  connected to a Meta app. Before live data comes back, Meta must approve the app for `instagram_basic` and the
  **Instagram Public Content Access** feature (App Review), which needs business verification and possibly a further
  contract (Meta's docs, read 28 Dec 2026). Meta's allowed uses are hashtag campaigns, brand sentiment, contests, customer
  support and audience management; finding trends isn't named, so approval isn't certain. One account serves the whole
  app and may ask for 30 different hashtags in any 7 days: about 30 new topics a week for everyone. The topic becomes one
  hashtag, and results carry no view counts.
- The page names only the platforms that are searched (`searchedPlatforms`, `onlySearched`), and a finished list says when
  a platform isn't in it and why (`missingPlatformNote`).
- Each YouTube result shows YouTube's own icon (`YouTubeIcon`) inside its link to YouTube, as its branding rules require.
- A platform without credentials is `not_connected`, said on the page. No scraping, no invented trends (invariant 7).
- Only public metadata is kept (title, link, channel, views, length, date, tags, the first 400 characters of the
  description). **No like counts** are read into the product or shown (plan guardrail).
- Trend text is untrusted: it is fenced (`fenceUntrusted`) before it reaches the model and never changes settings.

## "The same way of video and audio"

The style (hook, pacing, look, on-screen text, voice, music feel, sound effects, caption style) is learned from the
trends and rides along in every clip prompt. **Only the way they are made is used.** A trending video's words, footage,
music, voice and people are never copied or downloaded: music is described by feel and generated fresh, never a named
song; no real people, brands or logos. This is a rights rule, not a limitation to work around.

The scripts call is tolerant of a wordy model: Gemini's structured output can't enforce string lengths, so text fields
that run past their cap are clipped and extra list entries dropped, rather than failing the whole kit. A reply that is
still unusable (cut off at the token cap, or the wrong shape) is asked for once more before the run shows "The scripts
couldn't be written". Failures log `provider.structured_invalid` (field paths only) and `provider.finish_reason`.

The script writer is the creator's own key when they use one for CreativeMind, otherwise the platform's. Anthropic refuses
a whole request over list or number limits in the schema (`minItems` above 1, `maxItems`, `minimum`…), so
`anthropicSchema` moves those into the field descriptions; zod still checks the answer. Refusals log `provider.http_error`.

## Rendering

- A Reel is 4 clips (≈29 s, 9:16); the YouTube video is 9 clips (≈64 s, 16:9). The first clip is generated from the
  scene's prompt (8 s); each later clip **extends** the provider's video so far (+7 s), so the result is one continuous
  file with its own sound. Only the last result is downloaded. Lengths: `REEL_SCENES`, `VIDEO_SCENES` in `scripts.ts`.
- Provider-neutral (`VideoProvider`: `start`, `check`, `download`). The Gemini (Veo) adapter is the only one; its
  quirks stay in `video.ts`. The key goes only to Google's API host, in a header. The model **must** be named in
  `WONDERCREATOR_VIDEO_MODEL` — video models are retired often and each clip is billed, so nothing is guessed.
  Unset → "Video creation isn't connected": the run still gives scripts, captions, tags and thumbnails.
- Thumbnails: two, from the script's two ideas, through the image provider, saved as 1280×720 JPEG.
- **Background work**: a pass runs in `after()` for up to ~4.5 minutes, polling the provider every 10 s. While clips
  remain it hands over to `POST /api/v1/trend-runs/work` (Bearer `CRON_SECRET`) at the app's own address, which comes
  from configuration only (`ownOrigin`), never from a request's Host header. Each output is leased, so two workers
  never step the same clip. The daily job advances leftovers; the run page offers **Continue** if nothing moves for
  five minutes. The page's poll is one read-only GET, only while work is going on.

## What is kept

- **YouTube's video details: 30 calendar days (UTC) at most**, counted from `youtube_found_at` (Developer Policies III.E.4.d).
  The daily job (04:00 UTC) deletes the YouTube entries in `trends` (`expireYouTubeDetails`), and nothing reads them from
  that day on even if the job is late. Instagram's results, the style, scripts, captions, tags, thumbnails and clips stay.
- Kept with the run: topic, Instagram trends, style, scripts, titles, captions, descriptions, hashtags, tags, thumbnails.
- **Not kept**: rendered videos. Each is removed about a day after its first download (in case the download failed),
  or after 7 days if never downloaded (`sweepTrendMedia`, daily job). The output then reads "Downloaded and removed".
- Deleting a run goes through the API so stored files are removed with it.

## Security

- RLS: creators read only their own `trend_runs`, `trend_outputs`, `trend_thumbnails`; there are no write policies.
  The server writes with the service client, always scoped by a server-resolved creator id (invariant 2).
- Downloads are ten-minute signed links, issued only after the creator's own RLS read of the output succeeds.
- `operation` and `provider_uri` are worker state: the API never returns them, and neither holds a secret (the
  provider's copy can't be fetched without the server's key).
- Runs, outputs and thumbnails are in the personal-data export (`EXPORT_TABLES`).

## Configuration

A platform administrator sets the YouTube, Instagram and video values in **Platform admin › Platform connections** (owner,
10 Dec 2026), with no redeploy. They are kept in Supabase Vault (migration …100, `apps/web/src/lib/platform-connections.ts`);
secrets come back only as a mask, and every save and clear is audited. A saved value wins; the environment variables
below are the fallback. `CRON_SECRET` and `WONDERCREATOR_APP_ORIGIN` stay in the environment.

| Variable | Purpose |
| --- | --- |
| `WONDERCREATOR_YOUTUBE_API_KEY` | YouTube Data API v3 key |
| `WONDERCREATOR_INSTAGRAM_ACCESS_TOKEN`, `WONDERCREATOR_INSTAGRAM_USER_ID` | Instagram Graph API (professional account) |
| `WONDERCREATOR_VIDEO_MODEL` | The video model id (required for videos) |
| `WONDERCREATOR_VIDEO_API_KEY` | Optional; falls back to `GEMINI_API_KEY`, then the CreativeMind key on Gemini |
| `CRON_SECRET` | Lets one background pass hand over to the next |
| `WONDERCREATOR_APP_ORIGIN` | The app's own address for that hand-over. On Vercel it defaults to the production domain; set it anywhere else (e.g. `http://localhost:3000`). Unset: no hand-over — "Continue" and the daily job carry on |

## Not done yet

- Posting to YouTube or Instagram (the creator uploads by hand).
- Watching the trending videos themselves (only their public metadata is studied).
- Longer YouTube videos: the length is bounded by clip extension and by cost.
