import { getCollection, signedUrlsFor } from "@wonder/creator-library";
import { getConversation, listConversations } from "@wonder/creator-talk";
import { platformReadiness } from "@/lib/platform-ai";
import { requireSession } from "@/lib/session";
import { Talk } from "./talk";

export const metadata = { title: "Create" };

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ c?: string; prompt?: string; artifact?: string; material?: string; materials?: string; collection?: string; project?: string }> }) {
  const { db, creator } = await requireSession();
  const sp = await searchParams;
  const [conversations, ai] = await Promise.all([listConversations(db, 40), platformReadiness()]);
  const cid = sp.c && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;
  const convo = cid ? await getConversation(db, cid).catch(() => null) : null;

  const attachments = (convo?.messages ?? []).flatMap((m) => (m.conversation_attachments as Array<{ material_id: string | null; artifact_id: string | null }>) ?? []);
  // Starting from a collection (only for a new conversation): its active materials, in the collection's order.
  const collectionId = !cid && sp.collection && /^[0-9a-f-]{36}$/i.test(sp.collection) ? sp.collection : null;
  const fromCollection = collectionId ? await getCollection(db, collectionId).catch(() => null) : null;
  const collectionMaterials = (fromCollection?.items ?? []).filter((m) => m.status === "active").slice(0, 12).map((m) => m.id);
  const listed = (sp.materials ?? "").split(",").slice(0, 12);
  const preselected = [...new Set([sp.material, ...listed, ...collectionMaterials].filter((x): x is string => !!x && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 12);
  const materialIds = [...new Set([...attachments.map((a) => a.material_id).filter((x): x is string => !!x), ...preselected])];
  const { data: mats } = materialIds.length
    ? await db.from("creative_materials").select("id, type, title, text_content, storage_object_id, metadata, source_url, created_at, processing_state").in("id", materialIds)
    : { data: [] };
  const urls = await signedUrlsFor(db, (mats ?? []).map((m) => m.storage_object_id));
  // A conversation keeps its project; a new one can start in a project (the creator's own, checked again on send).
  const projectId = convo ? convo.conversation.project_id : sp.project && /^[0-9a-f-]{36}$/i.test(sp.project) ? sp.project : null;
  const project = projectId ? (await db.from("projects").select("id, title").eq("id", projectId).maybeSingle()).data : null;
  const artifactId = sp.artifact && /^[0-9a-f-]{36}$/i.test(sp.artifact) ? sp.artifact : null;
  const focusArtifact = artifactId ? (await db.from("artifacts").select("id, title, artifact_type").eq("id", artifactId).maybeSingle()).data : null;

  return (
    <Talk
      key={convo?.conversation.id ?? "new"}
      conversations={conversations.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updated_at }))}
      conversation={convo ? { id: convo.conversation.id, title: convo.conversation.title } : null}
      initialMessages={(convo?.messages ?? []).map((m) => ({
        id: m.id,
        role: m.role as "creator" | "brain",
        kind: m.kind,
        content: m.content,
        payload: m.payload as Record<string, unknown>,
        createdAt: m.created_at,
        materialIds: ((m.conversation_attachments as Array<{ material_id: string | null }>) ?? []).map((a) => a.material_id).filter((x): x is string => !!x),
      }))}
      materials={Object.fromEntries((mats ?? []).map((m) => [m.id, { ...m, previewUrl: m.storage_object_id ? urls[m.storage_object_id] ?? null : null }]))}
      preselectedMaterialIds={preselected}
      focusArtifact={focusArtifact}
      focusCollection={fromCollection ? { id: fromCollection.collection.id, name: fromCollection.collection.name } : null}
      project={project}
      prompt={sp.prompt?.slice(0, 500)}
      creatorName={creator.display_name}
      offline={!ai.live}
    />
  );
}
