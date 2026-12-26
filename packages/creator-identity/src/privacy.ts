import { DomainError, fromDbError } from "@wonder/core";
import type { Db } from "@wonder/db";
import { z } from "zod";
import { CONSENT_PURPOSES, NOTICE_VERSION, REQUEST_KINDS, type ConsentPurpose } from "./privacy-options";

/**
 * Privacy compliance (GDPR / DPDP): consent records, data-principal requests and the personal-data export.
 * docs/compliance/privacy.md.
 */

export interface ConsentState {
  purpose: ConsentPurpose;
  notice_version: string;
  granted: boolean;
  created_at: string;
}

export async function myConsents(db: Db): Promise<ConsentState[]> {
  const { data, error } = await db.rpc("my_consents");
  if (error) throw fromDbError(error);
  return (data ?? []) as ConsentState[];
}

export const consentSchema = z.object({
  method: z.enum(["sign_up", "onboarding", "consent_prompt", "settings"]),
  choices: z.array(z.object({ purpose: z.enum(CONSENT_PURPOSES), granted: z.boolean() })).min(1).max(CONSENT_PURPOSES.length),
});

/** Records choices against the current notice version (append-only; the latest choice per purpose wins). */
export async function recordConsents(db: Db, creatorId: string, raw: unknown): Promise<ConsentState[]> {
  const v = consentSchema.parse(raw);
  const rows = v.choices.map((c) => ({ creator_id: creatorId, purpose: c.purpose, granted: c.granted, notice_version: NOTICE_VERSION, method: v.method }));
  const { error } = await db.from("consent_records").insert(rows);
  if (error) throw fromDbError(error);
  return myConsents(db);
}

export const privacyRequestSchema = z.object({
  kind: z.enum(REQUEST_KINDS),
  details: z.string().trim().max(4000).default(""),
});

export async function filePrivacyRequest(db: Db, creatorId: string, raw: unknown) {
  const v = privacyRequestSchema.parse(raw);
  if ((v.kind === "correction" || v.kind === "nomination" || v.kind === "grievance" || v.kind === "objection") && v.details.length < 5) {
    throw new DomainError("validation", "Tell us a little more so we can act on it.");
  }
  const { data, error } = await db.from("privacy_requests").insert({ creator_id: creatorId, kind: v.kind, details: v.details }).select("id, kind, status, due_at, created_at").single();
  if (error) throw fromDbError(error);
  return data;
}

export async function myPrivacyRequests(db: Db) {
  const { data, error } = await db.from("privacy_requests").select("id, kind, details, status, response, due_at, created_at, closed_at").order("created_at", { ascending: false }).limit(50);
  if (error) throw fromDbError(error);
  return data ?? [];
}

/**
 * Every table holding the creator's own rows, exported in full (GDPR Art. 15/20; DPDP §11). A test checks that every
 * table with a `creator_id` column is either here or in EXPORT_EXCLUDED with a reason, so new tables can't be missed.
 */
