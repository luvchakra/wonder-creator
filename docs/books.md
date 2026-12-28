# Books

Owner, 5 Dec 2026: "create a new section where books can be uploaded easily and synced with kindle by emailing to
kindle email automatically" and "make it a beautiful catalog of books with beautiful full screen reader like kindle".

## What it is

A creator's own **shelf**: books they upload, shown as a catalogue of covers, read full screen in the app, and emailed
to their Kindle. It is private. Nobody else ever sees a book, its cover, or that it exists.

* `/books` — the shelf. One dominant action, **Add books**: on a touch-only device it opens the device's file picker
  (several files at once); with a mouse it opens a small sheet whose drop zone is also the Browse button. Files, or
  folders of them (books inside only, three levels deep), can also be dropped anywhere on the page. A name that is
  plainly not a book is named and left out before uploading (the server still decides from the bytes). The last
  book opened and not finished is the one hero, **Continue reading**. A cover is one link into the reader. Rare actions
  (send to Kindle again, title and author, remove) are in the cover's ⋯ menu.
* **Find a book** (owner, 10 Dec 2026: "add easy option to search pdf on internet, try it and save it if found good …
  use ai to search right pdf books") — the shelf's second action, beside Add books. See *Find a free book* below.
* `/books/{id}` — the reader, full screen over the app chrome (music keeps playing).
* Settings › **Books & Kindle** — optional emailing: the Kindle address, the sender to approve in Amazon, and automatic
  sending. Once an address is saved, a quiet line on the shelf links there.
* Reached from a door on Home (owner, 10 Dec 2026) and from the Palette on Materials and on Me (`Books`). It is not a fifth global destination.

## Files

* **Formats**: EPUB, PDF, Word (`.docx`), RTF and plain text — the formats Amazon's Send to Kindle address accepts that
  can be told apart safely. MOBI and AZW are refused (Amazon no longer accepts them), as is anything else.
* **Size**: up to 50 MB (`BOOK_MAX_BYTES`), Amazon's limit for an emailed document, so every book on a shelf can go to
  a Kindle. Up to 12 files per go, 500 books per shelf (database trigger).
* **Upload**: the browser asks for a signed, single-use upload URL into the creator's own `incoming/` folder
  (`POST /api/v1/books/uploads`) and uploads straight to storage — request bodies are capped on the host. Nothing is a
  book until `POST /api/v1/books` has downloaded the bytes and checked them (`lib/books/inspect.ts`).
* **Checks**: the format comes from the bytes (`file-type`; RTF by its marker; text only if valid UTF-8 without NULs),
  never the name or declared type. A copy-protected EPUB (`META-INF/rights.xml`) is refused in words. Rejected bytes
  are deleted, never registered.
* **Title, author, cover**: read from the file — an EPUB's package document, a PDF's info, a Word document's core
  properties; otherwise the file name. Only plain strings leave the parser (tags dropped, entities decoded, capped).
  Archive entries are size-capped and paths can't leave the archive. An EPUB's cover, or the first page of a PDF drawn
  by the browser at upload, is re-encoded by `sharp` (≤600×900 WebP, metadata stripped) before it is stored.
* **Covers without a picture** get a painted jacket: a Vector Kit wash chosen by the title (stable per book), paper
  grain, and the title in Playfair. Never a grey box.

## Find a free book

A sheet on the shelf: one search box ("A title, an author, or what you'd like to read"), then results as rows (cover,
title, author · year · language, source and format, and CreativeMind's few words on why it fits). A row is one button:
it fetches the book and opens it in the reader to **try**; the reader then shows **Save to shelf** where Full screen
usually is, and Close instead of Back. Saved books get "On your shelf" in the results and appear on the shelf; the
sheet keeps its results while a book is being tried.

* **Only legal, free sources**, fixed in the app (`lib/books/find.ts`): **Project Gutenberg** (OPDS search; the EPUB with
  images) and **Internet Archive** scans of works that **Open Library lists as public domain** (`ebook_access:public`).
  Lending-only, dark and encrypted items are refused (`access-restricted-item`, `is_dark`, ACS/LCP files); a work with
  several scans uses the first one free to download, a text PDF first (the reader reflows it), then EPUB. Download
  addresses are built on the server from a catalogue id (`gutenberg:<n>`, `ol:<work>`), never taken from the browser or
  a model, and fetched through `safeFetch`. No shadow libraries or PDF sites, ever. Standard Ebooks is not searched: its
  catalogue feeds need a patron account, and its books are on Gutenberg too.
* **Nothing legal found** says so plainly: "No free copy of “…”" — only public-domain libraries are searched, so books
  still in copyright aren't there.
* **CreativeMind** (task `book_search`, light): turns the ask into one to three catalogue searches (fixing spelling,
  naming the book a description points at, translating titles) and a short "Looking for …" line, then orders the merged
  results and drops what doesn't answer the ask, with under twelve words on each. It sees only the ask and the
  catalogue lines, which are fenced as untrusted; refs it invents are dropped. It never fetches, never picks a source,
  and never decides what is legal. Without a live model (or when a call fails) the words go to the catalogues as typed
  and results are ordered by shared words: no pretend intelligence. Uses the creator's own key when they chose one for
  CreativeMind (`providerFor`). No provider keys are needed for the libraries.
* **Trying** downloads the book into the creator's own `incoming/` folder (like an upload) and opens it from a short-lived
  link; nothing is a book yet. Closing without saving deletes that file. **Saving** runs it through `addBook` — the
  same byte checks, covers and Kindle sending as an upload. An Internet Archive scan takes the catalogue's title, author
  and cover (Open Library); a Gutenberg EPUB carries its own.
* Search: `GET /api/v1/books/find?q=`; try: `POST /api/v1/books/find {ref}`; discard: `DELETE /api/v1/books/find {path}`;
  save: `POST /api/v1/books/find/save {ref, path?}`. Both sources are asked at once; one that can't be reached is named
  under the results; both down → "We couldn't reach the free libraries".
* What the creator searched for is sent to Gutenberg and Open Library (and to the AI provider) and nowhere else, and is
  not stored or logged.

## Reader

Apple Books–like: the page and nothing else. The controls float over the page as translucent pills (Back, the title and
Full screen at the top; the place slider, Contents and Page and text at the bottom) and fade in and out together.
Tapping or clicking the middle hides them and takes the whole screen through the Fullscreen API where the browser has
it for pages (not iPhone Safari, where hiding the controls is the whole effect); tapping again brings the controls back
without leaving full screen. Once the creator leaves full screen (the button or the browser's Escape), taps stop
re-entering it for that visit; the Full screen button turns it back on. Leaving the reader ends full screen. There is no
running head or page number while the controls are hidden. The outer quarters, a swipe, the arrow keys, Page Up/Down
or Space turn the page. A swipe follows the finger as soon as it moves sideways and turns on a 30px drag or a quick
flick (12px at 0.25px/ms); less springs back; vertical moves and long presses are left alone. Word, text and reflowed
PDF pages are laid out at a whole-pixel width with counted columns and `overflow: clip`, so page 300 starts exactly
on the margin like page 1; Escape toggles the controls. The page-turn zones are real buttons.

* **EPUB** — paginated (two pages side by side from 1000px), in **sandboxed frames where scripts never run**
  (`allow-same-origin` only; scripts are also stripped from each chapter). The book's own stylesheets and fonts load as
  `blob:` URLs, which is why the CSP's `style-src` and `font-src` include `blob:`. Contents list from the book's
  navigation. Exact percentages once the book has been measured in the background; a chapter-based estimate until then.
* **PDF, Fill the screen** (the default, like a Kindle) — the PDF's words are taken out of its pages and set as the
  reader's own pages (`lib/books/pdf-reflow.ts`), so they fill the screen top to bottom and follow the text size and
  typeface. Runs on a baseline become lines; page numbers and running heads (short lines in the outer margins, bare
  numbers, or short lines repeated near the top or bottom of many pages) are left out; larger type becomes headings;
  paragraphs are found by indents, gaps and short last lines and carried over page breaks; a word broken at a line's
  end is mended. Pictures are not part of this view. A PDF with real text on fewer than half its pages (a scan) shows
  its original pages instead, and offers no switch. **Page and text › PDF › Original pages** shows the pages as
  printed (below); the choice is remembered on the device and switching keeps the place in the book.
* **PDF, Original pages** — one page at a time, made to fill the screen without distorting anything (`lib/books/page-trim.ts`): the
  page's empty margins are trimmed to the book's typical text block (the median ink box of up to seven sample pages,
  widened for any page whose ink goes beyond it, so the text keeps one size from page to page and nothing is cut). A
  page number or running head (one thin line in the outer margin, set apart by a gap) is left out; a chapter title is
  taller and stays. What remains is fitted at one scale for both directions; on a phone a very tall block fills the
  width and scrolls rather than shrink. The page's paper melts into the reader's (multiply on light papers; inverted
  and lightened at Night). An invisible text layer over the drawing makes its words selectable for Look up.
* **Word and text** — only the words are rendered (headings and paragraphs as plain text), set as pages.
* **Reading: Turn pages or Scroll** (Page and text › Reading; text views and EPUB; remembered on the device as
  `flow`): Scroll sets the book as one column that scrolls down, a readable measure (38em) wide, with soft edges top
  and bottom. Text views keep a window of up to four sections (`sectionsOf`) and lay out the next one as the reader
  nears either end, letting go of one far behind while the words on screen stay put; "Page N of M" counts screenfuls
  the same way pages are counted. EPUB uses the engine's `scrolled` flow with the continuous manager. There are no
  page-turn zones or sideways swipes; Page Up/Down, Space and the arrow keys scroll, and Listen scrolls the spoken word
  back into view. Switching opens the other view at the same place. Original PDF pages already scroll a tall page.
* **RTF** — kept and sent to Kindle; it does not open here ("Kindle only" on the cover).
* **Paper** (Paper, White, Sepia, Night), **text size** (Small 90%, Medium 100%, Large 120%, Extra large 150%; a size
  saved earlier shows as the nearest) and **typeface** (the book's own, Serif, Sans) are
  the reader's own named palette (`components/books/reader-types.ts`), remembered on the device.
* **Place**: saved to the shelf a moment after each turn and on leaving (`reading_position`, `reading_progress`,
  `last_read_at`). Back returns to where the creator came from (`BackLink`).
* **Page turns** animate: the new page swings in from the side it came from, hinged at the spine (≤280ms, Web
  Animations), for an edge, a swipe or a key, never for a slider or contents jump; none under reduced motion.
* **Look up**: press and hold a word (double-click on a computer) and a small card shows its meaning, also on the
  page-turn zones (a held press there selects the word underneath instead of turning). `GET /api/v1/books/define`
  sends only that one word, through `safeFetch`, to the Free Dictionary API (Wiktionary); the answer is parsed into
  plain fields and shown with its source (CC BY-SA). No entry → "No definition found"; unreachable → Try again.
* **Opening fast** (`lib/books/local-cache.ts`): the book's file and its reflowed pages are kept on the device in
  IndexedDB (the 3 most recent files, the 12 most recent reflows; keyed by book, checked against its size and
  `REFLOW_VERSION`). When each was last read is kept in a separate small store, so a read never rewrites a book and
  choosing what to let go of never reads one. Reflowed pages are stored and handed between threads packed into two
  strings (`packBlocks`). A PDF reflowed before opens straight from the device without downloading or reading the
  file. The first time, the original pages show as soon as the file is in, and the words are reflowed in background
  workers (`reflow.worker.ts`: one per spare core, up to 4, fewer for very large files; each reads a slice of the pages,
  the first gathers them over message ports and sets the book), with "Fitting pages to your screen · N%"; the view
  switches at the same place when ready. Where workers can't run, it reflows on the page, a few pages at a time.
  Removing a book forgets it on the device; signing out deletes the whole cache. Best effort: no IndexedDB, no cache.
* **Long books** (`sectionsOf` in `lib/books/flow.ts`): text is laid out one section at a time, a chapter or about
  30,000 characters, never the whole book (a seven-book collection laid out at once takes seconds on a phone and makes
  each turn heavy). Places are counted in characters, so progress, the slider and the saved place don't depend on the
  section. "Page N of M" is a near count from the first section laid out at the current size and screen, steady
  across chapters. Chapters (`h1`, else `h2`) are the Contents. Up to 200,000 paragraphs.
* **Swipe turns**: text views (txt, docx, reflowed PDFs) slide their own pages (`ReaderHandle.drag`/`settle`): a
  section's pages sit side by side, so the finger moves the strip and the next page comes in beside this one, then it
  settles on a page with a 240ms transform transition. No fading or snapping. At a chapter's end the next chapter is
  laid out on arrival; at either end of the book the strip only gives a little. EPUB and original PDF pages keep the
  shell's slide: the old page waits where the finger left it until the new page is laid out, then the new one slides in.
* **Listen** (`lib/books/read-aloud.ts`, `SpeechControl` in FlowView): the device's own voices (Web Speech
  `speechSynthesis`) read the words aloud, so no text goes to a voice service and nothing is charged; no voice → no
  Listen button. It starts at the first words on the page (caret position at the page's top-left), speaks a sentence at
  a time (`chunkEnd`), marks it with the CSS Custom Highlight API, and turns the page (or lays out the next chapter)
  when the spoken word moves on, so Read (stop) leaves the page where the voice got to. A turn the reader makes moves
  the voice to the new page. Pause is cancel-and-remember (Android ignores `pause()`). Speed 0.8–2× is kept on the
  device. While playing: a screen wake lock and Media Session play/pause/stop. Text views only (txt, docx, reflowed
  PDFs); not EPUB or original PDF pages yet.
* **Pinch for text size** (text views and EPUB): two fingers cancel any swipe and press-and-hold; spreading about a
  sixth wider steps up one size (Small › Medium › Large › Extra large), pinching in steps down. The page scales a
  little under the fingers, a "Text size · Large" pill shows the size it will take, and it is set on lifting (the
  same setting as Page and text; the place is kept). The reader sets `touch-action: pan-y` on text views (and inside
  EPUB pages) so the browser's own zoom doesn't take the gesture; original PDF pages keep the browser's pinch zoom.
* Each format's engine (`epubjs`, pdf.js through `unpdf`, `fflate`) loads only when that format opens.

## Send to Kindle

**One press, by email** — owner, 28 Dec 2026: "i want it to directly use the email approach only, and open the window
only if there is problem with email setup to send to kindle". ⋯ › **Send to Kindle** emails the book straight away when
a Kindle address is saved and the mailbox is connected; the cover shows Sending, then Sent or Not sent. The sheet
(`components/books/send-to-kindle.tsx`) opens only:

* **To set up**, when no address is saved: the sender to approve in Amazon (with Copy and a link to Manage Your Content
  and Devices), then the Kindle address. **Save and send** saves it and sends this book.
* **When a send fails**: at once if the server refuses (no address, not connected, too large), or when the poll sees a
  book this page sent come back failed. It says why, with Try again. "Not sent · Try again" under a cover opens it too.
* **Not there?** beside "Sent to Kindle": Amazon drops mail from unapproved senders without telling the sender (it tells
  the account holder once, error E014), and may ask the account holder to *Verify your Kindle document* within 48
  hours. The app can't see either, so the sheet explains both and offers Send it again.
* Every sheet offers **Amazon's own way** (25 Dec 2026), shown at once when email can't work (no mailbox, or over the
  email limit): on a phone the share menu with the book attached (Kindle app), on a computer a download plus
  `https://www.amazon.com/sendtokindle`. `GET /api/v1/books/{id}/file` gives a ten-minute signed link. Amazon takes
  EPUB, PDF, RTF and text that way, up to 200 MB; Word files and bigger books get Download only.

What the app can tell: no address, no mailbox, over the size limit, and the mailbox refusing the message. What it
can't: whether Amazon accepted the sender, asked for verification, or failed to convert the book (Amazon emails the
account holder about those).

* The creator saves their **Send to Kindle address** once (`@kindle.com`, `@free.kindle.com`, `@kindle.cn`; checked in
  the app and by a database constraint). They can remove it, or turn off automatic sending.
* **Approved sender.** Amazon only accepts documents from addresses on the account's *Approved Personal Document
  E-mail List*. Settings shows the exact sender address to add (with Copy) and where to add it. The sender is
  `KINDLE_FROM_EMAIL`, else the mailbox (`SMTP_USER`).
* **Sending** uses the operator's mailbox over SMTP — the same one the Contact page uses (`SMTP_HOST`, `SMTP_PORT`,
  `SMTP_USER`, `SMTP_PASS`; `lib/books/kindle-mail.ts`). One book per email, as an attachment named after its title.
  A platform administrator sets the mailbox in Platform admin › Platform connections › Email (Vault, migration …101); a
  saved value wins over the environment variable of the same name. Contact-page notes read the same values.
  **Send test email**, on the same page, sends one short email from that mailbox to an address the administrator types
  and says what went wrong if it can't (`lib/test-mail.ts`). Details typed but not saved are saved first.
* **Automatic.** With an address saved and automatic sending on, each new book is sent after the upload response
  (`after()`); nothing waits on the mail server. `POST /api/v1/books/{id}/kindle` sends, or sends again, on request.
* **State per book**: `none → sending → sent | failed`, shown under the cover in words and an icon. A failure carries a
  short code (`too_large`, `not_connected`, `no_address`, `send_failed`, `file_missing`), never provider text. A send
  that says nothing for ten minutes is shown as failed so it can be tried again. A second request while one is under
  way is refused (no double sends).
* **"Sent" means handed to the mailbox**, not delivered. Amazon delivers within minutes, or emails the account holder
  if the sender is not approved. The app never claims delivery.
* **Size.** Amazon's limit is 50 MB. If the mailbox provider takes less per message, set
  `KINDLE_MAX_ATTACHMENT_MB`; larger books then say "too large to email" instead of failing at the mail server.
* **Not connected.** Without a mailbox, Settings says "Sending to Kindle isn't connected" and a send fails with that
  reason. The shelf shows no email states then; Send to Kindle by Amazon's own way still works (invariant 7).
* Logs never contain a title, a file name or a Kindle address.

## Rules

* **Private.** RLS: a creator reads, adds, changes and removes only their own rows. There is no sharing.
* **Delivery state is the server's.** Column grants let a creator set only `title`, `author`, `reading_position`,
  `reading_progress`, `last_read_at`; on insert only the file, cover, title, author, format and size. `kindle_*` is
  written through the service client, always scoped by the server-resolved creator id (invariant 2).
* **The file must be theirs**: the database accepts only the creator's own clean object, and a cover only if it is
  their own clean image (`app.book_objects_ok`).
* **Removing** a book deletes its file and cover. A copy already on a Kindle stays there.
* **Export.** Both tables are in the personal data export (`EXPORT_TABLES`).
* Telemetry: `book_added`, `book_sent_to_kindle` (`ok`), only with consent; no titles.

## Where it lives

* Database: `supabase/migrations/20261205000099_books.sql` (`creator_books`, `creator_kindle_settings`). Tests:
  `tests/db/books.test.ts`.
* Server: `apps/web/src/lib/books/` — `formats.ts` (client-safe names and limits), `inspect.ts`, `kindle-mail.ts`,
  `service.ts`; client helpers `upload.ts`, `pdf.ts`, `flow.ts`. Unit tests: `books.test.ts`.
* API: `/api/v1/books` (list, add), `/api/v1/books/uploads`, `/api/v1/books/{id}` (rename, keep place, remove),
  `/api/v1/books/{id}/kindle` (send), `/api/v1/books/kindle` (settings). Flag `books_enabled`.
* Find a free book: `lib/books/find.ts` (sources, parsing, ranking; tests `find.test.ts`), `lib/books/find-server.ts`,
  `packages/creator-brain/src/books/find.ts` (CreativeMind), `components/books/find-books.tsx`.
* UI: `components/books/` (`shelf.tsx`, `cover.tsx`, `reader*.tsx`); pages `(studio)/books`, `(studio)/books/[id]`;
  `settings/kindle-panel.tsx`.
* End-to-end: `e2e/books.spec.ts`; fixtures built in memory by `tests/fixtures/books.ts`.

## Not yet

Highlights and notes, search inside a book, collections on the shelf, and sending a book to someone else.
