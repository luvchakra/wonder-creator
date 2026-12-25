# Teasers & videos

`/video-books` · asked for by the owner on 23 Dec 2026: turn their own teaser board (characters, locations, props, shot
frames, voices, sounds, cuts) into a feature anyone can use, for a teaser or any other video.

A creator picks what they are making, tells the story and names the characters. They get a **reference book**: numbered
cards holding references, notes and a ready prompt, to make the video from in whatever tools they like.

## What a book holds

| Section | Numbers | Media | Extra |
|---|---|---|---|
| Characters | C1… | pictures | prompt asks for a five-view sheet |
| Locations | L1… | pictures | |
| Props | P1… | pictures | |
| Shots | SH1… | pictures (first and end frames) | seconds, camera, who and what is in it, a second prompt for motion |
| Voices | V1… | recordings | lines, directions to choose between |
| Sound and music | S1… | clips | directions, a rough sound made in the browser |
| Your cuts | | videos | newest on top, a note on what changed |

Kinds, looks, section wording, prompts and numbering live in `packages/creator-studio/src/video-book-options.ts`
(client-safe). **Prompts are never stored**: they are built from the card and the book's look, so they work without
CreativeMind and follow every edit.

## From a story

`packages/creator-brain/src/video-books/`. One structured call (`task: video_book`) after the response. The state is the
server's: `idle → writing → done | failed`; a claim older than ten minutes can be taken again.

* `planDraft` decides what the draft may change. The creator's cards keep every word: only blank fields are completed.
  New cards go only into empty sections (or beside a cast the creator listed on the first writing), so a deleted card
  never comes back.
* The story and card words are fenced as untrusted. Characters are original; no real people, artists or brands.
* No CreativeMind: the listed characters become cards, the rest is added by hand, and the page says it isn't connected.

## Pictures

`Make a picture` uses the shared image provider. A shot attaches the master pictures of the cards it uses, to keep faces
and places the same. One picture at a time per card (a partial unique index). Each records provider, model and prompt
version. Not connected: the card says so and keeps the prompt to copy.

## Saved books

Asked for by the owner on 23 Dec 2026, to put a finished teaser board into an account. `Save a copy` (the book's menu)
makes one `.zip` on the device: `book.json` (format `wonder-reference-book`, version 1) and `files/`. `Bring in a saved
book` (`/video-books`) makes a **new** book from it.

* `apps/web/src/lib/video-books/saved-book.ts` packs and unpacks; `zip.ts` reads the file a piece at a time, so a few
  hundred MB of clips never sit in memory. Unpacked sizes are enforced.
* The file is untrusted. `POST /api/v1/video-books/import` checks every word with the same limits as typing it, and each
  file goes through the ordinary upload (`:id/media`, type from the bytes). `uses` are places in the card list, so a file
  can't point at anyone's cards.
* CreativeMind writes nothing on import. If the words are refused no book is left behind; a file that can't be kept is
  tried twice, then named on the page. Pictures and clips are the creator's own files again: how one was made isn't carried.

## Access and storage

* `video_books`, `video_book_items`: the creator reads and writes their own; column grants keep the writing state and
  ownership to the server. `video_book_media`: read-only to the creator, because the server checks every file first
  (`inspectUpload`: type from the bytes, 50 MB: live storage takes no more, `packages/core/src/upload-limits.ts`).
* Files go straight to storage with a signed URL, then are registered. Deleting a card, book or file goes through the API
  so stored objects go too.
* Limits, enforced in the database: 50 books, 250 cards a book, 12 files a card, 20 cuts.
* Included in the creator's data export. Flag: `video_books_enabled`.

## Screens

`/video-books` (books and the start form), `/video-books/[id]` (one section at a time; a card opens in a sheet),
`/video-books/[id]/print` (the finished book; print or save as PDF). Entry points: Home, and Create.
`Start a Video Creation` turns the shots into a storyboard on the Video page.

The app does not make the finished video here and never says it does.

Tests: `video-book-options.test.ts`, `zip.test.ts`, `video-books.test.ts` (creator-brain), `tests/db/video-books.test.ts`,
`e2e/video-books.spec.ts`.
