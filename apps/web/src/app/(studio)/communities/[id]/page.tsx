import { redirect } from "next/navigation";

const TAB: Record<string, string> = { forum: "topics", creations: "work", huddles: "topics", members: "members" };

/** An older link to a community: the same Creative Room, on the matching tab (docs/communities.md). */
export default async function CommunityRedirect({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; new?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const q = new URLSearchParams();
  const tab = sp.new === "topic" ? "topics" : TAB[sp.view ?? ""];
  if (tab) q.set("tab", tab);
  if (sp.new === "topic") q.set("new", "topic");
  redirect(`/rooms/${encodeURIComponent(id)}${q.size ? `?${q}` : ""}`);
}
