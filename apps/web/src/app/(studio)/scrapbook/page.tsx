import { listPosts } from "@wonder/creator-library";
import { PageTitle, KIT } from "@wonder/ui";
import { requireSession } from "@/lib/session";
import { pictureLinks } from "@/lib/picture-links";
import { ScrapbookFeed } from "./feed";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "Scrapbook" };

export default async function ScrapbookPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { db, creator } = await requireSession();
  const asked = (await searchParams).tab;
  const tab = asked === "following" || asked === "mine" ? asked : "everyone";
  const [feed, mats, pieces] = await Promise.all([
    listPosts(
      db,
      creator.id,
      tab === "following" ? { scope: "following", creatorId: creator.id } : tab === "mine" ? { scope: "creator", authorId: creator.id } : { scope: "everyone" },
      { links: pictureLinks },
    ),
    db.from("creative_materials").select("id, title, type").eq("creator_id", creator.id).eq("security_status", "clean").order("created_at", { ascending: false }).limit(30),
    db.from("artifacts").select("id, title, artifact_type").eq("creator_id", creator.id).neq("status", "archived").order("updated_at", { ascending: false }).limit(20),
  ]);
  return (
    <div className="mx-auto max-w-2xl lg:max-w-none">
      <BackLink home="/" homeLabel="Home" className="mb-1" />
      <PageTitle art={KIT.painted.blossomSprig} title="Scrapbook" subtitle="A place to write before it’s finished. Newest first, no likes, no rankings." />
      <ScrapbookFeed
        tab={tab}
        creatorId={creator.id}
        initial={feed}
        attachable={{
          materials: (mats.data ?? []).map((m) => ({ id: m.id, title: m.title || "Untitled", type: m.type })),
          pieces: (pieces.data ?? []).map((p) => ({ id: p.id, title: p.title, type: p.artifact_type })),
        }}
      />
    </div>
  );
}
