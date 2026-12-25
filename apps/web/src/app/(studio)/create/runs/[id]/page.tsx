import { getRunProgress } from "@wonder/creator-brain";
import { notFound } from "next/navigation";
import { platformReadiness } from "@/lib/platform-ai";
import { requireSession } from "@/lib/session";
import { RunView } from "./run-view";

export const metadata = { title: "Creation progress" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db } = await requireSession();
  const [progress, ai] = await Promise.all([getRunProgress(db, id).catch(() => null), platformReadiness()]);
  if (!progress) notFound();
  return <RunView initial={progress} providerLive={ai.live} />;
}
