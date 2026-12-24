import { fromDbError } from "@wonder/core";
import { findCollaborators } from "@wonder/creator-identity";
import { liveCards, type LiveCard } from "@wonder/creator-huddle";
import { listPosts, type FileLinks } from "@wonder/creator-library";
import type { Db } from "@wonder/db";
import { getCommunity, unlistedForViewer } from "./communities";
import { knownCollaborators, peopleById, toConversation, type OpenConversation } from "./conversations";
import { hiddenCreators, openToOf } from "./moderation";
import { HELP_INTENTS, INTENT_FITS, OPEN_TO_LABEL, weekLine, type CommunityFilter, type ConversationIntent, type OpenTo, type Person } from "./shared";

/**
 * The Community feed (§3, §11): a small, curated mix — never an endless, engagement-ranked stream. Everything is read
 * through the viewer's own access; muted and blocked creators never appear. Order is by time within each kind, mixed in
 * a fixed pattern; nothing is ordered by replies or popularity. Each card may carry one plain-language reason from a
 * deterministic relationship ("You're open to giving feedback", "You have 2 Materials that may help", "You worked with
 * Maya before"). Semantic matching comes in Phase 05.
 */

export type CommunityCard =
  | { kind: "conversation"; conversation: OpenConversation; author: Person; reason: string | null; mayHelp: { count: number; query: string } | null }
  | { kind: "scrapbook"; id: string; body: string; author: Person; createdAt: string; imageUrl: string | null }
  | { kind: "huddle"; huddle: LiveCard }
  | { kind: "creation"; id: string; title: string; artifactType: string; author: Person; coverMaterialId: string | null; updatedAt: string }
  | { kind: "person"; person: Person; bio: string | null; reason: string | null; openTo: OpenTo[] };

const STOP = new Set(["that", "this", "with", "from", "what", "when", "your", "have", "about", "there", "their", "would", "could", "should", "which", "into", "than", "then", "them", "they", "been", "does", "feel", "like", "much", "more", "some", "someone", "isn't", "doesn't"]);
/** A few distinctive words from a title, as an any-of prefix query ("waiting:* | coming:*"). */
export function helpQuery(text: string): string | null {
  const words = [
    ...new Set(
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOP.has(w)),
    ),
  ].slice(0, 5);
  return words.length ? words.map((w) => `${w}:*`).join(" | ") : null;
}

/** How many of the viewer's own Materials share distinctive words with a request. */
async function materialsThatMayHelp(db: Db, viewerId: string, text: string): Promise<number> {
  const q = helpQuery(text);
  if (!q) return 0;
  const { count } = await db.from("creative_materials").select("id", { count: "exact", head: true }).eq("creator_id", viewerId).eq("status", "active").textSearch("search", q, { config: "simple" });
  return count ?? 0;
}

export async function listConversations(
  db: Db,
  viewerId: string,
  opts: { help?: boolean; before?: string | null; limit?: number; mine?: boolean; authorId?: string } = {},
): Promise<{ cards: Extract<CommunityCard, { kind: "conversation" }>[]; nextBefore: string | null }> {
  const limit = Math.min(opts.limit ?? 20, 40);
  let q = db.from("open_conversations").select("*").is("removed_at", null).order("created_at", { ascending: false }).limit(limit + 1);
  if (opts.help) q = q.in("intent", HELP_INTENTS as string[]).is("closed_at", null);
  if (opts.mine) q = q.eq("creator_id", viewerId);
  if (opts.authorId) q = q.eq("creator_id", opts.authorId);
  if (opts.before && !Number.isNaN(Date.parse(opts.before))) q = q.lt("created_at", opts.before);
  const { data, error } = await q;
  if (error) throw fromDbError(error);
  const rows = (data ?? []).slice(0, limit);
  // Topics of an Unlisted (or Private) community the viewer isn't in are never listed — they open only from its link.
  const [hidden, unlisted] = await Promise.all([hiddenCreators(db, viewerId), unlistedForViewer(db, rows.map((r) => r.id))]);
  const visible = rows.filter((r) => !hidden.has(r.creator_id) && !unlisted.has(r.id));
  const cards = await withReasons(db, viewerId, visible.map(toConversation));
  return { cards, nextBefore: (data ?? []).length > limit ? rows.at(-1)!.created_at : null };
}