export const EXPORT_TABLES = [
  "creator_past_handles",
  "creators", "creator_disciplines", "creator_skills", "creator_languages", "creator_interests", "creator_voice_profiles", "creator_boundaries",
  "creator_autonomy_policies", "creator_open_to", "creator_pages", "creator_visits", "creator_album_photos", "creator_books", "creator_kindle_settings", "brand_profiles", "collaboration_profiles", "collaborator_shortlist",
  "consent_records", "privacy_requests",
  "creative_materials", "creative_material_tags", "storage_objects", "provenance_records", "reference_shelves", "reference_items", "material_collections",
  "material_collection_items", "intake_items", "capture_receipts",
  "conversations", "conversation_messages", "conversation_attachments", "creative_memories", "creative_memory_feedback",
  "artifacts", "artifact_versions", "artifact_version_sources", "artifact_comments", "artifact_change_proposals", "artifact_shares", "lineage_edges",
  "carousels", "carousel_slides", "image_generations", "image_generation_assets", "image_asset_revisions", "studio_sessions", "studio_sources", "quality_reports",
  "rights_records", "rights_owners", "rights_events", "licenses", "ownership_assertions",
  "publications", "publication_attempts", "publication_metrics", "publication_signoffs", "publishing_destinations", "publishing_preferences", "published_works", "published_revisions",
  "market_listings", "business_records", "campaign_invitations", "campaign_deliverables", "payment_orders", "payment_refunds", "ledger_entries",
  "projects", "project_items", "project_task_assignees", "project_task_comments", "crews", "crew_members", "project_part_members", "project_mix_notes", "project_song_signoffs", "crew_messages", "crew_message_reads",
  "huddle_participants", "huddle_messages", "huddle_events", "huddle_history", "huddle_preserved_items",
  "direct_messages", "direct_thread_reads", "scrapbook_posts", "scrapbook_attachments", "scrapbook_replies",
  "open_conversations", "open_conversation_replies", "open_conversation_reads", "open_conversation_invites",
  "dejavus", "dejavu_moments", "dejavu_suggestions", "moment_references", "moment_connections", "soundtrack_favourites",
  "ai_runs", "ai_run_steps", "ai_tool_calls", "ai_proposals",
  "source_connections", "source_sync_cursors", "source_sync_jobs", "source_context_records", "context_candidates",
  "trend_runs", "trend_outputs", "trend_thumbnails",
  "video_books", "video_book_items", "video_book_media",
  "app_feedback", "email_preferences", "member_sources",
] as const;

/** Tables with a creator_id that aren't exported, and why. */
export const EXPORT_EXCLUDED: Record<string, string> = {
  search_embeddings: "Derived numeric vectors of content already in the export; regenerated from it.",
  creator_ai_keys: "Holds only a reference to an encrypted vault secret (the key itself is never readable back).",
  domain_events: "Internal system events; the creator's own actions are in audit_logs.",
  email_notices: "Which item each email was about, only to stop repeats; no address or words, purged after 30 days.",
  jobs: "Transient processing queue entries, purged after 30 days.",
  platform_moderators: "Operator appointment; not the creator's personal data.",
  reconciliation_exceptions: "Operator control evidence about payment records; the records themselves are exported.",
  source_connection_secrets: "Holds only a reference to an encrypted vault credential for a connected source (never readable back).",
};

/** Rows where the creator is referenced by another column. */
const OTHER_OWNER_COLUMNS: Array<[string, string]> = [
  ["creator_follows", "follower_creator_id"],
  ["creator_blocks", "blocker_creator_id"],
  ["license_requests", "requester_creator_id"],
  ["audit_logs", "actor_creator_id"],
  ["huddle_join_requests", "requester_creator_id"],
  ["payment_orders", "payer_creator_id"],
  // Testimonials (docs/testimonials.md): the ones you wrote and the ones written about you (withdrawn ones stay with
  // their writer only — RLS shows the receiver nothing withdrawn).
  ["creator_testimonials", "from_creator_id"],
  ["creator_testimonials", "to_creator_id"],
];

/** Exported tables whose key isn't `id`: a list read in pieces needs one fixed order. A test checks this against the schema. */
export const EXPORT_KEYS: Record<string, string[]> = {
  brand_profiles: ["creator_id"],
  campaign_invitations: ["campaign_id", "creator_id"],
  capture_receipts: ["creator_id", "client_id"],
  carousels: ["artifact_id"],
  collaboration_profiles: ["creator_id"],
  creative_material_tags: ["material_id", "tag"],
  creator_autonomy_policies: ["creator_id", "domain"],
  creator_blocks: ["blocker_creator_id", "blocked_creator_id"],
  creator_disciplines: ["creator_id", "value"],
  creator_follows: ["follower_creator_id", "followed_creator_id"],
  creator_interests: ["creator_id", "value"],
  creator_kindle_settings: ["creator_id"],
  creator_languages: ["creator_id", "value"],
  creator_open_to: ["creator_id"],
  creator_past_handles: ["handle"],
  creator_pages: ["creator_id"],
  creator_skills: ["creator_id", "value"],
  creator_visits: ["creator_id"],
  creator_voice_profiles: ["creator_id"],
  crew_members: ["crew_id", "creator_id"],
  crew_message_reads: ["crew_id", "creator_id"],
  direct_thread_reads: ["thread_id", "creator_id"],
  email_preferences: ["creator_id"],
  huddle_history: ["huddle_id", "creator_id"],
  huddle_participants: ["huddle_id", "creator_id"],
  material_collection_items: ["collection_id", "material_id"],
  member_sources: ["creator_id"],
  open_conversation_invites: ["conversation_id", "creator_id"],
  open_conversation_reads: ["conversation_id", "creator_id"],
  project_part_members: ["part_id", "creator_id"],
  project_song_signoffs: ["agreement_id", "creator_id"],
  project_task_assignees: ["task_id", "creator_id"],
  publication_signoffs: ["artifact_id", "version_id", "creator_id"],
  publishing_preferences: ["creator_id"],
  soundtrack_favourites: ["creator_id", "track_id"],
  source_sync_cursors: ["connection_id", "scope_hash"],
};

