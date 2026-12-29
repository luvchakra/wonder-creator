import type { Flag } from "./flags";

/**
 * What a platform administrator can switch on and off in Platform admin › Feature flags (docs/feature-flags.md), in the
 * order it is listed. Client-safe: names and words only. To make another flag switchable, add it here; whether it starts
 * on or off is decided in `flags.ts` (off when it is in `OPTIONAL_FLAGS`).
 */
export interface FeatureSwitch {
  name: Flag;
  title: string;
  /** What people get when it is on. */
  what: string;
  /** Why it starts on or off, or what to know before switching it on. */
  note?: string;
}

/** Where a feature's two switches stand. */
export interface SwitchState {
  name: Flag;
  admins: boolean;
  users: boolean;
}

export const FEATURE_SWITCHES: FeatureSwitch[] = [
  { name: "video_books_enabled", title: "Teasers & videos", what: "Plans a teaser or video as a reference book, from a story or from what’s trending on a topic.", note: "On to begin with. Trending searches are limited each day, and writing scripts costs money. Reference books are not yet tried with live AI." },
  { name: "books_enabled", title: "Books", what: "A private shelf to read books, find free ones and send them to a Kindle.", note: "Sending to Kindle isn’t confirmed working yet, and reading isn’t part of creating." },
  { name: "soundtrack_enabled", title: "CreativeRadio", what: "Background music by mood, with a small player on every page.", note: "Nice to have. Music inside an Audio Creation works either way." },
  { name: "dejavu_enabled", title: "DejaVu", what: "Named threads that connect captures, Materials and Creations over time.", note: "Takes explaining, and helps only once someone has a lot saved." },
  { name: "personal_sources_enabled", title: "Personal sources", what: "Connects photos and notes from elsewhere so people can choose what to bring in.", note: "Still being finished. Gmail and Calendar aren’t connected." },
  { name: "photo_album_enabled", title: "Photo album", what: "An album of photos on each profile.", note: "Overlaps with the Scrapbook and Creations." },
  { name: "testimonials_enabled", title: "Testimonials", what: "People write a few words about each other, shown on the profile when its owner agrees.", note: "Of little use until many people are here." },
  { name: "destinations_enabled", title: "Publishing elsewhere", what: "Webhooks, scheduled posts, the Publishing page and “For a destination”.", note: "Still being finished. Other networks aren’t connected, and scheduled posts go out once a day." },
  { name: "licensing_enabled", title: "Licences and fees", what: "Offer, ask for and agree licences on a Creation, with fees.", note: "Fees can’t be paid online yet. Each Creation’s Rights record stays either way." },
  { name: "brand_work_enabled", title: "Brand work and business", what: "Campaigns with brands, and private records of income and payouts.", note: "For creators who already work with brands." },
  { name: "feedback_enabled", title: "Feedback / complaints", what: "Lets people tell you what they think or complain, from the top bar, Home and the account menu.", note: "On to begin with. What people already sent stays in the Feedback / complaints inbox." },
  { name: "member_sources_enabled", title: "Where new members come from", what: "Saves, once at sign-up, which kind of place a new member came from, so WonderApps can show totals.", note: "On to begin with, as the Privacy notice says. Only the Users switch counts. Off saves nothing more and deletes nothing." },
];

export const isSwitchable = (name: string): name is Flag => FEATURE_SWITCHES.some((s) => s.name === name);