async function withReasons(db: Db, viewerId: string, convs: OpenConversation[]) {
  const others = convs.filter((c) => c.creatorId !== viewerId);
  const [people, mine, joined, known] = await Promise.all([
    peopleById(
      db,
      convs.map((c) => c.creatorId),
    ),
    openToOf(db, [viewerId]).then((m) => new Set(m.get(viewerId) ?? [])),
    convs.length
      ? db
          .from("open_conversation_replies")
          .select("conversation_id")
          .eq("creator_id", viewerId)
          .in(
            "conversation_id",
            convs.map((c) => c.id),
          )
          .then(({ data }) => new Set((data ?? []).map((r) => r.conversation_id)))
      : Promise.resolve(new Set<string>()),
    knownCollaborators(
      db,
      viewerId,
      others.map((c) => c.creatorId),
    ),
  ]);
  return Promise.all(
    convs.map(async (c) => {
      const author = people.get(c.creatorId)!;
      let reason: string | null = null;
      let mayHelp: { count: number; query: string } | null = null;
      if (c.creatorId !== viewerId) {
        if (c.intent === "looking_for" || c.intent === "ask") {
          const n = await materialsThatMayHelp(db, viewerId, `${c.title} ${c.body ?? ""}`);
          // "See them" searches the most distinctive word they share.
          if (n) mayHelp = { count: n, query: (helpQuery(`${c.title} ${c.body ?? ""}`) ?? "").split(" | ")[0]!.replace(":*", "") };
        }
        const fit = INTENT_FITS[c.intent];
        if (joined.has(c.id)) reason = "You're in this conversation";
        else if (mayHelp) reason = `You have ${mayHelp.count} ${mayHelp.count === 1 ? "Material" : "Materials"} that may help`;
        else if (known.has(c.creatorId)) reason = `You worked with ${author.name.split(" ")[0]} before`;
        else if (fit && mine.has(fit)) reason = `You're open to ${OPEN_TO_LABEL[fit].toLowerCase()}`;
      }
      return { kind: "conversation" as const, conversation: c, author, reason, mayHelp };
    }),
  );
}

/** Public, finished Creations from others, newest first (not ranked by anything else). */
async function publicCreations(db: Db, viewerId: string, hidden: Set<string>, limit: number): Promise<CommunityCard[]> {
  const { data } = await db
    .from("artifacts")
    .select("id, title, artifact_type, creator_id, cover_material_id, updated_at")
    .eq("privacy", "public")
    .in("status", ["final", "published"])
    .neq("creator_id", viewerId)
    .order("updated_at", { ascending: false })
    .limit(limit * 2);
  const rows = (data ?? []).filter((a) => !hidden.has(a.creator_id)).slice(0, limit);
  const people = await peopleById(
    db,
    rows.map((a) => a.creator_id),
  );
  return rows.map((a) => ({ kind: "creation" as const, id: a.id, title: a.title, artifactType: a.artifact_type, author: people.get(a.creator_id)!, coverMaterialId: a.cover_material_id, updatedAt: a.updated_at }));
}

async function scrapbookCards(db: Db, viewerId: string, hidden: Set<string>, limit: number, links?: FileLinks): Promise<CommunityCard[]> {
  const { posts } = await listPosts(db, viewerId, { scope: "everyone" }, { limit: limit * 2, links }).catch(() => ({ posts: [] }));
  return posts
    .filter((p) => !p.mine && !hidden.has(p.author.id))
    .slice(0, limit)
    .map((p) => ({
      kind: "scrapbook" as const,
      id: p.id,
      body: p.body || p.attachments[0]?.title || "",
      author: { id: p.author.id, name: p.author.name, handle: p.author.handle ?? null },
      createdAt: p.createdAt,
      imageUrl: p.attachments.find((a) => a.fileUrl && a.mimeType?.startsWith("image/"))?.fileUrl ?? null,
    }));
}

