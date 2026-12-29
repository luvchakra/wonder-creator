import "server-only";

/**
 * The Help page, as data (owner, 8 Oct 2026: "update the get help page for each app — match the latest features").
 *
 * Rendered by /help (`components/public/help-center.tsx`) for signed-in creators only, and searched in the browser
 * (`./search.ts`) over the sections that page hands it. Server-only: importing this from a client component would put
 * every word in a public JavaScript file, which is how help was readable signed out before 16 Oct 2026. Content rule:
 * describe only what the product does today, in the words the screens use — where something depends on a service that
 * may not be switched on (AI, images, video, voice and video in Huddles, licence payments, other networks), say so the
 * way the product does ("Not connected"). Nothing here promises a reply time, names the technology behind the product,
 * or gives an email address: the ways to reach us are the ones on /contact and in Settings. When a feature changes,
 * change its topic in the same pull request (docs/help.md).
 */

export type { HelpLink, HelpSection, HelpTopic } from "./types";
import { FLAGS, linkOn, type Flag, type Flags } from "@/lib/flags";
import type { HelpSection, HelpTopic } from "./types";

/**
 * Everything Help can say. Words about an optional feature (docs/feature-flags.md) are marked, so they appear only while
 * it is on: `feature` on a topic or a term, and `[[flag:words]]`, or `[[flag:words|words while off]]`, inside a line.
 */