/** Tables with a column the creator can't read: the ones that go in the export. Everything else is `*`. */
export const EXPORT_COLUMNS: Record<string, string> = {
  // All but `confidence_internal`, the app's own score.
  moment_connections: "id, creator_id, moment_ids, connection_type, short_explanation, evidence, signature, status, created_at, expires_at, resolved_at",
};

/** Every table read for the export, with the column that makes a row the creator's. */
export const EXPORT_SOURCES: Array<{ name: string; table: string; column: string }> = [
  ...EXPORT_TABLES.map((t) => ({ name: t, table: t, column: t === "creators" ? "id" : "creator_id" })),
  ...OTHER_OWNER_COLUMNS.map(([t, col]) => ({ name: `${t}__by_${col}`, table: t, column: col })),
];

type Row = Record<string, unknown>;
interface LooseQuery extends PromiseLike<{ data: Row[] | null; error: { message: string; code?: string } | null }> {
  eq(c: string, v: string): LooseQuery;
  gt(c: string, v: string): LooseQuery;
  order(c: string): LooseQuery;
  limit(n: number): LooseQuery;
  range(from: number, to: number): LooseQuery;
}

/** Rows in one read. Under the 1,000 the database API returns at most, so a full page always means "ask again". */
export const EXPORT_PAGE = 500;

/**
 * All the creator's rows in one table, a page at a time, however many there are. A table that can't be read stops the
 * export: leaving it out without a word is what this replaces.
 */
export async function* exportRows(db: Db, creatorId: string, { table, column }: { table: string; column: string }, page = EXPORT_PAGE): AsyncGenerator<Row[]> {
  const from = () => (db as unknown as { from: (t: string) => { select: (s: string) => LooseQuery } }).from(table).select(EXPORT_COLUMNS[table] ?? "*").eq(column, creatorId);
  const keys = EXPORT_KEYS[table];
  let last: string | null = null;
  let seen = 0;
  for (;;) {
    let q: LooseQuery;
    if (keys) q = keys.reduce((x, k) => x.order(k), from()).range(seen, seen + page - 1);
    else {
      q = from().order("id").limit(page);
      if (last) q = q.gt("id", last);
    }
    const { data, error } = await q;
    if (error) throw new DomainError("internal", "We couldn't read all of your data. Please try again.", { cause: new Error(`${table}: ${error.message}`) });
    const rows = data ?? [];
    if (rows.length) {
      last = String(rows[rows.length - 1].id);
      seen += rows.length;
      // The full-text index of a row's own words, about as big as the words again.
      for (const r of rows) delete r.search;
      yield rows;
    }
    if (rows.length < page) return;
  }
}

export async function exportAccount(db: Db) {
  const { data } = await db.auth.getUser();
  return { email: data.user?.email ?? null, createdAt: data.user?.created_at ?? null, lastSignInAt: data.user?.last_sign_in_at ?? null };
}

/** The whole export in memory. The download streams the same rows instead (`apps/web/src/lib/data-export`). */
export async function exportPersonalData(db: Db, creatorId: string): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { account: await exportAccount(db) };
  for (const s of EXPORT_SOURCES) {
    const rows: Row[] = [];
    for await (const page of exportRows(db, creatorId, s)) rows.push(...page);
    out[s.name] = rows;
  }
  return out;
}