async function peopleCards(db: Db, viewerId: string, hidden: Set<string>, limit: number): Promise<CommunityCard[]> {
  const found = await findCollaborators(db, { terms: [], networkOnly: false }).catch(() => []);
  // People you already know first (crews, Huddles, pieces, follows), then the rest — never by follower counts.
  const rows = found
    .filter((p) => p.id !== viewerId && !hidden.has(p.id))
    .sort((a, b) => Number(b.known) - Number(a.known))
    .slice(0, limit);
  const open = await openToOf(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((p) => {
    const s = p.signals;
    return {
      kind: "person" as const,
      person: { id: p.id, name: p.name, handle: p.handle },
      bio: p.bio,
      openTo: open.get(p.id) ?? [],
      reason: s.workedTogether ? "You worked together before" : s.sharedCrews ? "In a crew with you" : s.metInHuddles ? "You met in a Huddle" : s.iFollow ? "You follow them" : (open.get(p.id)?.length ?? 0) ? "Open to working with others" : null,
    };
  });
}

/** One of the four views (§3). Small by design: "Show more" pages Conversations and Help; For you is one screen. */
export async function communityFeed(db: Db, viewerId: string, filter: CommunityFilter, opts: { before?: string | null; links?: FileLinks } = {}): Promise<{ cards: CommunityCard[]; nextBefore: string | null }> {
  const hidden = await hiddenCreators(db, viewerId);
  const huddles = async (n: number): Promise<CommunityCard[]> =>
    (await liveCards(db, { limit: n + 2 }).catch(() => []))
      .filter((h) => !h.participantIds.some((id) => hidden.has(id)))
      .slice(0, n)
      .map((h) => ({ kind: "huddle" as const, huddle: h }));
  if (filter === "people") return { cards: await peopleCards(db, viewerId, hidden, 20), nextBefore: null };
  if (filter === "help") return listConversations(db, viewerId, { help: true, before: opts.before });
  if (filter === "conversations") {
    const [live, convs] = await Promise.all([opts.before ? Promise.resolve([]) : huddles(2), listConversations(db, viewerId, { before: opts.before })]);
    return { cards: [...live, ...convs.cards], nextBefore: convs.nextBefore };
  }
  // For you: a fixed mix — conversations, a thought, a live Huddle, help, a Creation, people.
  const [convs, help, scrap, live, creations, people] = await Promise.all([
    listConversations(db, viewerId, { limit: 6 }),
    listConversations(db, viewerId, { help: true, limit: 4 }),
    scrapbookCards(db, viewerId, hidden, 3, opts.links),
    huddles(1),
    publicCreations(db, viewerId, hidden, 2),
    peopleCards(db, viewerId, hidden, 2),
  ]);
  const seen = new Set<string>();
  const conv = convs.cards.filter((c) => !seen.has(c.conversation.id) && seen.add(c.conversation.id));
  const asks = help.cards.filter((c) => c.conversation.creatorId !== viewerId && !seen.has(c.conversation.id) && seen.add(c.conversation.id));
  const pattern: CommunityCard[][] = [conv.slice(0, 2), scrap.slice(0, 1), live, asks.slice(0, 2), creations.slice(0, 1), conv.slice(2, 4), scrap.slice(1, 2), asks.slice(2), creations.slice(1), people, conv.slice(4), scrap.slice(2)];
  return { cards: pattern.flat(), nextBefore: null };
}

/* --------------------------------------------------------------------------------------------- Home (§12) */

export interface HomeCommunitySignals {
  /** Replies to a question the viewer asked, since they last read it. */
  question: { id: string; title: string; newReplies: number; newParticipants: number; since: string | null } | null;
  /** Someone the viewer could help, with why. */
  help: Array<{ id: string; title: string; name: string; authorId: string; headlineIntent: OpenConversation["intent"]; reason: string | null }>;
  /** A conversation worth hearing — a community topic first — with why (never "popular"). */
  hearing: { id: string; title: string; replyCount: number; participantCount: number; reason: string } | null;
}

export async function homeCommunitySignals(db: Db, viewerId: string): Promise<HomeCommunitySignals> {
  // Three independent questions, asked together (docs/performance.md): each was a chain of round trips, one after
  // another, and Home waited for all of them in turn.
  const hiddenP = hiddenCreators(db, viewerId);
  const [question, help, lively, recent] = await Promise.all([
    yourQuestion(db, viewerId, hiddenP),
    // You could help: others' open requests that fit you, which you haven't answered.
    listConversations(db, viewerId, { help: true, limit: 12 }).then(({ cards }) =>
      cards
        .filter((c) => c.conversation.creatorId !== viewerId && c.reason && c.reason !== "You're in this conversation" && Date.parse(c.conversation.createdAt) > Date.now() - 14 * 86_400_000)
        .slice(0, 2)
        .map((c) => ({ id: c.conversation.id, title: c.conversation.title, name: c.author.name, authorId: c.author.id, headlineIntent: c.conversation.intent, reason: c.reason })),
    ),
    // Communities on Home (owner, 3 Oct 2026: "Worth hearing" became "Communities"): lively topics in a community you're
    // in come first; else a conversation you joined with new replies, else one from someone you've worked with.
    hiddenP.then((hidden) => recentCommunityTopics(db, viewerId, hidden)).catch(() => []),
    listConversations(db, viewerId, { limit: 20 }).then((r) => r.cards).catch(() => []),
  ]);
  let hearing: HomeCommunitySignals["hearing"] = lively.find((t) => !help.some((h) => h.id === t.id)) ?? null;
  if (!hearing) {
    const others = recent.filter((c) => c.conversation.creatorId !== viewerId && !help.some((h) => h.id === c.conversation.id));
    const pick =
      others.find((c) => c.reason === "You're in this conversation" && c.conversation.lastReplyAt && Date.parse(c.conversation.lastReplyAt) > Date.now() - 3 * 86_400_000) ??
      others.find((c) => c.reason?.startsWith("You worked with"));
    hearing = pick
      ? { id: pick.conversation.id, title: pick.conversation.title, replyCount: pick.conversation.replyCount, participantCount: pick.conversation.participantCount, reason: pick.reason === "You're in this conversation" ? "New replies in a conversation you joined" : pick.reason! }
      : null;
  }
  // Name the community a topic lives in, when the viewer can see it.
  const named = await communityNamesFor(db, [...(hearing ? [hearing.id] : []), ...help.map((h) => h.id)]).catch(() => new Map<string, string>());
  if (hearing && named.has(hearing.id) && !hearing.reason.startsWith("New in ")) hearing = { ...hearing, reason: `${hearing.reason} · in ${named.get(hearing.id)}` };
  const helpNamed = help.map((h) => (named.has(h.id) ? { ...h, reason: h.reason ? `${h.reason} · in ${named.get(h.id)}` : `In ${named.get(h.id)}` } : h));
  return { question, help: helpNamed, hearing };
}

/** Your question: your open conversations with others' replies since you last read them (the newest that has some). */
async function yourQuestion(db: Db, viewerId: string, hiddenP: Promise<Set<string>>): Promise<HomeCommunitySignals["question"]> {
  const { data: own } = await db
    .from("open_conversations")
    .select("id, title, last_reply_at, created_at")
    .eq("creator_id", viewerId)
    .is("removed_at", null)
    .not("last_reply_at", "is", null)
    .order("last_reply_at", { ascending: false })
    .limit(5);
  if (!own?.length) return null;
  const { data: reads } = await db
    .from("open_conversation_reads")
    .select("conversation_id, last_read_at")
    .eq("creator_id", viewerId)
    .in(
      "conversation_id",
      own.map((o) => o.id),
    );
  const readAt = new Map((reads ?? []).map((r) => [r.conversation_id, r.last_read_at]));
  const moved = own.filter((o) => o.last_reply_at! > (readAt.get(o.id) ?? o.created_at));
  // The candidates' new replies, all at once; the newest conversation with any wins, as before.
  const [hidden, fresh] = await Promise.all([
    hiddenP,
    Promise.all(
      moved.map((o) =>
        db
          .from("open_conversation_replies")
          .select("creator_id")
          .eq("conversation_id", o.id)
          .neq("creator_id", viewerId)
          .gt("created_at", readAt.get(o.id) ?? o.created_at)
          .is("deleted_at", null)
          .is("removed_at", null)
          .then(({ data }) => data ?? []),
      ),
    ),
  ]);
  for (const [i, o] of moved.entries()) {
    const n = fresh[i]!.filter((r) => !hidden.has(r.creator_id));
    if (n.length) return { id: o.id, title: o.title, newReplies: n.length, newParticipants: new Set(n.map((r) => r.creator_id)).size, since: readAt.get(o.id) ?? null };
  }
  return null;
}

/** conversation id → the title of a community it's in (the first one the viewer can see). */
async function communityNamesFor(db: Db, conversationIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!conversationIds.length) return out;
  const { data: links } = await db.from("open_conversation_links").select("conversation_id, project_id").in("conversation_id", conversationIds).eq("kind", "project");
  const projects = [...new Set((links ?? []).map((l) => l.project_id).filter((x): x is string => !!x))];
  const found = await Promise.all(projects.map((id) => getCommunity(db, id).catch(() => null)));
  const titles = new Map(projects.map((id, i) => [id, found[i]?.title ?? null]));
  for (const l of links ?? []) {
    if (!l.project_id || out.has(l.conversation_id)) continue;
    const t = titles.get(l.project_id);
    if (t) out.set(l.conversation_id, t);
  }
  return out;
}

