import { getMaterial, listCollections, signedUrlFor, signedUrlsFor, similarMaterials } from "@wonder/creator-library";
import { entityDejaVus } from "@wonder/creator-moments";
import { notFound } from "next/navigation";
import { roomChoices } from "@wonder/creator-projects";
import { DejaVuChips } from "@/components/dejavu/dejavu-chips";
import { AddToRoom } from "@/components/rooms/add-to-room";
import { PaletteScope } from "@/components/creative-palette";
import { requireSession } from "@/lib/session";
import { youtubePlayback } from "@/lib/youtube";
import { MaterialDetail } from "./detail";

export const metadata = { title: "Material" };

const KIND_LABEL: Record<string, string> = {
  idea: "Idea",
  reference: "Reference",
  research: "Research",
  conversation: "Conversation",
  inspiration: "Inspiration",
  image: "Photo",
  sketch: "Sketch",
  voice: "Voice",
  audio: "Audio",
  video: "Video",
  note: "Note",
  text: "Note",
  document: "Document",
  pdf: "Document",
  url: "Link",
};

export default async function MaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db, creator } = await requireSession();
  const m = await getMaterial(db, id).catch(() => null);
  if (!m) notFound();
  const youtubeId = (m.metadata as { youtubeId?: unknown } | null)?.youtubeId;
  // Not awaited: the page never waits on YouTube; the player streams in once it has answered.
  const youtube = typeof youtubeId === "string" ? youtubePlayback(youtubeId) : null;
  // Everything after the Material itself is asked at once: the few reads that need another's answer (the Creations it
  // is used in, the thumbnails of similar Materials) are chained inside their own branch, so the page takes the Material
  // plus one stage of two round trips at most — it used to take six in a row.
  const [url, intake, arts, collections, memberships, [similar, thumbs], dejavus, rooms, obj] = await Promise.all([
    m.storage_object_id ? signedUrlFor(db, m.storage_object_id, 900) : Promise.resolve(null),
    db.from("intake_items").select("id, state, error_message").eq("material_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    (async () => {
      const edges = await db.from("lineage_edges").select("target_id, relationship").eq("source_type", "material").eq("source_id", id).eq("target_type", "artifact");
      const artIds = (edges.data ?? []).map((e) => e.target_id);
      const { data } = artIds.length ? await db.from("artifacts").select("id, title, artifact_type").in("id", artIds) : { data: [] };
      return data ?? [];
    })(),
    listCollections(db).catch(() => []),
    db.from("material_collection_items").select("collection_id").eq("material_id", id),
    (async () => {
      const found = await similarMaterials(db, id).catch(() => []);
      const thumbs = await signedUrlsFor(
        db,
        found.filter((s) => s.type === "image" || s.type === "sketch").map((s) => s.storage_object_id),
      );
      return [found, thumbs] as const;
    })(),
    entityDejaVus(db, "material", id).catch(() => ({ momentId: null, dejavus: [] })),
    // Only your own Material can go into a Room (the database refuses anything else).
    m.creator_id === creator.id ? roomChoices(db, creator.id, "material", id).catch(() => null) : Promise.resolve(null),
    m.storage_object_id ? db.from("storage_objects").select("mime_type, size_bytes, original_filename, sha256").eq("id", m.storage_object_id).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ]);
  const related = (m.title ?? "").trim().slice(0, 60);
  // Navbar Context Strip: what it is and when, or what's happening to it (context-strip §11.5–11.8).
  const kind = KIND_LABEL[m.type] ?? "Material";
  const settled = ["ready", "understood", "failed", "quarantined"].includes(m.processing_state);
  const strip = {
    kindLabel: kind,
    date: new Date(m.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    processing: settled ? null : m.type === "voice" || m.type === "audio" ? "Transcribing…" : "Understanding…",
  };
  return (
    <>
      <PaletteScope
        context={{
          page: "material",
          entityType:
            m.type === "image" || m.type === "sketch"
              ? "photo"
              : m.type === "voice" || m.type === "audio"
                ? "audio"
                : m.type === "video"
                  ? "video"
                  : m.type === "url"
                    ? "link"
                    : m.type === "document" || m.type === "pdf"
                      ? "document"
                      : "note",
          permissions: m.creator_id === creator.id ? ["edit"] : [],
          ids: { materialId: id },
          facts: { related: related || null },
          strip,
        }}
      />
      <MaterialDetail
        youtube={youtube}
        dejavu={<DejaVuChips entityType="material" entityId={id} initial={dejavus} />}
        rooms={rooms ? <AddToRoom kind="material" itemId={id} rooms={rooms.rooms} inRooms={rooms.inRooms} /> : null}
        canGenerate={m.creator_id === creator.id}
        m={{
          id: m.id,
          type: m.type,
          title: m.title,
          description: m.description,
          sourceNote: m.source_note,
          text: m.text_content,
          extracted: m.extracted_text,
          sourceUrl: m.source_url,
          metadata: m.metadata as Record<string, unknown>,
          understanding: m.understanding as {
            summary?: string;
            themes?: string[];
            moods?: string[];
          } | null,
          status: m.status,
          processing: m.processing_state,
          security: m.security_status,
          createdAt: m.created_at,
          tags: ((m.creative_material_tags as Array<{ tag: string }>) ?? []).map((t) => t.tag),
          provenance: m.provenance_records as {
            origin: string;
            original_filename: string | null;
            sha256: string | null;
            received_at: string;
            source_url: string | null;
          } | null,
        }}
        url={url}
        file={obj}
        intake={intake.data}
        usedIn={arts}
        collections={collections.map((c) => ({ id: c.id, name: c.name }))}
        inCollections={(memberships.data ?? []).map((r) => r.collection_id)}
        similar={similar.map((s) => ({
          id: s.id,
          title: s.title,
          type: s.type,
          thumb: s.storage_object_id ? (thumbs[s.storage_object_id] ?? null) : null,
        }))}
      />
    </>
  );
}