const SOURCE: HelpSection[] = [
  /* ------------------------------------------------------------------------------------------------ Getting started */
  {
    id: "getting-started",
    updated: "2026-12-25",
    title: "Getting started",
    blurb: "Your first five minutes, and how to find your way around.",
    topics: [
      {
        slug: "creating-an-account",
        title: "Creating an account",
        summary: "Your name, your email and a password — or Google, where it’s offered — then a name and a handle, and you’re in.",
        keywords: ["sign up", "create account", "register", "join", "new account", "start creating", "confirm email", "handle", "username"],
        steps: [
          "Choose Start Creating. Add your name, your email and a password of at least 10 characters with letters and numbers, tick the box to say you’re 18 or older and agree to the Terms and Privacy notice, then choose Let’s begin. Where it’s switched on, Continue with Google works too.",
          "If you’re asked to confirm your email, open the message we sent and choose Confirm email address. The link works once, for an hour.",
          "On the welcome screen, give your name and a handle, then choose Enter your studio. Your handle becomes part of your public address: 3 to 30 lowercase letters, numbers or underscores.",
        ],
        notes: ["If the buttons are grey and say Coming soon, new accounts aren’t open yet. Leave your email address on that page to join the waitlist. If someone sent you an invite link, open it to create your account. Everything else about you — a photo, a bio, your disciplines, languages, tone and style — is asked later, in Settings, when it matters. Nothing else is required to begin."],
        links: [
          { label: "Start Creating", href: "/sign-up" },
          { label: "Sign in", href: "/sign-in" },
        ],
      },
      {
        slug: "free-to-use",
        title: "What Wonder Creator costs",
        summary: "Wonder Creator is free to use until 31 March 2027. Any payment plans will be published after that.",
        keywords: ["free", "cost", "price", "pricing", "plan", "plans", "pay", "payment", "charge", "subscription", "paid", "how much"],
        body: [
          "Until 31 March 2027, Wonder Creator doesn’t charge you to use it. Enjoy it[[feedback_enabled: and tell us what works and what doesn’t]].",
          "Any payment plans will be published after that date.",
          "[[video_books_enabled:When you make videos from what’s trending, some buttons say (paid). That means the AI behind that step costs money, not that Wonder Creator charges you. If you use your own AI key, its provider bills you; otherwise Wonder Creator pays.]]",
        ],
        notes: ["[[licensing_enabled:Licence fees are separate: they’re what one creator pays another to use their work, on the terms the owner sets.]]"],
        links: [{ label: "Contact", href: "/contact" }],
      },
      {
        slug: "first-five-minutes",
        title: "Your first five minutes",
        summary: "Keep one small thing, and turn it into your first Creation.",
        keywords: ["start", "begin", "onboarding", "new", "first time", "welcome", "first creation", "make something"],
        steps: [
          "Create your account and choose a name and handle (see “Creating an account”).",
          "On Home, choose Quick note or Voice note and keep one small thing. A line is enough. It’s saved as a Material and stays private to you.",
          "When it’s saved, choose Make something. Pick a format, and the note’s words become your first draft, with the note kept as its source.",
          "Write a little. Your words are saved as a draft while you write. When you like where it is, choose More, then Save version, to keep a checkpoint you can come back to.",
        ],
        notes: [
          "Nothing is shared until you choose to share it. Materials and Creations are private by default.",
          "Home offers one gentle next step at a time, such as “Begin with one small thing — a line is enough.” It is never a checklist, and there is nothing to complete.",
          "If we update the Terms or Privacy notice, you’re asked to confirm them again before you continue. Two optional choices — usage measures and occasional emails — stay off unless you turn them on.",
          "Your photo, bio, disciplines and style are set in Settings › Account & Profile, Creative Identity and Creative Preferences.",
        ],
        links: [
          { label: "Home", href: "/" },
          { label: "Materials", href: "/materials?tab=ideas" },
          { label: "Settings", href: "/settings" },
        ],
      },
      {
        slug: "signing-in",
        title: "Signing in and account security",
        summary: "Email and password, Google where it’s offered, and an extra code if you’ve turned on two-step verification.",
        keywords: ["sign in", "log in", "login", "password", "forgot", "reset", "google", "two-step", "2fa", "authenticator", "code", "security", "change password", "change email", "new email", "email address"],
        steps: [
          "Sign in with your email and password. Where it’s switched on, Continue with Google also appears on the sign-in and sign-up pages.",
          "If you’ve turned on two-step verification, you’re asked for the 6-digit code from your authenticator app right after your password.",
          "Forgot your password? Choose Forgot your password? on the sign-in page and follow the link in the email. It works once, for an hour, in any browser.",
          "To change your password or turn two-step verification on or off, go to Settings, then Privacy & Security. Changing your password asks for your current one. If you joined with Google, choose Set a password there to add one.",
          "To change the email you sign in with, go to Settings, then Privacy & Security, and choose Change email. We check it’s you, then send a link to your old address and your new one. Open both within an hour. Until then, nothing changes. If you use Continue with Google, you still sign in with the same Google account.",
        ],
        notes: [
          "If Sign in is grey and says Coming soon, sign-in isn’t open yet. If you joined by an invite link, choose Pilot sign-in there. If you were already signed in, you stay signed in.",
          "Turning two-step verification off needs a verified session, so you’ll be asked for a code first.",
          "Deleting your account, and a few other important actions, ask for your password again to make sure it’s you. If you joined with Google and have no password, we email you a code instead.",
        ],
        links: [
          { label: "Sign in", href: "/sign-in" },
          { label: "Privacy & Security settings", href: "/settings?section=privacy" },
        ],
      },
      {
        slug: "finding-your-way",
        title: "Finding your way around",
        summary: "The top bar, the Palette in the corner, and how Back works.",
        keywords: ["navigation", "menu", "palette", "where is", "back", "top bar", "search", "home", "account menu", "move", "drag", "corner", "shortcut"],
        body: [
          "There are no rows of tabs. The top bar holds the logo (it takes you Home), search, [[feedback_enabled:Feedback / complaints, ]]messages, notifications and your account menu.[[feedback_enabled: On a phone, Feedback / complaints is on Home and first in your account menu instead.]]",
          "Home is a short menu under the greeting. The first card holds My captures, My Scrapbook, My Creations and Creative Rooms; the second holds Pulse[[books_enabled:, Books]][[video_books_enabled:, Teasers & videos]]. Each opens its own page.",
          "The Palette is the painted button in the corner. Open it to see what you can do next on the page you’re on, then More… for the rest or Go to… for other places. Away from Home, the places include Home, Create, Materials, Explore and Me.",
          "Drag the Palette to either side and it stays where you leave it on this device. From the keyboard, hold Shift and use the arrow keys to move it.",
          "Every page has a Back link at its top left. It returns you to the page you came from, even after a few steps. In a live Huddle, use Leave instead.",
          "Explore opens onto Ideas, Materials, People, Pulse and Huddles.",
          "Your account menu (your picture, top right) holds your profile, Scrapbook, Creative Memory, Creative Rooms, [[destinations_enabled:Publishing, ]][[brand_work_enabled:Campaigns, Business, ]]Settings, Get help and Sign out.",
        ],
        notes: [
          "Search looks across your own world — your Materials, Creations, Creative Rooms (yours and the ones you’re on the crew of), Collections and references — and the conversations and people you can already see. Someone else’s private work never appears in your results.",
        ],
        links: [
          { label: "Explore", href: "/explore" },
          { label: "Settings", href: "/settings" },
        ],
      },
      {
        slug: "home-screen",
        title: "Putting Wonder Creator on your home screen",
        summary: "On a phone or tablet, install it so it opens full screen from its own icon, one tap away.",
        keywords: ["install", "app", "home screen", "add to home screen", "icon", "phone", "tablet", "iphone", "ipad", "android", "shortcut", "full screen"],
        body: [
          "On a phone or tablet, a small band at the top of the page offers to install Wonder Creator when your browser can. It opens from its own icon, full screen, straight to Home, so a quick note is a tap away.",
          "It still needs a connection, as it does in the browser. Your work is the same wherever you open it.",
        ],
        steps: [
          "On Android (Chrome, Edge, Samsung Internet and others), choose Install in the band, then confirm. You can also use your browser’s menu: Install app or Add to Home screen.",
          "On iPhone or iPad, choose How to in the band: tap Share (in Safari it may be under •••), then Add to Home Screen. Choose I’ve added it once it’s there.",
        ],
        notes: [
          "Not now hides the band for two weeks. Once it’s installed, the band doesn’t come back on that browser.",
          "The band never appears on a computer, inside another app’s built-in browser, or once you’re using the installed app.",
        ],
      },
      {
        slug: "creativeradio",
        feature: "soundtrack_enabled",
        title: "Music while you work",
        summary: "CreativeRadio plays licensed music by mood, and keeps playing as you move around.",
        keywords: ["music", "creativeradio", "radio", "mood", "soundtrack", "player", "song", "background", "play", "stop"],
        steps: [
          "Open the Palette and choose Set the mood, then pick a mood. Up next fills with songs of that mood.",
          "The player docks as a small tab at the side of the screen. Tap it to open previous, play or pause, and next; More has Up next, Change mood, Song details and Stop playback.",
          "Drag the tab to either side and it stays there on this device. Closing the player never stops the music; Stop playback does.",
        ],
        notes: [
          "Music pauses by itself when you join a Huddle or play something else on the page, and says why.",
          "Every song is licensed for this use; Song details names who made it and how it may be used.",
        ],
      },
      {
        slug: "words-we-use",
        title: "Words we use",
        summary: "Materials, Creations, CreativeMind, Pulse and the rest, in a line each.",
        keywords: ["glossary", "terms", "what is", "meaning", "material", "creation", "creativemind", "metalk", "dejavu", "working table", "huddle", "pulse", "community", "creator page", "room"],
        terms: [
          { term: "Material", text: "Anything you keep: a note, photo, voice memo, video, document or link. Private until you share it." },
          { term: "Creation", text: "Something you make: writing, a carousel, images, video, audio or a presentation." },
          { term: "CreativeStudio", text: "Where you shape a Creation on a canvas, with your sources close by." },
          { term: "Working Table", text: "The sources you’ve gathered for the Creation you’re working on." },
          { term: "CreativeMind", text: "The AI beside you. It suggests; you decide." },
          { term: "meTalk", text: "A quick way to say where an idea is going, by typing or speaking. It appears when you need it and goes away — it isn’t a chat." },
          { feature: "dejavu_enabled", term: "DejaVu", text: "A thread you name — a person, place, idea or feeling — that connects things across time." },
          { term: "Scrapbook", text: "Thoughts, sketches and fragments, shared only as widely as you choose." },
          { term: "Creative Room", text: "A shared space to make one piece of work with other people." },
          { term: "Pulse", text: "The open square for conversations, asks and people." },
          { term: "Huddle", text: "A small live conversation that ends when the last person leaves." },
          { term: "Creator Page", text: "Your public home, showing only what you choose." },
          { feature: "soundtrack_enabled", term: "CreativeRadio", text: "Music to work to, chosen by mood. It keeps playing as you move around." },
        ],
      },
    ],
  },

  /* ----------------------------------------------------------------------------------------- Capturing and keeping */
  {
    id: "capturing",
    updated: "2026-12-25",
    title: "Capturing and keeping",
    blurb: "Get ordinary moments in quickly, and find them again.",
    topics: [
      {
        slug: "quick-capture",
        title: "Quick Capture on Home",
        summary: "A note, a voice note, a picture or a short video in a few seconds.",
        keywords: ["quick note", "voice note", "quick pic", "video note", "record", "capture", "microphone", "photo", "offline", "idea", "dictate", "dictation", "speech to text", "mic"],
        steps: [
          "On Home, the two round buttons at the top right, beside the greeting, are Quick note and Voice note.",
          "A note or a voice note opens with just that one thing on it: full screen on a phone, a small card on a larger screen. There, the Full screen button beside Close gives a note the whole window; the same button, or Escape, brings the card back. For a note, type anything — a line, an idea, something you noticed — or tap the small mic and say it; the words appear as you speak. Tap it again or start typing to go back to the keyboard; you can mix both. There’s no Save button: the note saves itself as you write, and closing the screen keeps it. The three marks at the top make words bold, italic or a bulleted list.",
          "For a voice note, recording starts as soon as the screen opens, and it saves itself when you choose Stop. Then you can play it, select a stretch (drag across the waveform, or use the two sliders) and Trim to it or Cut it out, as many times as you like; Undo steps back. Your edits never change the recording itself. Under More: Share to another app (your phone’s share sheet), Export as WAV (with your edits), Export the original, or Delete. The same editor is on the voice note’s own page. A recording stops by itself at 20 minutes. If it can’t be saved, it’s kept on this device and waits on Home until it is.",
          "To bring in a picture or a video, open Materials and choose Bring Material in the Palette.",
          "Once it’s saved, [[dejavu_enabled:add it to a DejaVu if you like (suggested ones appear when there are any). Then ]]choose Make something to start a Creation from it, or Done.",
        ],
        notes: [
          "A note written while you’re offline is kept on your device and sent when you’re back online. Each note keeps its own identity, so nothing lands twice.",
          "What you capture is private to you. It appears at once in My captures (on Home, under the greeting).",
          "Dictate uses your browser’s own speech-to-text, so it works only in browsers that offer it (some do it on their maker’s service). Where it isn’t available, the note says so: type instead, or record a Voice note.",
        ],
        links: [
          { label: "Home", href: "/" },
          { label: "My captures", href: "/captures" },
        ],
      },
      {
        slug: "my-captures",
        title: "Looking back at what you caught",
        summary: "Your notes, voice notes, pictures and videos, newest first — on Home and day by day.",
        keywords: ["my captures", "captures", "look back", "recent", "notes", "voice notes", "pictures", "videos", "history", "delete capture", "grid", "list"],
        steps: [
          "On Home, under the greeting, choose My captures to see everything you caught, by day. Voice notes play in place.",
          "Filter by All, Notes, Voice, Pictures or Videos.",
          "To see them as a grid of squares, choose Show as a grid at the end of the filters; Show as a list brings the list back. Your choice is remembered on this device.",
          "Open one to see it as a Material. To delete one, use its bin; you’re asked first, and it’s removed everywhere.",
        ],
        links: [{ label: "My captures", href: "/captures" }],
      },
      {
        slug: "bring-in",
        title: "Bringing in files, links and text",
        summary: "Drop or choose files, paste links, or write a note, and watch each one get ready.",
        keywords: ["upload", "import", "send", "creatorsend", "file", "pdf", "word", "docx", "photo", "audio", "video", "link", "youtube", "url", "paste", "limit", "size", "bring material"],
        steps: [
          "Open Create from the Palette and choose “bring in Material or capture something”. From Materials, the Palette’s first action is Bring Material.",
          "Drop files on the page or choose them. You can also use Camera, paste one or more links (web pages, YouTube or PDFs), or write or paste a note.",
          "Each item shows its progress: Ingest, Check, Extract, Understand, Ready. When it’s Ready it’s a Material.",
        ],
        notes: [
          "Accepted: photos, audio, video, PDFs, Word (.docx) documents, plain text and Markdown. Up to 20 MB for a photo, 50 MB for audio or video, 25 MB for a PDF or Word file and 2 MB for a text file.",
          "Every file is checked before it’s stored, by what it really is rather than by its name. A file that is held for safety isn’t stored.",
          "A very long note is best split into a few notes.",
          "A note with links in it keeps all its words, and up to 20 of its links also become Materials of their own.",
          "Audio and video are transcribed when CreativeMind is connected. A transcript is automatic, so it may contain mistakes.",
        ],
        links: [{ label: "Bring something in", href: "/send" }],
      },
      {
        slug: "materials",
        title: "Finding and organising Materials",
        summary: "Search, filter, add details, gather things in Collections, and archive or delete.",
        keywords: ["materials", "creative space", "search", "filter", "collections", "tags", "archive", "delete", "notes", "photos", "details", "download", "source", "rights note", "in progress", "created"],
        steps: [
          "Open Materials from the Palette. The tabs are All, Ideas & Material, In Progress, Created, Shared and Collections. Search sits at the top.",
          "In Ideas & Material you can filter by Notes, Photos, Audio, Video, Documents, Links or Archived.",
          "Open a Material to read it, or to edit a note’s words; they save as you write. [[dejavu_enabled:Add a DejaVu right on the page. ]]In the Palette, choose Use in creation to start from it, or Details to give it a title and description (these save as you write too), add tags, write a source and rights note (where it came from, who made it, any permissions), add it to a Collection or a Creative Room, see which Creations use it, download the original, archive it or delete it.",
          "To make a Collection, open the Collections tab and choose New collection. Add Materials to it from a Material’s Palette (Add to Collection).",
        ],
        notes: [
          "To delete a card quickly, press and hold it, or right-click it. You’re always asked first.",
          "Deleting a Material can’t be undone. Archiving keeps it out of the way instead, and you can unarchive it.",
          "If it’s on a page you published, you choose what happens there: keep it on the page, or take it off the page too. If you keep it, visitors go on seeing it until you next update the page or take it down. On a Carousel, taking it off clears it from the slides too; their words stay.",
          "Deleting a Collection keeps the Materials in it.",
        ],
        links: [
          { label: "Materials", href: "/materials?tab=ideas" },
          { label: "Collections", href: "/materials?tab=collections" },
        ],
      },
      {
        slug: "dejavu",
        feature: "dejavu_enabled",
        title: "DejaVu: threads across time",
        summary: "Name a person, place, idea or feeling that keeps coming back, and gather what belongs to it.",
        keywords: ["dejavu", "thread", "moments", "connect", "theme", "recurring", "memory", "suggestion"],
        steps: [
          "After you capture something, choose Add under DejaVu. Or open a Material, or a Creation’s About, and add a DejaVu there.",
          "Give it a name, such as a place or a feeling. The same name is one thread, however it’s capitalised.",
          "Open All DejaVus to see your threads, how many Moments each holds and when you last used it.",
        ],
        notes: [
          "A DejaVu only connects things you already have. Anything suggested for you shows as a suggestion; it joins a thread only if you accept it, and the small X dismisses it.",
          "DejaVus are yours. They aren’t shared unless you choose to show one on your Creator Page.",
        ],
        links: [{ label: "Your DejaVus", href: "/dejavu" }],
      },
      {
        slug: "scrapbook",
        title: "Scrapbook",
        summary: "A place for thoughts, reflections, sketches and fragments, in the order they happened.",
        keywords: ["scrapbook", "post", "thought", "reflection", "sketch", "fragment", "share", "replies", "attach", "draft", "write", "mine"],
        steps: [
          "Open Scrapbook from your account menu, or choose My Scrapbook on Home, under the greeting.",
          "Tap the box and write. It grows with your words, and an unfinished draft is kept on the device you’re writing on until you share it or clear it.",
          "Beside Share you can see who it’s for: On your profile (people who can see your profile) or Only you. Tap that to change it, to choose who can reply, or to call it a thought, reflection, sketch or fragment.",
          "Attach one of your own Materials or Creations if you like, then choose Share. When it’s only for you, the button says Keep.",
          "Choose Mine to see only what you wrote.",
          "Choose Keep writing on something of yours to start a Writing with those words. The new Creation is private, and the post stays as it is.",
        ],
        notes: [
          "Attaching shares its title, a short excerpt and its file with whoever can see the post. Nothing else from your Materials is shared.",
          "There are no likes or rankings. Posts and replies can be reported from their menus.",
        ],
        links: [{ label: "Scrapbook", href: "/scrapbook" }],
      },
      {
        slug: "dictation",
        title: "Speaking instead of typing",
        summary: "Every big text box has a small mic: tap it and say it.",
        keywords: ["dictate", "dictation", "microphone", "mic", "speech to text", "speak", "talk", "voice typing", "text box", "listening"],
        steps: [
          "Tap the mic in the top corner of a big text box. The first time, your browser asks to use your microphone.",
          "Speak. The words go in where your cursor is, or at the end if you weren’t writing in that box.",
          "Tap the mic again to stop. Typing, or going to another box, stops it too, and you can mix both.",
        ],
        notes: [
          "It uses your browser’s own speech-to-text, so it works only in browsers that offer it (some do it on their maker’s service). Where it isn’t available, the box says so. Wonder Creator keeps the words, not a recording.",
          "It listens in the language your browser is set to.",
        ],
      },
      {
        slug: "personal-sources",
        feature: "personal_sources_enabled",
        title: "Connecting your own sources",
        summary: "Let Wonder Creator look at the notes and photos you point it to — and bring in only what you choose.",
        keywords: ["sources", "personal sources", "connect your world", "photos", "notes", "sync", "disconnect", "import"],
        steps: [
          "Open Settings and choose Personal sources. The page is called Connect your world.",
          "Choose a source and connect it. Only sources you can connect today are listed.",
          "Choose Sync now to discover what’s there. Wonder Creator groups what it finds into a few ideas for you to review.",
          "Pick the items you want. Only those become private Materials. Nothing is imported without your choice.",
          "To stop, disconnect. That removes the connection and what was discovered from it. Materials you already brought in stay, because they’re yours.",
        ],
        notes: [
          "Sign-in, security and statement mail is left out, and details such as links, card numbers and phone numbers are removed from what’s shown.",
          "For Photos, you choose the pictures yourself with your browser’s own picker.",
        ],
        links: [{ label: "Personal sources", href: "/sources" }],
      },
      {
        slug: "creative-memory",
        title: "Creative Memory",
        summary: "What Wonder Creator remembers about your creative practice, and why — editable by you.",
        keywords: ["memory", "creative memory", "remember", "preferences", "forget", "edit", "style", "voice"],
        body: [
          "Creative Memory lists what Wonder Creator has noted about how you work, with where each note came from and when. Open it from your account menu.",
          "You can add, correct or remove anything. What you shared while setting up is kept here, so you can change it any time.",
        ],
        links: [{ label: "Creative Memory", href: "/memory" }],
      },
    ],
  },

  /* ----------------------------------------------------------------------------------------------- Making Creations */
  {
    id: "creating",
    updated: "2026-12-23",
    title: "Making a Creation",
    blurb: "Pick a format, shape it on the canvas, and keep every version.",
    topics: [
      {
        slug: "start-a-creation",
        title: "Starting a Creation",
        summary: "Choose a format from Create, or start from a Material that’s already waiting.",
        keywords: ["create", "new creation", "format", "writing", "carousel", "images", "video", "audio", "presentation", "start", "make", "use in creation", "untitled"],
        steps: [
          "Open Create from the Palette. The sheet says “Make a new Creation”.",
          "Choose a format: Writing (article, story, poem), Carousel (social media), Images (visual series), Video (reel, short film), Audio (voice, podcast, song) or Presentation (deck, proposal). Each opens a page built for that format.",
          "Or start from a Material: open it and choose Use in creation from the Palette. Its words (a note’s text, a transcript) become the first draft, and the Material is recorded as the source.",
          "To make something with other people, choose Collaborate with others instead. That opens a new Creative Room.",
        ],
        notes: ["You can change the format later without losing your sources. See “Changing a Creation into another format”."],
        links: [
          { label: "Materials", href: "/materials?tab=ideas" },
          { label: "Creative Rooms", href: "/rooms" },
        ],
      },
      {
        slug: "make-from-trending",
        feature: "video_books_enabled",
        title: "Teasers & videos: starting from what’s trending",
        summary: "See what’s trending on a topic for free. Then, as a paid step you choose, have three Reels and a YouTube video written the same way, with titles, captions and tags.",
        keywords: ["trending", "trend", "reel", "reels", "youtube", "instagram", "shorts", "topic", "script", "caption", "hashtags", "tags", "thumbnail", "download", "viral", "free", "paid", "cost", "price"],
        steps: [
          "On Home, choose Teasers & videos (or open Create from the Palette and choose “Plan a teaser or video”), then From what’s trending.",
          "Type a topic and choose Find trends. Wonder Creator lists what is trending on that topic. Which platforms it looks on is written on the page. This is free, and it stops there.",
          "To go further, choose Write scripts (paid). What it uses and roughly what it costs is written above the button. CreativeMind studies how those videos are made (the hook, the pacing, the look, the voice and the music) and writes three new Reels and one YouTube video in that style. If video creation is connected, the first Reel is made too, and the button says so.",
          "Look at what you have. If you’re happy, choose Make the rest (paid) for the other two Reels, the YouTube video and two thumbnails for it. Without video creation the button is Make two thumbnails (paid) instead. Nothing more is made until you say so.",
          "Choose Download on each video, then upload it yourself on Instagram or YouTube. Under each one is what to paste when you upload: one caption with its hashtags for a Reel; a title, a description and tags for the YouTube video. Each has a Copy button.",
          "To plan one of the scripts shot by shot, choose “Plan it as a reference book” under it. The story form opens with the script filled in, for you to change before you start.",
        ],
        notes: [
          "Who pays: if CreativeMind runs on your own AI key, your key’s provider bills you for writing the scripts. Otherwise Wonder Creator’s own AI is used and you aren’t charged. Videos and thumbnails always use Wonder Creator’s own. The amounts shown are estimates.",
          "If the scripts couldn’t be written, the trends are kept and you can ask again without a new search.",
          "Only the way trending videos are made is used. Their words, footage, music and people are never copied. The music is original, in the same feel.",
          "Each topic is kept, with its scripts, captions, tags and thumbnails. The list of YouTube videos it was based on is removed after 30 days, as YouTube asks; search the topic again to see a new one. The videos made for you are removed about a day after you first download them, or after 7 days if you never do.",
          "Wonder Creator doesn’t post for you here: you upload the files yourself.",
          "If the page says results come from YouTube only, Instagram isn’t searched and there’s nothing for you to set up. If video creation isn’t connected, you can still have the scripts, captions and tags, but no videos.",
          "You can search up to 10 topics a day, and have scripts written for up to 5.",
        ],
        links: [{ label: "Start from what’s trending", href: "/video-books?start=trending" }],
      },
      {
        slug: "teasers-and-videos",
        feature: "video_books_enabled",
        title: "Teasers & videos: starting from your story",
        summary: "Put in your story and characters and get a reference book: every character, place, prop, shot, voice and sound, each with a prompt to copy.",
        keywords: ["teaser", "trailer", "video", "film", "short film", "music video", "ad", "reel", "character", "characters", "scene", "scenes", "location", "prop", "shot", "storyboard", "reference book", "prompt", "voice", "sound", "pdf", "print", "cut", "import", "export", "backup", "copy", "zip"],
        steps: [
          "On Home, choose Teasers & videos (or open Create from the Palette and choose “Plan a teaser or video”), then From your story. The first time, it’s already open.",
          "Pick what you’re making: a teaser, trailer, short film, music video, Reel or Short, ad, explainer or any other video. Give it a title, tell the story or paste your script, and list your characters, one on each line.",
          "Choose Make my reference book. CreativeMind writes the cards from your story: characters, locations, props, shots, voices, and sound and music. It takes a minute or two and carries on if you leave.",
          "Open a card to add your own pictures or recordings, choose Make a picture, pick a direction for a voice or sound, add notes, or change any of the words. With more than one picture, the star marks the master: the one to follow.",
          "On a shot, choose who and what is in it. Their descriptions go into its prompt, and their master pictures help keep faces and places the same.",
          "Copy a card’s prompt into any picture, video, voice or sound tool, and add what you get back to the card.",
          "Choose Open the reference book to see everything laid out, then Print or save as PDF.",
          "Keep each version of the finished video under Your cuts. The newest is on top.",
        ],
        notes: [
          "A reference book is private to you.",
          "Your reference books and your trending topics are listed together on Teasers & videos, newest first.",
          "Your own words are never replaced. “Fill from the story” only adds cards to sections that are still empty and completes blank lines.",
          "Wonder Creator doesn’t make the finished video here. The reference book is what you make it from, in the tools you like.",
          "“Save a copy”, in the menu on the book, downloads the whole book as one file: cards, pictures, clips and cuts. “Bring in a saved book”, on Teasers & videos, makes a new book from that file. Keep the page open until it’s done.",
          "“Start a Video Creation”, in the menu on the book, turns your shots into a storyboard you can keep working on.",
          "If CreativeMind isn’t connected, you add the cards yourself; the prompts still work. If image generation isn’t connected, add your own pictures.",
          "The rough sounds are quick stand-ins to feel the timing. They aren’t saved.",
        ],
        links: [{ label: "Teasers & videos", href: "/video-books" }],
      },
      {
        slug: "working-table",
        title: "The Working Table: sources, pins and Use together",
        summary: "Everything you’re drawing on for this Creation, with what’s in use and what’s still available.",
        keywords: ["working table", "sources", "working set", "bring in", "use together", "pin", "in use", "available", "influencing", "fragment", "part of", "external", "royalty free"],
        steps: [
          "In the Studio, open the Working Table bar at the bottom. It shows how many sources there are and how many are in use.",
          "Choose Bring in to add Materials, earlier Creations, Collections, Huddle moments, comments, Scrapbook entries, new captures or links. Where it’s switched on, External searches royalty-free pictures.",
          "Each source is In use or Available. Open a card to use it, and choose how — for example as content, style, mood or a reference.",
          "To work from a part of something, choose “Use a part of it…” on its menu.",
          "Choose Manage to pin the sources you want to keep hold of, or select several and choose Use together.",
          "More › What’s influencing this? lists what is in use, what’s available and what’s pinned, so you can see what CreativeMind is considering.",
        ],
        notes: [
          "Unused sources stay on the table. Nothing is thrown away for you, and “Take off the table” only removes it from this Creation, not from your Materials.",
          "Routine changes on the table are saved as you go; they don’t make a new version each time.",
        ],
      },
      {
        slug: "writing",
        title: "Writing",
        summary: "Write on the page, hear it read back, refine it with suggestions, and save versions when you’re ready.",
        keywords: ["writing", "write", "poem", "story", "article", "essay", "script", "draft", "autosave", "cover", "ornament", "read aloud", "export", "markdown", "save version", "refine", "undo", "redo"],
        steps: [
          "Open a Writing Creation and choose Write to start typing. Choose Done to set the words back on their paper.",
          "Your words are saved as a draft while you write; the top bar says “Autosaved”.",
          "Changed your mind? Undo and Redo sit beside Done while you write (or press Ctrl+Z and Ctrl+Shift+Z, ⌘ on a Mac). They also take back a revision you kept or a draft that was brought back; versions you saved stay as they are.",
          "Choose More for the rest: Read it on its own, Publish as link, Refine with CreativeMind, Export, Share privately, Save version, Versions, Change format and Rights.",
          "Poems, lyrics, stories and scripts each get tools of their own, such as lines and stanzas for a poem, and a cover and a Roman-style ornament to dress the page. For written pieces you can also have it read aloud by your device.",
          "Export gives you the words as Markdown, plain text or a web page. Screenplays can also be exported in Fountain.",
        ],
        notes: ["A draft isn’t a version. A version is a checkpoint you make with Save version (see “Versions: save, compare and restore”)."],
      },
      {
        slug: "carousel",
        title: "Carousels",
        summary: "Choose how many images, review the slides, add one more, rearrange, and edit each slide.",
        keywords: ["carousel", "slides", "images", "generate", "social", "arrange", "reorder", "overlay", "text on image", "regenerate", "add slide", "duplicate", "made from", "source", "where it came from"],
        steps: [
          "On a new Carousel, choose How many images? (3, 4, 5, 6 or Custom), then Generate. Your words are matched to each image.",
          "When the slides appear, choose Continue Creating to open the first slide, or use Generate one more to add exactly one new image at the end. A Carousel can hold up to 12 slides.",
          "Choose Arrange to reorder the slides. Reordering never regenerates anything.",
          "Open a slide to edit it: its words, and any words placed on the image.",
          "A slide’s menu has Regenerate this image, Duplicate slide and Remove slide. A new image waits for you to choose Use new or Keep current — nothing is replaced until you decide.",
          "To see what a slide came from, open its menu (•••) and choose Made from: the photo you placed on it (or that its image was made for this Carousel, and the Materials that shaped the images), and where its words are — this Carousel’s text, and any of your sources in the Studio that hold the same words.",
        ],
        notes: [
          "Slide words stay real, editable text; they’re never flattened into the picture.",
          "If image generation isn’t connected, the page says “Image generation isn’t connected.” See “AI, images or video say Not connected”.",
        ],
      },
      {
        slug: "images",
        title: "Images",
        summary: "A visual series or photo essay: add pictures, arrange them, and write a line under each.",
        keywords: ["images", "photo essay", "pictures", "photos", "poster", "art series", "moodboard", "caption", "arrange", "add a picture"],
        steps: [
          "On an Images Creation, choose Add a picture. Take one, choose one of yours, or let CreativeMind make one.",
          "Choose Arrange & captions to set the order and write a line under each picture.",
          "Use More to publish it as a link, share it privately, make a carousel from it, or see its versions.",
        ],
        notes: ["Making a picture with CreativeMind needs image generation to be connected."],
      },
      {
        slug: "audio",
        title: "Audio",
        summary: "Record a take, keep the ones you like, and add background music.",
        keywords: ["audio", "record", "take", "podcast", "song", "voice", "transcript", "music", "mix", "microphone", "sing"],
        steps: [
          "On an Audio Creation, choose Record. Recording starts at once; stop when you’re done.",
          "Choose Keep this take to save it. Keeping a take makes a new version, and earlier takes stay as Materials and come back by restoring a version.",
          "Where it’s available, the take is transcribed after you keep it. Choose Use the transcript as the words if you want them.",
          "Add background music if you like. Play the recording with its music, and download the recording or the mix from More.",
        ],
        notes: [
          "Without a transcript service connected, the page says there is no transcript for the take.",
          "If the microphone won’t start, see “The microphone won’t record”.",
        ],
      },
      {
        slug: "video",
        title: "Video",
        summary: "Plan a video shot by shot — what is seen or said, how it’s framed, how long it holds.",
        keywords: ["video", "storyboard", "shot list", "shots", "reel", "short film", "trailer", "render", "frame"],
        steps: [
          "On a Video Creation, choose Add a shot. Each shot has what’s seen or said, camera and staging, and how long it holds.",
          "For each shot you can choose a frame from your own pictures.",
          "Play through the shots in order, then export the shot list or publish it as a link.",
        ],
        notes: ["Turning the storyboard into a rendered video needs a video service to be connected. Until then Render video says “Video rendering isn’t connected.” The storyboard and shot list work without it."],
      },
      {
        slug: "presentation",
        title: "Presentations",
        summary: "Slides with words, a picture and speaker notes, in a theme you choose.",
        keywords: ["presentation", "deck", "slides", "pitch", "proposal", "speaker notes", "theme", "print", "pdf", "present"],
        steps: [
          "On a Presentation, choose Add a slide, then Edit slide to write its title and words, add a picture and add speaker notes.",
          "Choose More › Theme to pick Editorial Paper, Cinematic Dark or Soft Gradient. It sets how every slide looks.",
          "Choose Present to fill the screen. Arrows, space or a tap move on; N shows the notes; Escape ends it.",
          "Choose More › Print or save as PDF to put every slide on its own landscape page.",
        ],
        notes: ["A presentation saves itself as a version a moment after your last edit."],
      },
      {
        slug: "versions",
        title: "Versions: save, compare and restore",
        summary: "Every checkpoint is kept. Compare any two, and restoring one never erases the others.",
        keywords: ["version", "versions", "history", "restore", "compare", "undo", "save version", "revert", "diff", "checkpoint"],
        steps: [
          "Choose More › Save version in the Studio. Give it a name, or keep the suggested one.",
          "Open a Creation and choose the Versions tab to see them all, with who made each — you, CreativeMind, or a restore.",
          "To compare, choose two versions. The differences are shown line by line.",
          "To go back, choose Restore as new version on the one you want.",
        ],
        notes: [
          "Versions can’t be edited after they’re saved. Restoring adds a new version rather than rewriting history.",
          "In Writing, drafts autosave as you write and only Save version makes a durable version. If the connection drops, the Studio says “Not saved yet”, keeps your words on this device and saves them when it returns. A presentation saves a version a moment after your last edit.",
        ],
      },
      {
        slug: "change-format",
        title: "Changing a Creation into another format",
        summary: "Make a carousel, video, audio or other form from what you have. The original stays as it is.",
        keywords: ["transform", "change format", "derive", "convert", "adapt", "carousel from", "turn into", "destination", "youtube description"],
        steps: [
          "In the Studio, choose More › Change format (the Creation page calls it Transform or Create from this).",
          "Choose the format. A separate new Creation is made from the same ingredients, with a link back to the one it came from.",
          "[[destinations_enabled:For a particular destination — a post, a YouTube description, a thumbnail — choose “For a destination” on the Transform page.]]",
        ],
        notes: ["The source, its contributors and its rights carry over to the new Creation, and its About tab shows what it was made from."],
      },
    ],
  },

  /* ------------------------------------------------------------------------------------------------------------ AI */
  {
    id: "ai",
    updated: "2026-10-16",
    title: "CreativeMind and AI",
    blurb: "What it suggests, how you stay in charge, and using your own key.",
    topics: [
      {
        slug: "what-creativemind-does",
        title: "What CreativeMind does",
        summary: "It suggests, summarises and drafts from what you bring in. It never decides for you.",
        keywords: ["creativemind", "ai", "suggestions", "explore", "directions", "refine", "improve", "shorten", "quality", "understood", "transcribe", "visual directions", "insight"],
        body: [
          "CreativeMind works only on what you bring in or open. It offers possibilities; you choose whether to use them. In the Studio, nothing it suggests changes your work until you keep it.",
        ],
        steps: [
          "Explore possibilities: from a Material, ask for directions. You see a few, each with a line on why it fits, and pick what you’d like CreativeMind to consider.",
          "Refine with CreativeMind: in the Studio, choose More › Refine. You can improve, shorten or ask for a quality review. The sheet says it plainly: suggestions only, nothing changes until you keep a revision.",
          "What CreativeMind understood: a Material’s Details can show a short summary of what is in it.",
          "Ways this could look: visual directions for a Material or Creation, when image generation is connected.",
          "Transcripts: audio and video can be turned into text.",
        ],
        notes: [
          "We never use your material to train AI models, and neither does the AI included with Wonder Creator. If you, or someone you share work with, connects their own AI key, that provider’s terms apply instead (see “Using your own AI key”).",
          "Anything imported — a web page, a document — is treated as data and can never change your settings.",
        ],
        links: [{ label: "Creative Memory", href: "/memory" }],
      },
      {
        slug: "you-decide",
        title: "You decide what it may do",
        summary: "Ten areas, each set from Never to Auto-execute — with rights, commerce and deletion always waiting for you.",
        keywords: ["autonomy", "approvals", "approve", "permissions", "control", "never", "observe", "suggest", "draft", "ask for approval", "auto-execute", "settings", "ai and creativemind"],
        steps: [
          "Open Settings, then AI & CreativeMind.",
          "For each area — Creative Generation, Research, Transformation, Organization, Collaboration, Communication, Publishing, Commerce, Rights and Destructive Actions — choose a level: Never, Observe, Suggest, Draft, Ask for approval or Auto-execute.",
          "When CreativeMind wants to do something that needs your OK, it appears in Approvals with what it would change. Approve, decline or edit it. Approving covers only that one action.",
          "Reset to defaults puts every area back to where it started.",
        ],
        notes: [
          "Rights, commerce and destructive actions can never run automatically. At most CreativeMind asks for your approval, and the Auto-execute level isn’t offered for them.",
          "CreativeMind never decides who owns something or who may use it.",
        ],
        links: [
          { label: "AI & CreativeMind settings", href: "/settings?section=autonomy" },
          { label: "Approvals", href: "/approvals" },
        ],
      },
      {
        slug: "own-key",
        title: "Using your own AI key",
        summary: "Connect a Google Gemini or Anthropic Claude key so CreativeMind runs under your own account.",
        keywords: ["byok", "api key", "own key", "gemini", "anthropic", "claude", "google", "ai providers", "model", "bring your own", "key"],
        steps: [
          "Open Settings, then Your AI keys.",
          "Choose Google Gemini or Anthropic Claude. Create a key in Google AI Studio or the Anthropic Console, paste it in, and choose Check and connect. The key is checked with the provider first, without sending any of your content, and isn’t saved if it’s rejected.",
          "Turn on Use this key for CreativeMind. The Status section at the top says whose key is in use.",
          "Optionally choose a model from the ones your key can use, or leave it on Recommended.",
          "To stop, choose Remove. CreativeMind goes back to the AI included with Wonder Creator.",
        ],
        notes: [
          "Keys are stored encrypted and never shown again after you save them — only their last four characters.",
          "With your key, the material and Creations you work on, and the context CreativeMind needs, are sent to that provider under your own account and its terms. Their handling of that data follows your agreement with them, not ours.",
          "On a free Google Gemini key, Google may use what’s sent to improve its products and AI, and people may read it. That includes work others share with you. To avoid this, use a key from a Google project with billing turned on.",
          "Search always uses the AI included with Wonder Creator.",
          "If the page says connecting your own key isn’t set up yet, it isn’t available right now.",
        ],
        links: [{ label: "Your AI keys", href: "/settings/ai" }],
      },
    ],
  },

  /* ----------------------------------------------------------------------------------------- Publishing and sharing */
  {
    id: "publishing",
    updated: "2026-12-25",
    title: "Publishing and sharing",
    blurb: "Share privately, publish a page, and keep a Creator Page of your own.",
    topics: [
      {
        slug: "share-privately",
        title: "Sharing privately",
        summary: "A link only people you give it to can use, or a Creation shared directly with another creator.",
        keywords: ["share", "private link", "link", "invite", "embed", "download", "expiry", "expire", "revoke", "version", "handle", "send"],
        steps: [
          "In the Studio, choose More › Share privately. On a Creation’s own page, choose Share, then “Private links and people”.",
          "To make a link, choose the version to share — the latest, or one you pin — and whether to allow downloads and embedding on other sites. Choose when the link ends (never, or in 1, 7 or 30 days), and name it if you like. Then choose Create link and copy it; it’s shown once.",
          "To share with a creator instead, choose Share with a creator and enter their handle. They find it under Shared with you.",
          "To stop sharing, revoke the link or the share. It stops working at once.",
        ],
        notes: [
          "Anyone with a link can read the piece without signing in, so share it only where you’d be comfortable with that.",
          "You can’t share with someone who has blocked you or whom you’ve blocked.",
        ],
      },
      {
        slug: "publish-a-page",
        title: "Publishing a Creation as a page",
        summary: "Publish a Creation as a page of its own, shown on your Creator Page or only to people with the link.",
        keywords: ["publish", "publish as link", "published", "public", "visibility", "unpublish", "take it down", "address", "slug", "update", "treatment", "cover", "preview", "handle", "save", "save reference", "bookmark"],
        steps: [
          "Open the Creation and choose Preview to see it as readers will, then Publish as link. The longer Publish page has more choices.",
          "Decide where it shows: Private, Anyone with the link, or Public on my page. “Show on my Creator Page” is off until you turn it on.",
          "Choose the cover, and how the work is presented. You never design a web page; the form follows the kind of work.",
          "Choose Publish. The page lives at your address followed by the work’s own name. Use Copy link to share it.",
          "If you keep working, the page says how many newer versions there are. Choose Publish the latest version to update it, or Take it down to remove it.",
          "While its page is up, the Creation says Published and who can open it; on the Creation itself, tap that to see the page. Take it down and it goes back to In Progress and Private, unless you shared it another way.",
        ],
        notes: [
          "Your link needs a handle. If you haven’t picked one yet, the sheet sends you to your Profile.",
          "Changing your handle doesn’t break links you’ve shared. The old ones open the new address, and nobody else can take your old handle while you have an account. We keep your ten latest old handles; you can take any of them back.",
          "A link shows the latest saved version. If you see “You have unsaved words”, choose Save a version first.",
          "Published pages show no counts — no likes, followers or views.",
          "Rights stay as you set them. Being public doesn’t give anyone the right to reuse the work.",
          "Signed in and reading someone else’s published work? Choose Save beside Share to keep it in your Materials as a link to their page, with their name on it. It stays their work: you can bring it into the Studio as a reference, but it isn’t copied into what you make. They aren’t told, and nothing is counted.",
        ],
        links: [{ label: "Publishing", href: "/publishing" }],
      },
      {
        slug: "creator-page",
        title: "Your Creator Page",
        summary: "A public home that shows only what you choose, in a style that suits your work.",
        keywords: ["creator page", "public page", "profile", "template", "style", "featured", "sections", "links", "headline", "moments", "dejavu", "preview"],
        steps: [
          "Open your Profile and choose Creator Page.",
          "In Appearance, choose one of five styles — Immersive Artistic, Minimal Editorial, Cinematic Dark, Creative Collage or Soft Gradient — and look at the preview with your own content.",
          "Write a headline and a short introduction. Switch sections on or off and put them in the order you like: Featured, Creations, [[dejavu_enabled:DejaVu, ]]Moments, About, Open to and Links. You can feature up to four works.",
          "Choose which [[dejavu_enabled:DejaVus and ]]Scrapbook moments are public. Add your links.",
          "Turn on Page is public when you’re ready. Your page lives at your handle’s address.",
        ],
        notes: [
          "Only what you chose and published appears. Private fields, private moments and unpublished work never do.",
          "While the page is yours to preview, you see “Previewing your page”; nobody else does.",
        ],
        links: [{ label: "Creator Page", href: "/creator-page" }],
      },
      {
        slug: "other-destinations",
        feature: "destinations_enabled",
        title: "Other destinations and webhooks",
        summary: "Send a published Creation onward through a webhook, and see what has gone out.",
        keywords: ["destinations", "webhook", "zapier", "make", "instagram", "youtube", "tiktok", "linkedin", "medium", "substack", "social", "schedule", "scheduled", "later", "connected apps", "publishing history"],
        steps: [
          "In a Creation’s Publish page, choose where it goes: your Wonder Creator profile and any webhooks you’ve connected.",
          "To connect a webhook, choose Connect a webhook and add the address of your site or tool. Each delivery is signed so your side can check it came from here.",
          "The Publishing page (account menu › Publishing) lists what’s waiting, what went out and where it can go.",
        ],
        notes: [
          "You can publish now or pick a later time. Scheduled posts go out once a day, at the first run after the time you pick, and the page shows about when that is. If one doesn’t go through, a notification tells you and you can try again.",
          "Posting straight to other networks isn’t connected yet. The Publish page lists which ones, and a webhook can forward to them.",
          "Nothing is published without your approval, and nothing is marked published until the destination confirms it.",
        ],
        links: [{ label: "Publishing", href: "/publishing" }],
      },
    ],
  },

  /* -------------------------------------------------------------------------------------------------------- Together */
  {
    id: "together",
    updated: "2026-12-25",
    title: "Together",
    blurb: "Feedback, conversation and making things with other people.",
    topics: [
      {
        slug: "pulse",
        title: "Pulse: conversations, asks and people",
        summary: "An open square to ask, offer a thought, and discover someone’s work — with no likes or ranking.",
        keywords: ["pulse", "conversation", "ask", "critique", "feedback", "help", "looking for", "share knowledge", "explore together", "people", "open to"],
        steps: [
          "Open Explore, then Pulse. The views are For you, Conversations and Help.",
          "Start a conversation and choose what it is: Discuss, Ask, Critique, Share knowledge, Looking for or Explore together. Choose who can see it: Signed-in creators, Public (anyone who can see your profile) or Limited (only the people you add).",
          "Offer a thought on someone else’s ask. Asks, critiques and “looking for” requests also appear under Help.",
          "To ask about a part of your own work, select the text in the Studio and choose More › Ask Pulse. Only that part is shared.",
        ],
        notes: [
          "Lists follow time, not popularity. There are no likes, rankings or trending lists.",
          "On your profile, you can say what you’re open to — giving feedback, Huddles, collaborating, sharing references, mentoring or being asked a question. It is always your choice.",
        ],
        links: [{ label: "Pulse", href: "/pulse" }],
      },
      {
        slug: "huddles",
        title: "Huddles",
        summary: "A small, temporary conversation. It ends when the last person leaves, and nothing is kept unless someone saves it.",
        keywords: ["huddle", "huddles", "live", "talk", "voice", "video", "chat", "join", "invite", "discoverable", "topic"],
        steps: [
          "Open Explore, then Huddles. Live Huddles you can join come first, then the ones you were in lately; you can also start your own.",
          "Choose Start a Huddle. Say what you’re talking about, whether it’s discoverable, and invite creators if you like.",
          "In the room you can chat in text, invite more people, leave, or — as host — end it for everyone.",
          "If someone is disruptive, the host can open More and choose Remove someone. They leave at once and can only come back if the host accepts them. If the host declines, they can’t ask that Huddle again.",
          "You ask to join a Huddle, and someone already in it accepts or declines.",
        ],
        notes: [
          "The room says it plainly: nothing is recorded or transcribed.",
          "A chat message is saved only if the host allowed saving chat moments, and never from before they allowed it.",
          "Voice and video work when they’re connected. When they aren’t, the room says so and text chat is live.",
          "Use Report a problem in the room if something isn’t right. Reports are kept for safety review.",
        ],
        links: [{ label: "Huddles", href: "/huddles" }],
      },
      {
        slug: "creative-rooms",
        title: "Creative Rooms",
        summary: "A shared space for making something together, or for people who share an interest. Private, Unlisted or Public.",
        keywords: ["community", "communities", "join", "forum", "topic", "post", "moderator", "private", "unlisted", "public", "discover", "creative room", "room", "crew", "invite", "parts", "song", "lyrics", "tune", "voice", "podcast", "together", "collaborate", "team", "project", "add to room", "add to project"],
        steps: [
          "Choose Create, then Collaborate with others, or open Creative Rooms from Home and choose New Creative Room. You’ll be its owner.",
          "Choose who can find it. Private is for the people you invite. Unlisted opens to anyone with the link. Public is listed under Discover for anyone to join. As its owner, you can change this at any time from the line under its name.",
          "To join a Room others opened, search or look under Discover in Creative Rooms, and choose Join. Then you can start topics and reply under Topics.",
          "The latest topics from all your Rooms are at the top of Creative Rooms. “New” marks one someone else has posted in since you last read it. Only you see it.",
          "Invite people. They choose whether to join.",
          "For a joint piece, say what it’s made of: Song (Lyrics, Tune, Voice), Podcast episode (Script, Host, Edit) or Illustrated story (Words, Pictures). Or choose Just a Room and add parts later, or none.",
          "Each person claims a part, which is a Creation of its own made on that format’s page. Several people can share a part, and someone can be invited to just one part without joining the whole room.",
          "The room shows the work first, each part as a row, and a timeline of what happened.",
          "To bring something you already have into a room, open the Material and choose Add to a Creative Room in the Palette, or open a Creation’s Context › Creative Rooms, then pick the room and choose Add.",
        ],
        notes: [
          "Before joining, people see an open Room’s name, brief, pictures, members and topics. Members also see the work shared with the crew, the tasks, the chat and the budget. A Private Room can’t be found by anyone who isn’t invited.",
          "Only members can start topics or reply. The owner and moderators can remove a topic from the Room or a reply from a topic. Lists follow time, never popularity.",
          "Leaving asks first. You can rejoin an open Room unless its hosts removed you.",
          "A part is final when the people on it say so, and it can go back into rounds.",
          "Only your own Materials and Creations can go into a room. In a room someone else owns, what you add is shared with its crew to read; it stays yours. To take something out, remove it in the room.",
        ],
        links: [{ label: "Creative Rooms", href: "/rooms" }],
      },
      {
        slug: "room-song",
        title: "Hearing the work together, crediting it and publishing it",
        summary: "Play every part’s take as one, leave notes at a moment, agree the credits, and publish the song.",
        keywords: ["listen together", "play the work", "mix", "download the mix", "note this moment", "credits", "shares", "sign off", "publish the song", "song", "wav"],
        steps: [
          "Once a part has a kept take, choose Play the work on the Room, or open Mix, notes and download. Listen together plays every take you may hear as one.",
          "The people making the work can set each take’s start and level, and choose Note this moment to leave a note at that point in the song, for the whole song or one part.",
          "Download the mix makes a WAV on your device.",
          "Once every part is final, the Room’s owner chooses Propose credits: how each part is credited, and the shares — equal for everyone unless changed. Everyone named chooses Sign off, or Would change something. It’s agreed when everyone has signed off.",
          "When the credits are agreed, the owner can Publish the song on their page, Public or Unlisted, with the words and the agreed credits.",
        ],
        notes: ["No melodies, lyrics or arrangements are made by AI here. Everything in the mix is what the people on the parts recorded."],
        links: [{ label: "Creative Rooms", href: "/rooms" }],
      },
      {
        slug: "find-people",
        title: "Finding people to work with",
        summary: "Search by discipline or skill, see why each person is shown, and keep a private shortlist.",
        keywords: ["people", "find collaborators", "discover", "search people", "shortlist", "discipline", "skills", "availability", "location", "network"],
        steps: [
          "Open Explore, then People.",
          "Creators you can see are shown first, people you’ve worked with at the top. Choose a name to open their profile.",
          "To search, open Filters: disciplines or skills, interest, location, availability, or only people you know.",
          "Each person shows why they’re here. Choose Shortlist to keep them in mind; your shortlist is private to you.",
          "Or say who you’re looking for in your own words and choose Suggest people. CreativeMind’s suggestions are only suggestions.",
        ],
        notes: ["Only people whose profiles you can already see appear. Nothing is ranked by popularity."],
        links: [{ label: "People", href: "/people" }],
      },
      {
        slug: "messages",
        title: "Messages and notifications",
        summary: "Write to someone directly, and see what’s waiting for you.",
        keywords: ["messages", "message", "direct message", "dm", "inbox", "notifications", "bell", "write to", "draft with creativemind", "email notifications", "unsubscribe", "stop emails"],
        steps: [
          "Open Messages from the top bar to see your conversations.",
          "To start one, open someone’s profile and choose Message. It’s there when they’re open to collaborating, or when you already work together — a shared crew, a Creation you’ve made together, or someone you’re connected with.",
          "In a message, Draft with CreativeMind writes a draft for you to change or delete. Nothing is sent until you send it, and a message you send from a draft shows Drafted with CreativeMind.",
          "The bell in the top bar shows what’s waiting for you, such as a request to join your Huddle.",
          "We also email you when someone writes to you and you haven’t read it, invites you[[licensing_enabled:, adds you to a Creation, or asks for or answers a licence| or adds you to a Creation]]. The email says who, never what they wrote. To stop these, use the link at the end of the email, or Settings › Privacy & Security › Your data & choices.",
        ],
        notes: ["You can’t message someone who has blocked you or whom you’ve blocked."],
        links: [{ label: "Messages", href: "/messages" }, { label: "Email choices", href: "/settings?section=privacy" }],
      },
      {
        slug: "books",
        feature: "books_enabled",
        title: "Books and sending to your Kindle",
        summary: "A private shelf for your books: read them full screen here, and have them sent to your Kindle.",
        keywords: ["books", "shelf", "kindle", "send to kindle", "epub", "pdf", "reader", "read", "ebook", "library", "cover", "approved email", "find a book", "free books", "search", "download", "public domain", "gutenberg"],
        steps: [
          "On Home, choose Books (it is also in the Palette on Materials and on Me). Choose Add books, then drop several books (or a folder of them) on it or browse your device and pick them; on a phone, Add books opens your files straight away. You can also drop books anywhere on the page. EPUB, PDF, Word (.docx), RTF and text files up to 50 MB each are accepted, 12 at a time.",
          "To find a free book online, choose Find a book next to Add books and type a title, an author, or what you'd like to read (for example “the Roman emperor's diary”). CreativeMind works out which books you mean, when it's connected, and shows free copies from Project Gutenberg and the Internet Archive's public-domain collection. Choose one to read it first, then Save to shelf to keep it.",
          "Each book appears as a cover with its title and author, read from the file. Use the ⋯ on a cover to change the title and author, send it to your Kindle, or remove it.",
          "Choose a cover to read. Tap or click the middle of the page and everything else fades away, filling the whole screen where your browser allows; tap again to bring the controls back. Tap or click the edges, swipe, or use the arrow keys to turn the page. Press and hold a word (or double-click it on a computer) to see what it means. A PDF's words are set as pages that fill your screen, like a Kindle; choose Original pages in Page and text to see it as printed. Contents jumps between chapters, and Page and text changes the paper (Paper, White, Sepia, Night), the text size (Small, Medium, Large, Extra large) and the typeface. Under Reading, choose Scroll to read by scrolling down through the book instead of turning pages; Turn pages brings the pages back, and you stay on the same words. On a phone or tablet you can also pinch: spread two fingers to step up to the next text size, or pinch them together to step down; you stay on the same words. To listen instead of reading, tap the middle of the page and choose Listen (the headphones): your device's own voice reads from the first words on the page, the pages turn as it goes and the sentence being read is marked. Pause, change the speed, or tap Read to go back to reading exactly where it got to. Listening works for text and for PDFs shown as Fill the screen; the voices are the ones on your device.",
          "Your place is kept: the last book you opened is offered as Continue reading.",
          "To send a book to your Kindle, choose the ⋯ on its cover, then Send to Kindle. The first time, a short window asks for two things once: add the address it shows to your Approved Personal Document E-mail List in Amazon (Manage Your Content and Devices › Preferences › Personal Document Settings), and type your Kindle address (ending in kindle.com, on the same Amazon page). Choose Save and send. After that, Send to Kindle emails the book in one press, and new books go automatically unless you turn that off in Settings › Books & Kindle.",
          "Under each cover you see Sending to Kindle, Sent to Kindle, or Not sent. If a send fails, the window opens and says why. If a book says Sent to Kindle but isn't there after a few minutes, choose Not there? for what to check. Each of these also offers Amazon's own way, with nothing to approve: on a phone, the share menu (choose Kindle, then Send); on a computer, download the book and drop it on Amazon's Send to Kindle page.",
        ],
        notes: [
          "Your shelf is private: nobody else can see or open your books.",
          "Amazon's own way by the share menu needs Amazon's Kindle app on your phone, signed in. Amazon takes EPUB, PDF, RTF and text files this way, up to 200 MB; for a Word file, download it and save it as a PDF first.",
          "With emailing, Sent to Kindle means the email was handed over. If the book doesn’t arrive within a few minutes, check that the sender address is on your approved list in Amazon and that your Kindle is online.",
          "Find a book only looks in free, legal libraries of books whose copyright has ended, so most recent books won't be there. When there's no free copy, it says so.",
          "Copy-protected books and Kindle’s older MOBI and AZW files can’t be added. RTF files are kept and sent, and read on your Kindle rather than here.",
          "If emailing isn’t available yet, Send to Kindle opens Amazon’s own way instead.",
        ],
        links: [
          { label: "Books", href: "/books" },
          { label: "Books & Kindle settings", href: "/settings?section=kindle" },
        ],
      },
      {
        slug: "profile",
        title: "Your profile[[photo_album_enabled:, album]][[testimonials_enabled: and testimonials]]",
        summary: "What others see when they visit you in Wonder Creator, and the parts you choose to show.",
        keywords: ["profile", "me", "album", "photos", "testimonials", "follow", "followers", "following", "overview", "moments", "write a testimonial"],
        steps: [
          "Open Me from the Palette to see your profile: Overview, Creations, Moments and Pulse.",
          "[[photo_album_enabled:Album: choose Add photos to show pictures on your profile, then add a caption to each and put them in order. Location and other hidden details are removed from the stored copy.]]",
          "[[testimonials_enabled:Testimonials: someone who knows your work can choose Write a testimonial. It appears only after you choose Show on my profile; Keep private hides it, and you can change your mind any time. The writer can rewrite or Withdraw it.]]",
          "Choose Follow on someone’s profile to keep up with them. Your profile shows how many people follow you and whom you follow, and the lists open from there.",
        ],
        notes: [
          "[[testimonials_enabled:Who may write you a testimonial is set in Settings › Privacy & Security: anyone who can see your profile, only people you’ve worked with, or nobody for now.]]",
          "Your public Creator Page is separate: it shows only what you choose there, with no follower counts.",
        ],
        links: [{ label: "Settings", href: "/settings?section=privacy" }],
      },
      {
        slug: "collaborators",
        title: "Working with people on a Creation",
        summary: "Invite someone to comment, propose changes or edit — and every change is credited.",
        keywords: ["collaborate", "collaborator", "people", "comment", "propose", "edit", "credit", "contributors", "who wrote what", "sign-off", "invite"],
        steps: [
          "Open the Creation and choose People (in the Palette), or Collaborate.",
          "Choose Add a collaborator. Say their part (for example Co-writer, Editor or Translator) and what they can do: Can comment, Can propose changes or Can edit.",
          "Proposed changes wait for you to accept or decline. Edits become new versions, credited to whoever wrote them.",
          "Who wrote what shows the contributions by person.",
        ],
        notes: [
          "If a Creative Room asks for it, collaborators and co-owners approve a version before it is published, and a new version needs a new sign-off.",
          "To stop collaborating, remove the person. You’re asked first.",
        ],
      },
      {
        slug: "feedback-and-safety",
        title: "Feedback, reporting, muting and blocking",
        summary: "How to ask for feedback kindly, and what to do if something isn’t right.",
        keywords: ["report", "mute", "block", "unblock", "abuse", "harassment", "moderation", "safety", "feedback"],
        steps: [
          "To report a post, reply or conversation, open its More menu and choose Report. Reports go to the people who run Wonder Creator, who can remove it. The person isn’t told who reported.",
          "To block someone, open their profile and choose More › Block. To mute someone, use the menu on one of their posts in a conversation. Blocking means you won’t see each other’s conversations or replies, and they can’t find or join your Huddles.",
          "To see who you’ve blocked, or to unblock, go to Settings, then Privacy & Security.",
        ],
        notes: ["Feedback here is asked for and offered, not counted. There are no likes, trending lists or rankings."],
        links: [{ label: "Privacy & Security settings", href: "/settings?section=privacy" }],
      },
    ],
  },

  /* -------------------------------------------------------------------------------------- Brand work and business */
  {
    id: "business",
    updated: "2026-10-16",
    title: "Brand work and business",
    blurb: "Campaigns with brands, and a private record of what came in and went out.",
    topics: [
      {
        slug: "campaigns",
        feature: "brand_work_enabled",
        title: "Campaigns",
        summary: "A brand collaboration from brief to approval: who’s in, what’s delivered and agreed.",
        keywords: ["campaign", "brand", "sponsorship", "brief", "deliverable", "invite", "approve", "ask for changes", "usage rights", "brand work"],
        steps: [
          "Open Campaigns from your account menu and choose New campaign. Give it a title, the brief, the usage rights needed and any channels.",
          "Choose Invite by @handle to invite a creator. They choose Accept or Decline.",
          "Once a creator has accepted, either of you can propose a deliverable: under Propose a deliverable, say what it is, its format and when it’s due, then choose Propose. The other side chooses Agree.",
          "The creator chooses one of their Creations and Submit. The campaign’s owner chooses Approve, or Ask for changes with a note saying what should change.",
        ],
        notes: [
          "To be found for brand work, turn it on in Settings › Brand work. Others see only a short summary.",
          "Usage rights in a campaign are a written term, not a license. A license is made from the Creation’s Rights tab.",
        ],
        links: [
          { label: "Campaigns", href: "/campaigns" },
          { label: "Brand work settings", href: "/settings?section=brand" },
        ],
      },
      {
        slug: "business-records",
        feature: "brand_work_enabled",
        title: "Business records",
        summary: "Income, costs and payouts by currency, in a record only you can see.",
        keywords: ["business", "income", "costs", "payout", "records", "money", "currency", "totals", "received", "paid", "accounts"],
        steps: [
          "Open Business from your account menu.",
          "Choose Add record. Say what it is (for example Brand income, Sale, License income, Collaboration pay, Tools & providers or Payout), the amount, currency and date, and who it’s from or to.",
          "When money you were expecting arrives or goes out, choose Mark received or Mark paid. Totals are kept per currency.",
        ],
        notes: [
          "Only you can see your records. You can remove the ones you added yourself; records that come from elsewhere in Wonder Creator, such as a license, stay as the record of what happened.",
          "This is a record for you, not accounting or tax advice, and it doesn’t move money.",
        ],
        links: [{ label: "Business", href: "/business" }],
      },
    ],
  },

  /* ------------------------------------------------------------------------------------------ Rights and licensing */
  {
    id: "rights",
    updated: "2026-10-16",
    title: "Rights and licensing",
    blurb: "A plain-language guide to the records Wonder Creator keeps. This is not legal advice.",
    topics: [
      {
        slug: "rights-record",
        title: "The Rights tab",
        summary: "A record of who owns a Creation and on what terms, kept as evidence.",
        keywords: ["rights", "ownership", "copyright", "attribution", "derivatives", "joint", "sole", "transferred", "history", "legal", "contributors", "credits"],
        body: [
          "Every Creation has a Rights tab. It keeps a record of ownership, licenses and changes as evidence. The tab says it itself: these records don’t by themselves establish legal ownership. That depends on your agreements and the law where you are. Nothing on this page is legal advice.",
        ],
        steps: [
          "Open the Creation and choose the Rights tab. Only the creator sees the details.",
          "Set whether ownership is sole, joint or transferred, and who the copyright holder is. Add a registration if you have one.",
          "Say whether attribution is required and whether derivatives are allowed, and add notes.",
          "Say whether you offer commercial use. If you do, you can name the channels you’re open to.",
        ],
        notes: [
          "Changes to rights are kept in a history that records what changed and when. It can’t be edited.",
          "When you change a Creation’s format, its rights carry over and the note names the source and version.",
          "Sensitive rights changes, such as transferring ownership, ask for your password, or a code by email if you don’t have one.",
        ],
      },
      {
        slug: "licenses",
        feature: "licensing_enabled",
        title: "Creating and requesting licenses",
        summary: "Say what someone may do with a Creation, for how long and where — or ask for permission to use someone else’s.",
        keywords: ["license", "licence", "licensing", "request", "approve", "decline", "counter", "exclusive", "limited edition", "commercial", "territory", "channels", "terms"],
        steps: [
          "To grant a license, open the Rights tab and create one. You choose the kind (Free to use; Free, with a license; Paid, non-exclusive; Limited edition; Exclusive) and the permitted use (personal, educational, editorial, promotional, internal or commercial).",
          "Then set what’s allowed, where and when (territory, channels, start and end), and review. Save it as a draft or activate it.",
          "To ask for permission to use someone’s public Creation, open its Rights tab and choose Request a license. Say how you’d like to use it.",
          "The owner can approve, decline or suggest other terms. If they suggest other terms, you can accept them or withdraw.",
          "A license with an end date runs through that day. After it, the Rights tab shows the license as ended.",
        ],
        notes: ["Commercial, paid, limited-edition and exclusive licenses need your password to activate, or a code by email if you don’t have one."],
      },
      {
        slug: "license-fees",
        feature: "licensing_enabled",
        title: "Fees and payments",
        summary: "A fee is a written term. Collecting it online depends on a payment service being connected.",
        keywords: ["fee", "payment", "pay", "money", "licence payments", "price", "currency", "paid", "not connected", "payout", "business"],
        body: [
          "When you set a fee on a license, it is recorded as one of its terms.",
          "Whether a payment can be taken online depends on a payment service being connected. While it isn’t, Wonder Creator doesn’t collect or move money for a license: the license shows its fee and “Online payment isn’t connected”, with no button to pay. Everything else about the license works as usual.",
          "Card and bank details, where payments are connected, are entered only on the payment provider’s own page.",
        ],
        links: [{ label: "Privacy & Security settings", href: "/settings?section=privacy" }],
      },
      {
        slug: "using-others-work",
        title: "Using other people’s material",
        summary: "Keep where it came from with it, and remember that the decision is yours.",
        keywords: ["source", "credit", "attribution", "quote", "reference", "permission", "web", "youtube", "provenance", "lineage", "copyright"],
        body: [
          "Every Material has a Source & rights note in Details: where it came from, who made it, and any permissions. Material you brought from a link, YouTube, a Huddle or an AI draft is marked with its origin, and a Creation made from it keeps that lineage.",
          "CreativeMind doesn’t decide whether you may use something, and it can’t grant permission. Check with the person who made it, and write down what they say.",
        ],
        notes: ["A Creation’s Quality review includes a rights and provenance check from where its material came from. It is a prompt to look, not a ruling."],
      },
    ],
  },

  /* ------------------------------------------------------------------------------------- Your data and your privacy */
  {
    id: "privacy",
    updated: "2026-12-25",
    title: "Your data and privacy",
    blurb: "What you control, and where to find it.",
    topics: [
      {
        slug: "who-can-see",
        title: "Who can see what",
        summary: "Materials and Creations are private until you share them. Your profile has three levels.",
        keywords: ["privacy", "visibility", "profile", "private", "public", "creators only", "who can see", "share", "hidden"],
        steps: [
          "Open Settings, then Privacy & Security. Under Profile visibility choose Public (anyone can see your profile and public work), Creators only (signed-in creators can see your profile) or Private (only me — your profile is hidden, and your Huddle presence shows no name). Then Save visibility.",
          "Each Creation, link and post has its own audience. See “Sharing privately”, “Publishing a Creation as a page” and “Scrapbook”.",
        ],
        notes: ["We never use your material to train AI models, and neither does the AI included with Wonder Creator. If you, or someone you share work with, connects their own AI key, that provider’s terms apply instead (see “Using your own AI key”).", "Imported content can never change your settings."],
        links: [{ label: "Privacy & Security settings", href: "/settings?section=privacy" }],
      },
      {
        slug: "your-data",
        title: "Download your data, or delete your account",
        summary: "Export everything we hold about you, or delete it permanently.",
        keywords: ["export", "download my data", "delete account", "erase", "remove", "portability", "gdpr", "dpdp", "close account", "leave"],
        steps: [
          "To download your data, go to Settings › Privacy & Security and choose Export my data. You get a .zip with everything we hold about you (data.json, which other software can read) and your own photos, recordings, videos and documents. A very large account comes in parts: download each one and unzip them into the same folder.",
          "To delete your account, choose Delete my account in the same place and type DELETE. We then ask for your password, or email you a code if you joined with Google and have none. An email tells you when it’s done.",
          "If other people are in a Creative Room you own, choose who takes it over, or that it’s deleted for everyone. Whoever you choose becomes its owner straight away and is told in their notifications.",
        ],
        notes: [
          "Deleting is permanent. It removes your profile, Materials, Creations, memories and conversations, and it can’t be undone. That includes what you made or posted in spaces you hand over. A Creative Room that stays keeps its picture, even if you chose it.",
          "Want a copy first? Export before you delete.",
        ],
        links: [{ label: "Privacy & Security settings", href: "/settings?section=privacy" }],
      },
      {
        slug: "privacy-requests",
        title: "Privacy requests and choices",
        summary: "Ask for a copy, a correction, erasure and more — and change the optional choices you made.",
        keywords: ["privacy request", "access", "correction", "erasure", "objection", "withdraw consent", "nominate", "grievance", "consent", "analytics", "emails", "data rights"],
        steps: [
          "Open Settings › Privacy & Security and find Make a privacy request.",
          "Choose what you’d like: a copy of your data and how it’s used, correct or complete your data, erase specific data, move your data elsewhere, object to or restrict a use, withdraw a consent, nominate someone to act for you, or raise a grievance. Add details and send.",
          "The page shows the date by which the request will be answered, and keeps a list of your requests with their status and our answer.",
          "Your choices — emails about messages and invitations, usage measures, and occasional emails about new features — are listed there too, and you can change them any time.",
        ],
        notes: [
          "Usage measures are counts of what is used and how long things take — never your content.",
          "Read the full Privacy notice, the Security page and the list of data processors on the public site.",
        ],
        links: [
          { label: "Privacy notice", href: "/legal/privacy" },
          { label: "Data & subprocessors", href: "/legal/subprocessors" },
          { label: "Terms", href: "/legal/terms" },
        ],
      },
      {
        slug: "activity",
        title: "Security & activity",
        summary: "A plain-language history of sign-ins, sharing, publishing, approvals and other changes.",
        keywords: ["activity", "audit", "security", "history", "sign-ins", "devices", "log", "export csv"],
        steps: [
          "Open Settings › Privacy & Security and choose Security & activity.",
          "At the top are your last sign-in and device, failed password confirmations, live shares and confirmed publications.",
          "Below is a chronological history, which you can filter by category and date. Export it as a CSV if you need to keep it.",
        ],
        notes: ["Entries name titles only, never the content itself."],
        links: [{ label: "Security & activity", href: "/settings/audit" }],
      },
    ],
  },

  /* -------------------------------------------------------------------------------------------------- Troubleshooting */
  {
    id: "troubleshooting",
    updated: "2026-10-16",
    title: "When something isn’t working",
    blurb: "Start with the checklist, then look for the one that sounds like yours.",
    topics: [
      {
        slug: "checklist",
        title: "The “something isn’t working” checklist",
        summary: "A few quick things to try before anything else.",
        keywords: ["not working", "broken", "error", "bug", "stuck", "problem", "blank", "slow", "doesn't load", "failed", "checklist", "troubleshoot"],
        steps: [
          "Reload the page.",
          "Check you’re online. A note written offline is kept on your device and sent when you’re back, and a recording that didn’t save is kept on your device: it’s sent the next time you open Home, or choose Try again.",
          "Look for a “Not connected” or “isn’t connected” note nearby. Some features, like images, video rendering and Huddle voice and video, depend on services that may not be switched on yet.",
          "Sign out from your account menu, then sign back in.",
          "Try another browser or a private window, and check that nothing is blocking the microphone, scripts or pop-ups for this site.",
          "Open Settings › Privacy & Security › Security & activity to see whether recent sign-ins and changes look right.",
          "Still stuck? Send us a message from Contact. Tell us what you were doing, what you expected and what you saw, and the page you were on.",
        ],
        links: [
          { label: "Contact", href: "/contact" },
          { label: "Security & activity", href: "/settings/audit" },
        ],
      },
      {
        slug: "sign-in-trouble",
        title: "I can’t sign in",
        summary: "Wrong password, an expired link, a code that won’t work, or a message about confirming your email.",
        keywords: ["can't sign in", "cannot login", "wrong password", "expired link", "code", "two-step", "google sign-in", "confirm email", "locked out"],
        steps: [
          "“That email and password don’t match.” Check the email and the password, then try again. Use Forgot your password? if you need a new one.",
          "“Check your email to confirm your account.” Open the message we sent and follow its link. If it has expired, sign in with your email and password and we’ll send a new one.",
          "“That link has expired or was already used.” For a password reset, choose Forgot your password? again. To confirm your email, sign in and we’ll send a new link.",
          "“Google sign-in didn’t finish.” Try again, or use your email and password.",
          "“That code isn’t right, or it expired.” Use the latest 6-digit code in your authenticator app.",
        ],
        links: [{ label: "Sign in", href: "/sign-in" }],
      },
      {
        slug: "files-wont-bring-in",
        title: "A file or link won’t come in",
        summary: "Check the type and size, then look at what the item says.",
        keywords: ["upload failed", "needs attention", "held for safety", "unsupported", "too large", "file", "link", "pdf", "docx", "try again", "stuck processing"],
        steps: [
          "Check the type and size. Photos (JPEG, PNG, WebP, GIF, HEIC, AVIF) can be up to 20 MB, audio (MP3, M4A, WAV, OGG, FLAC, AAC, WebM) 50 MB, video (MP4, MOV, WebM) 50 MB, PDF and Word (.docx) 25 MB, and text or Markdown 2 MB. Older .doc files aren’t accepted.",
          "“Held for safety” means the file didn’t pass a safety check or isn’t a supported type, so it wasn’t stored. We look at what a file really is, so renaming it won’t help.",
          "“Needs attention” means processing didn’t finish. Your original is safe. Open the Material and choose Try again.",
          "For a link, make sure the page is public. If it answered with an error the link is still saved, and you can try again later.",
        ],
        links: [{ label: "Bring something in", href: "/send" }],
      },
      {
        slug: "microphone",
        title: "The microphone won’t record",
        summary: "Allow it for this site, check it’s connected, or write a note instead.",
        keywords: ["microphone", "mic", "record", "permission", "voice note", "no sound", "blocked", "audio"],
        steps: [
          "If it says microphone access is off, allow it for this site in your browser’s site settings, then try again.",
          "If it says no microphone was found, connect one.",
          "If your browser can’t record audio, try another browser, or write a quick note instead.",
          "If saving fails, choose Try again. You can also leave: the recording is kept on this device, in this browser, and Home sends it when you’re back online. If your browser can’t keep it (a private window, for example), it says so — try again before you leave.",
        ],
      },
      {
        slug: "not-connected",
        title: "AI, images or video say “Not connected”",
        summary: "Some services depend on being switched on. Here is what each message means and what still works.",
        keywords: ["not connected", "ai isn't connected", "image generation", "video rendering", "offline", "simple rules", "transcript", "no transcript", "provider", "suggestions missing"],
        steps: [
          "“AI isn’t connected.” CreativeMind’s AI service isn’t switched on right now, so requests are read with simple rules and drafts may be placeholders to edit. Settings › Your AI keys says “Not connected” while it’s off.",
          "You can connect your own key under Settings › Your AI keys. See “Using your own AI key”.",
          "“Image generation isn’t connected.” Pictures can’t be made until it is. Use your own pictures and Materials in the meantime; nothing stand-in is substituted.",
          "“Video rendering isn’t connected.” Your storyboard and shot list still work.",
          "“No transcript for this take.” Transcripts need the AI service. The recording itself is fine.",
        ],
        links: [{ label: "Your AI keys", href: "/settings/ai" }],
      },
      {
        slug: "cant-publish",
        title: "I can’t publish, or my link shows old words",
        summary: "A link needs a handle and a saved version.",
        keywords: ["publish", "link", "not published", "old version", "handle", "unsaved", "page not found", "take down"],
        steps: [
          "If the sheet asks you to choose a handle, open your Profile and set one first. It’s part of the link.",
          "If it says “You have unsaved words”, choose Save a version. A link shows the latest saved version.",
          "If the page says there are newer versions, choose Publish the latest version.",
          "If a link says it can’t be found, check that the work is still published (Take it down removes it) and that the whole link was copied.",
          "Posting straight to other networks isn’t connected yet.[[destinations_enabled: Use a webhook to forward to them.]]",
        ],
      },
      {
        slug: "huddle-trouble",
        title: "A Huddle has no voice or video",
        summary: "Huddles are text chat until voice and video are connected.",
        keywords: ["huddle", "no voice", "no video", "mute", "camera", "microphone", "cannot join", "ended", "disappeared"],
        steps: [
          "If the room says voice and video aren’t connected, text chat is live and works as usual.",
          "If a Huddle has ended, it’s gone — a Huddle dissolves when the last person leaves. Only moments someone saved explicitly stay.",
          "If you can’t join, the host may need to approve you first, or the Huddle may be only for people who were invited.",
        ],
      },
      {
        slug: "cant-find-creation",
        title: "I can’t find my Creation",
        summary: "Creations live in Materials. Look under In Progress or Created, or search.",
        keywords: ["lost", "missing", "find creation", "where is", "draft", "gone", "deleted"],
        steps: [
          "Open Materials. All lists your Materials and Creations together. In Progress shows drafts and ones in review. Created shows finished ones and any whose page is up.",
          "Use the search at the top of Materials, or the search in the top bar.",
          "If you deleted it, it’s gone — deleting can’t be undone. The Materials it was made from are safe.",
        ],
        links: [{ label: "Materials", href: "/materials" }],
      },
    ],
  },

  /* --------------------------------------------------------------------------------------------------- Release notes */
  // One topic per release, newest first, titled "Release N · D Mon YYYY" (slug "release-N"). A release is written only
  // when the owner confirms a version is live (docs/help.md › Release notes), and lists every user-facing feature merged
  // since the entry below it, at a high level, in the words the screens use. Covered through: Release 1 = main at the
  // merge of "Quick note: type or dictate with a small mic" (ad90762).
  {
    id: "release-notes",
    updated: "2026-10-19",
    title: "Release notes",
    blurb: "What’s new in each release, newest first. A new entry is added when a version goes live.",
    topics: [
      {
        slug: "release-1",
        title: "Release 1 · 19 Oct 2026",
        summary: "The first release: capturing, making, publishing and working together.",
        keywords: ["release notes", "what’s new", "whats new", "new features", "updates", "changelog", "version", "latest", "first release"],
        body: ["This is the first entry, so it covers everything in Wonder Creator today. Later releases list only what’s new since the one before."],
        terms: [
          { term: "Capture", text: "Quick note (typed, or dictated with the small mic), Voice note, Quick Pic and Video Note from Home. My captures lets you look back. Notes written offline are sent when you’re back online." },
          { term: "Materials", text: "Bring in files, links and text, gather them in Collections, and keep a Source & rights note on each. Save someone’s published work to your Materials, with their name on it. [[dejavu_enabled:DejaVu connects related things you’ve caught, and the|The]] Scrapbook keeps scraps." },
          { term: "Making a Creation", text: "Writing, Carousel, Images, Video, Audio and Presentation each have their own page. The Working Table brings sources together with Use together, Versions keep checkpoints, and Change format makes a new Creation from the same ingredients. Undo and Redo while you write." },
          { term: "Carousels", text: "Choose how many slides to start with, then Generate one more, Regenerate this image, Arrange the order, and edit each slide with text on the picture. Made from shows where a slide came from." },
          { term: "CreativeMind and AI", text: "CreativeMind helps in context only. You choose what it may do and approve what matters, and you can use your own AI key. Where a service isn’t connected, the screen says Not connected." },
          { term: "Publishing and sharing", text: "Share privately, publish a Creation as a page, and keep a Creator Page of your own.[[destinations_enabled: Send published work onward through destinations.]]" },
          { term: "Together", text: "Pulse for conversations, asks and people. Communities (Public, Unlisted or Private). Huddles. Creative Rooms, where a piece is made of parts by different people, with Listen together, shared credits and publishing the song. Messages, and People to find collaborators." },
          { feature: "brand_work_enabled", term: "Brand work and business", text: "Campaigns with brands, and Business records for income and payouts. Not tax advice." },
          { term: "Rights and licensing", text: "A Rights tab on every Creation, [[licensing_enabled:licenses you can offer, ]]and plain-language guidance. Not legal advice." },
          { term: "Your data and privacy", text: "See who can see what, download your data or delete your account, and review Security & activity." },
          { term: "Around the app", text: "[[soundtrack_enabled:CreativeRadio plays licensed music by mood. ]]On a phone or tablet you can install Wonder Creator to your home screen. This Help centre, for signed-in creators, with Account help available before you sign in." },
        ],
        notes: ["Anything that needs a service that isn’t connected shows Not connected on its own screen."],
      },
    ],
  },

  /* --------------------------------------------------------------------------------------------------- Reaching us */
  {
    id: "contact",
    updated: "2026-12-25",
    title: "Reaching us",
    blurb: "The ways to get in touch are the ones that already exist in the product.",
    topics: [
      {
        slug: "contact-us",
        title: "Contact, privacy and security",
        summary: "Send a message, make a privacy request, or report a security problem.",
        keywords: ["contact", "support", "message", "email", "feedback", "idea", "founder", "team", "report a bug", "security report", "vulnerability", "privacy contact"],
        steps: [
          "To tell us about a feature, how something works, an idea or an issue, or to make a complaint, use Feedback / complaints at the top of any page. On a phone, it’s on Home and in your account menu.",
          "For a question, or if you can’t sign in, open Contact and use Send us a message. Choose what it’s about — A question, Help with my account, Feedback or an idea, Working together, My data and privacy, or A security issue. Add your name, your email and your message. We’ll reply to the email you give.",
          "For your data, signed in, use Settings › Privacy & Security › Make a privacy request. The page shows the date it will be answered by.",
          "To report a vulnerability, please tell us privately before sharing it anywhere else. How we handle reports is on the Security page.",
          "To report a post, reply or conversation, use its More menu. In a Huddle, use Report a problem.",
        ],
        notes: ["Contact also lists any email addresses that have been set up, when there are any."],
        links: [
          { label: "Contact", href: "/contact" },
          { label: "Security", href: "/legal/security" },
          { label: "Privacy notice", href: "/legal/privacy" },
        ],
      },
      {
        slug: "give-feedback",
        feature: "feedback_enabled",
        title: "Feedback and complaints about Wonder Creator",
        summary: "Tell us about a feature, how something works, an idea or an issue, or make a complaint.",
        keywords: ["feedback", "suggestion", "suggest", "feature request", "idea", "bug", "issue", "problem", "comment", "complaint", "complain", "improve"],
        steps: [
          "Choose Feedback / complaints at the top of any page. On a phone, it’s on Home, or in your account menu (your picture, top right).",
          "Choose what it’s about: A feature, How something works, An idea, An issue, A complaint or A comment.",
          "Say it in your own words and choose Send. If you came from another page, we note which one, and the form says so.",
        ],
        notes: [
          "What you’ve sent is listed under the form with where it stands: Received, Planned, Done or Closed. Other creators never see it.",
          "What you send can’t be edited afterwards. To add something, send another.",
          "It’s part of your data download, and it’s deleted with your account.",
        ],
        links: [{ label: "Feedback / complaints", href: "/feedback" }],
      },
      {
        slug: "careers",
        title: "Working at Wonder Creator",
        summary: "Open positions, applying, and following your application.",
        keywords: ["careers", "jobs", "job", "hiring", "apply", "application", "work with us", "position", "vacancy", "resume", "résumé", "withdraw"],
        steps: [
          "When we’re hiring, Careers appears at the foot of our public pages. Open it to see the positions open right now: where, how (remote, hybrid or on-site), the type and, when given, the pay.",
          "Open a position to read it, share it, or apply. Add your name, email and a link to your résumé (Google Drive, Dropbox, LinkedIn or your own site), and tick the box to agree to how your application is kept.",
          "You get an email confirming it, with a link to follow your application. That page shows its status and lets you withdraw it while that's still possible.",
        ],
        notes: ["Applications are handled by our hiring team's own system, not kept in your Wonder Creator account. If Careers says it's unavailable, try again later."],
        links: [{ label: "Careers", href: "/careers" }],
      },
    ],
  },
];