/** The most recently active topics (last 3 days) in communities the viewer belongs to, not their own, newest first. */
async function recentCommunityTopics(db: Db, viewerId: string, hidden: Set<string>): Promise<NonNullable<HomeCommunitySignals["hearing"]>[]> {
  const { data: crews } = await db.from("crew_members").select("crews!inner(project_id)").eq("creator_id", viewerId).eq("status", "active").limit(50);
  const projectIds = [...new Set((crews ?? []).map((c) => (c.crews as { project_id: string } | null)?.project_id).filter((x): x is string => !!x))];
  if (!projectIds.length) return [];
  const { data: links } = await db.from("open_conversation_links").select("conversation_id, project_id").in("project_id", projectIds).eq("kind", "project").limit(300);
  const convIds = [...new Set((links ?? []).map((l) => l.conversation_id))];
  if (!convIds.length) return [];
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const { data: convs } = await db
    .from("open_conversations")
    .select("id, title, creator_id, reply_count, participant_count, last_reply_at")
    .in("id", convIds)
    .is("removed_at", null)
    .neq("creator_id", viewerId)
    .gt("last_reply_at", since)
    .order("last_reply_at", { ascending: false })
    .limit(5);
  const lively = (convs ?? []).filter((x) => !hidden.has(x.creator_id));
  const projectOf = (id: string) => (links ?? []).find((l) => l.conversation_id === id)?.project_id;
  const communities = await Promise.all([...new Set(lively.map((c) => projectOf(c.id)).filter((x): x is string => !!x))].map((id) => getCommunity(db, id).catch(() => null)));
  return lively.flatMap((c) => {
    const community = communities.find((x) => x && x.id === projectOf(c.id));
    return community ? [{ id: c.id, title: c.title, replyCount: c.reply_count, participantCount: c.participant_count, reason: `New in ${community.title}` }] : [];
  });
}

