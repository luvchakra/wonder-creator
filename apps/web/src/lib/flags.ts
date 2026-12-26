/**
 * Feature flags. Client-safe: names and rules only. Two kinds live here: the rollout flags below, and the optional
 * features (`OPTIONAL_FLAGS`), which are off for everyone until a platform administrator switches them on in Platform
 * admin › Feature flags (docs/feature-flags.md).
 *
 * Rollout flags for the five-phase program (Phase 05 §19–20, docs/creativemind-orchestration.md). Client-safe: just
 * the names and the stage each belongs to. Resolution (from the environment) lives in `features.ts` on the server; the
 * browser receives the resolved set through `FeaturesProvider`.
 */
export const ROLLOUT_STAGES = ["A", "B", "C", "D", "E"] as const;
export type RolloutStage = (typeof ROLLOUT_STAGES)[number];

/** Each flag turns on from its stage: A internal, B small beta, C expanded beta, D AI enhancement, E general availability. */
export const FLAG_STAGE = {
  moments_enabled: "A",
  dejavu_enabled: "A",
  quick_capture_voice_enabled: "A",
  home_orchestration_enabled: "A",
  community_enabled: "B",
  open_conversations_enabled: "B",
  community_home_cards_enabled: "B",
  community_to_studio_enabled: "C",
  ask_community_enabled: "C",
  external_image_sources_enabled: "C",
  personal_sources_enabled: "B",
  communities_enabled: "B",
  testimonials_enabled: "B",
  photo_album_enabled: "B",
  books_enabled: "B",
  video_books_enabled: "B",
  feedback_enabled: "A",
  member_sources_enabled: "A",
  semantic_connections_enabled: "D",
  dejavu_ai_suggestions_enabled: "D",
  conversation_summaries_enabled: "D",
  brand_work_enabled: "B",
  licensing_enabled: "B",
  destinations_enabled: "B",
  soundtrack_enabled: "B",
} as const satisfies Record<string, RolloutStage>;
export type Flag = keyof typeof FLAG_STAGE;
export const FLAGS = Object.keys(FLAG_STAGE) as Flag[];
export type Flags = Record<Flag, boolean>;

/**
 * Off until switched on (Kunal, 25 Dec 2026: "keep the minimum useful features"). Nothing a creator made is deleted
 * while one is off; it all comes back with the switch.
 */
export const OPTIONAL_FLAGS = [
  "books_enabled",
  "soundtrack_enabled",
  "dejavu_enabled",
  "personal_sources_enabled",
  "photo_album_enabled",
  "testimonials_enabled",
  "destinations_enabled",
  "licensing_enabled",
  "brand_work_enabled",
] as const satisfies readonly Flag[];
export type OptionalFlag = (typeof OPTIONAL_FLAGS)[number];
export const isOptionalFlag = (f: string): f is OptionalFlag => (OPTIONAL_FLAGS as readonly string[]).includes(f);

/** Flags that make no sense without another: off whenever that one is. */
const NEEDS: Partial<Record<Flag, Flag>> = { semantic_connections_enabled: "dejavu_enabled", dejavu_ai_suggestions_enabled: "dejavu_enabled" };

/**
 * Which flags are on: the rollout stage turns on its own and earlier ones, optional features stay off (unless
 * `optional`, which development and the tests use), and `overrides` has the last word on any single flag.
 */
export function flagsForStage(stage: RolloutStage, overrides: Partial<Record<Flag, boolean>> = {}, optional = false): Flags {
  const at = ROLLOUT_STAGES.indexOf(stage);
  const on = Object.fromEntries(FLAGS.map((f) => [f, overrides[f] ?? ((optional || !isOptionalFlag(f)) && ROLLOUT_STAGES.indexOf(FLAG_STAGE[f]) <= at)])) as Flags;
  for (const [f, needs] of Object.entries(NEEDS) as Array<[Flag, Flag]>) if (!on[needs]) on[f] = false;
  return on;
}

/** The app's addresses that belong to a switchable feature: links to them are left out while it is off. */
const PAGES: Array<[RegExp, Flag]> = [
  [/^\/trends(?=[/?#]|$)/, "video_books_enabled"],
  [/^\/feedback(?=[/?#]|$)/, "feedback_enabled"],
  [/^\/video-books(?=[/?#]|$)/, "video_books_enabled"],
  [/^\/books(?=[/?#]|$)/, "books_enabled"],
  [/^\/settings\?section=kindle/, "books_enabled"],
  [/^\/dejavu(?=[/?#]|$)/, "dejavu_enabled"],
  [/^\/sources(?=[/?#]|$)/, "personal_sources_enabled"],
  [/^\/creators\/[^/]+\/album(?=[/?#]|$)/, "photo_album_enabled"],
  [/^\/creators\/[^/?]+\?write=testimonial/, "testimonials_enabled"],
  [/^\/publishing(?=[/?#]|$)/, "destinations_enabled"],
  [/^\/creations\/[^/]+\/derivatives(?=[/?#]|$)/, "destinations_enabled"],
  [/^\/(campaigns|business)(?=[/?#]|$)/, "brand_work_enabled"],
  [/^\/settings\?section=brand/, "brand_work_enabled"],
];

/** Whether a link inside the app leads somewhere that is switched on. */
export function linkOn(flags: Flags, href: string): boolean {
  const hit = PAGES.find(([at]) => at.test(href));
  return !hit || flags[hit[1]];
}

/**
 * The API addresses of the switchable features that had no flag of their own. `withApi` refuses them while the feature is
 * off, so hiding a button is never the only thing in the way. Payment providers' webhooks are deliberately not here: what
 * they report about money already paid is always recorded. Neither are saved publications (`/publications/[id]`): a post
 * a creator approved earlier can still be cancelled.
 */
const APIS: Array<[RegExp, Flag, method?: string]> = [
  [/^\/api\/v1\/trend-(runs|outputs)(\/|$)/, "video_books_enabled"],
  [/^\/api\/v1\/(campaigns|campaign-deliverables|business)(\/|$)/, "brand_work_enabled"],
  [/^\/api\/v1\/publishing(\/|$)/, "destinations_enabled"],
  [/^\/api\/v1\/artifacts\/[^/]+\/(derivatives$|publications\/)/, "destinations_enabled"],
  [/^\/api\/v1\/artifacts\/[^/]+\/publications$/, "destinations_enabled", "POST"],
  [/^\/api\/v1\/(licenses|license-requests)(\/|$)/, "licensing_enabled"],
  [/^\/api\/v1\/artifacts\/[^/]+\/(licenses|license-requests)$/, "licensing_enabled"],
  [/^\/api\/v1\/payments\/checkout$/, "licensing_enabled"],
];

export function apiFeature(pathname: string, method: string): Flag | null {
  return APIS.find(([at, , only]) => at.test(pathname) && (!only || only === method))?.[1] ?? null;
}