const MARK = /\[\[([a-z_]+):([^\]|]*)(?:\|([^\]]*))?\]\]/g;

/** Help as it reads with these features on: what is switched off isn't mentioned, linked or searchable. */
export function helpFor(flags: Flags): HelpSection[] {
  const on = (f?: Flag) => !f || flags[f];
  const words = (line: string) => line.replace(MARK, (_, f: string, yes: string, no = "") => (flags[f as Flag] ? yes : no)).trim();
  const lines = (all?: string[]) => all?.map(words).filter(Boolean);
  return SOURCE.map((s) => ({
    ...s,
    topics: s.topics
      .filter((t) => on(t.feature))
      .map((t) => ({
        ...t,
        title: words(t.title),
        summary: words(t.summary),
        body: lines(t.body),
        steps: lines(t.steps),
        notes: lines(t.notes),
        terms: t.terms?.filter((x) => on(x.feature)).map((x) => ({ term: x.term, text: words(x.text) })),
        links: t.links?.filter((l) => linkOn(flags, l.href)),
      })),
  })).filter((s) => s.topics.length > 0);
}

/** Help with every feature on: all that can be linked to or checked. */
export const HELP_SECTIONS: HelpSection[] = helpFor(Object.fromEntries(FLAGS.map((f) => [f, true])) as Flags);

/** Every topic, in reading order, with the section it sits in. */
export function allTopics(sections: HelpSection[] = HELP_SECTIONS): Array<{ topic: HelpTopic; section: HelpSection }> {
  return sections.flatMap((section) => section.topics.map((topic) => ({ topic, section })));
}