/* ----------------------------------------------------------------------------------- Home: from the community */

type CreationCard = Extract<CommunityCard, { kind: "creation" }>;
type ScrapbookCard = Extract<CommunityCard, { kind: "scrapbook" }>;
type ConversationCard = Extract<CommunityCard, { kind: "conversation" }>;
type PersonCard = Extract<CommunityCard, { kind: "person" }>;

/**
 * "From the community" on Home (owner, 1 Oct 2026: "home page seems quite empty… show meaningful info from the
 * community"). A small, fixed glance — never a feed: at most one live Huddle, a few new public Creations, one Scrapbook
 * thought, one open ask and one person. People the viewer follows or has worked with come first, then the newest; each
 * item says why it's here when there's a real reason. Nothing is ranked by replies, likes or popularity, and muted or
 * blocked creators never appear (the same rules as the Community page).
 */
export interface HomeCommunityGlance {
  live: LiveCard | null;
  /** `excerpt`: the opening words of text work (read with the viewer's own access), shown instead of a picture. */
  creations: Array<CreationCard & { reason: string | null; excerpt: string | null }>;
  thought: (ScrapbookCard & { reason: string | null }) | null;
  ask: ConversationCard | null;
  person: PersonCard | null;
  /** Conversations the viewer joined (replied to, not their own) that moved on since they last read them. */
  catchUp: { conversations: number; newReplies: number; firstId: string; title: string } | null;
  /** One line of what happened this week, with no numbers. */
  week: string | null;
}

/**
 * Everything the glance needs, read up front and without knowing yet what Home will show above it — so Home can ask
 * for it at once, alongside everything else, and choose with `pickHomeCommunityGlance` later (docs/performance.md).
 */
export interface HomeCommunityGlanceData {
  live: LiveCard | null;
  picked: Array<CreationCard & { reason: string | null; excerpt: string | null }>;
  thought: (ScrapbookCard & { reason: string | null }) | null;
  asks: ConversationCard[];
  person: PersonCard | null;
  catchUp: CatchUpRow[];
  week: string | null;
}
export async function homeCommunityGlanceData(db: Db, viewerId: string, links?: FileLinks): Promise<HomeCommunityGlanceData> {
  const hidden = await hiddenCreators(db, viewerId);
  const [live, creations, thoughts, asks, people, follows, catchUp, week] = await Promise.all([
    liveCards(db, { limit: 3 })
      .then((l) => l.find((h) => !h.participantIds.some((id) => hidden.has(id)) && !h.participantIds.includes(viewerId)) ?? null)
      .catch(() => null),
    publicCreations(db, viewerId, hidden, 10) as Promise<CreationCard[]>,
    scrapbookCards(db, viewerId, hidden, 8, links) as Promise<ScrapbookCard[]>,
    listConversations(db, viewerId, { help: true, limit: 8 }).catch(() => ({ cards: [] as ConversationCard[] })),
    peopleCards(db, viewerId, hidden, 3) as Promise<PersonCard[]>,
    db
      .from("creator_follows")
      .select("followed_creator_id")
      .eq("follower_creator_id", viewerId)
      .limit(500)
      .then(({ data }) => new Set((data ?? []).map((r) => r.followed_creator_id))),
    conversationCatchUp(db, viewerId).catch(() => [] as CatchUpRow[]),
    (async () => {
      const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const [{ data: works }, { data: convs }] = await Promise.all([
        db.from("artifacts").select("artifact_type, creator_id").eq("privacy", "public").in("status", ["final", "published"]).neq("creator_id", viewerId).gte("updated_at", since).limit(200),
        db.from("open_conversations").select("intent, creator_id").in("intent", HELP_INTENTS as string[]).is("removed_at", null).is("closed_at", null).neq("creator_id", viewerId).gte("created_at", since).limit(100),
      ]);
      const counts = new Map<string, number>();
      for (const w of works ?? []) if (!hidden.has(w.creator_id)) counts.set(w.artifact_type, (counts.get(w.artifact_type) ?? 0) + 1);
      return weekLine({
        types: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
        intents: (convs ?? []).filter((c) => !hidden.has(c.creator_id)).map((c) => c.intent as ConversationIntent),
      });
    })().catch(() => null),
  ]);
  const authors = [...new Set([...creations.map((c) => c.author.id), ...thoughts.map((t) => t.author.id)])];
  const first = (n: string) => n.split(" ")[0] || n;
  // Stable: people you know first, newest within each group (the inputs are already newest-first). Who the viewer has
  // worked with, and the current words of the Creations most likely shown, are read together.
  const [known, excerpts] = await Promise.all([
    knownCollaborators(db, viewerId, authors).catch(() => new Set<string>()),
    (async () => {
      const out = new Map<string, string>();
      const ids = creations.slice(0, 10).map((c) => c.id);
      if (!ids.length) return out;
      const { data: cur } = await db.from("artifacts").select("id, current_version_id").in("id", ids);
      const vids = (cur ?? []).map((r) => r.current_version_id).filter((x): x is string => !!x);
      const { data: vs } = vids.length ? await db.from("artifact_versions").select("id, artifact_id, content").in("id", vids) : { data: [] };
      for (const v of vs ?? []) if (v.content?.trim()) out.set(v.artifact_id, v.content.trim().slice(0, 200));
      return out;
    })().catch(() => new Map<string, string>()),
  ]);
  const why = (p: Person) => (known.has(p.id) ? `You've worked with ${first(p.name)}` : follows.has(p.id) ? `You follow ${first(p.name)}` : null);
  const close = (p: Person) => (known.has(p.id) || follows.has(p.id) ? 1 : 0);
  const byCloseness = <T extends { author: Person }>(xs: T[]) => xs.map((x, i) => ({ x, i })).sort((a, b) => close(b.x.author) - close(a.x.author) || a.i - b.i).map(({ x }) => x);
  const picked = byCloseness(creations).slice(0, 4);
  // Never the viewer's own scrap: those live in My Scrapbook above (owner, 3 Oct 2026: no duplicate sections).
  const thought = byCloseness(thoughts).find((t) => t.author.id !== viewerId && (t.body.trim() || t.imageUrl)) ?? null;
  return {
    live,
    picked: picked.map((c) => ({ ...c, reason: why(c.author), excerpt: excerpts.get(c.id) ?? null })),
    thought: thought ? { ...thought, reason: why(thought.author) } : null,
    asks: asks.cards,
    person: people.find((p) => !follows.has(p.person.id)) ?? null,
    catchUp,
    week,
  };
}

/** The glance, leaving out conversations Home already shows above it (nothing twice). */
export function pickHomeCommunityGlance(d: HomeCommunityGlanceData, viewerId: string, opts: { excludeConversations?: string[] } = {}): HomeCommunityGlance {
  const exclude = new Set(opts.excludeConversations ?? []);
  const ask = d.asks.find((c) => c.conversation.creatorId !== viewerId && !exclude.has(c.conversation.id) && !c.conversation.closedAt) ?? null;
  const moved = d.catchUp.filter((c) => !exclude.has(c.id));
  const newReplies = moved.reduce((n, c) => n + c.newReplies, 0);
  return {
    catchUp: moved.length && newReplies ? { conversations: moved.length, newReplies, firstId: moved[0]!.id, title: moved[0]!.title } : null,
    week: d.week,
    live: d.live,
    creations: d.picked,
    thought: d.thought,
    ask,
    person: d.person,
  };
}

export async function homeCommunityGlance(db: Db, viewerId: string, opts: { excludeConversations?: string[] } = {}): Promise<HomeCommunityGlance> {
  return pickHomeCommunityGlance(await homeCommunityGlanceData(db, viewerId), viewerId, opts);
}

type CatchUpRow = { id: string; title: string; newReplies: number };
/** Conversations the viewer replied to (not their own) with others' replies since they last read or replied, newest first. */
async function conversationCatchUp(db: Db, viewerId: string): Promise<CatchUpRow[]> {
  const { data: mine } = await db.from("open_conversation_replies").select("conversation_id, created_at").eq("creator_id", viewerId).order("created_at", { ascending: false }).limit(100);
  const lastMine = new Map<string, string>();
  for (const r of mine ?? []) if (!lastMine.has(r.conversation_id)) lastMine.set(r.conversation_id, r.created_at);
  const ids = [...lastMine.keys()].slice(0, 40);
  if (!ids.length) return [];
  const [{ data: reads }, { data: convs }] = await Promise.all([
    db.from("open_conversation_reads").select("conversation_id, last_read_at").eq("creator_id", viewerId).in("conversation_id", ids),
    db.from("open_conversations").select("id, title, creator_id, last_reply_at").in("id", ids).is("removed_at", null),
  ]);
  const readAt = new Map((reads ?? []).map((r) => [r.conversation_id, r.last_read_at]));
  const since = (id: string) => [readAt.get(id), lastMine.get(id)].filter((x): x is string => !!x).sort().at(-1)!;
  const moved = (convs ?? []).filter((c) => c.creator_id !== viewerId && c.last_reply_at && c.last_reply_at > since(c.id)).sort((a, b) => (b.last_reply_at! > a.last_reply_at! ? 1 : -1));
  if (!moved.length) return [];
  const oldest = moved.map((c) => since(c.id)).sort()[0]!;
  const { data: replies } = await db
    .from("open_conversation_replies")
    .select("conversation_id, created_at")
    .in("conversation_id", moved.map((c) => c.id))
    .neq("creator_id", viewerId)
    .is("deleted_at", null)
    .is("removed_at", null)
    .gt("created_at", oldest)
    .limit(500);
  const count = new Map<string, number>();
  for (const r of replies ?? []) if (r.created_at > since(r.conversation_id)) count.set(r.conversation_id, (count.get(r.conversation_id) ?? 0) + 1);
  return moved.filter((c) => count.get(c.id)).map((c) => ({ id: c.id, title: c.title, newReplies: count.get(c.id)! }));
}
