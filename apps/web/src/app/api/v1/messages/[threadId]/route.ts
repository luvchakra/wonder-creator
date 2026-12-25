import { getThread, sendDirectMessage } from "@wonder/creator-projects";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { emailPeople } from "@/lib/people-mail";

/** The email about a message waits a little first, to see whether it gets read (lib/people-mail.ts). */
export const maxDuration = 90;

/** Messages in a conversation, newest last (`before` pages back). */
export const GET = withApi<{ threadId: string }>(async ({ db, creatorId, req }, { threadId }) =>
  getThread(db, creatorId, requireUuid(threadId, "conversation"), { before: req.nextUrl.searchParams.get("before") ?? undefined }),
);

/** Send a message (optionally about a project or piece you can both open). */
export const POST = withApi<{ threadId: string }>(
  async ({ db, creatorId, req }, { threadId }) => {
    const thread = requireUuid(threadId, "conversation").toLowerCase();
    const [id, people] = await Promise.all([
      sendDirectMessage(db, creatorId, thread, await readJson(req)),
      db.from("direct_threads").select("creator_a, creator_b").eq("id", thread).maybeSingle(),
    ]);
    if (people.data) emailPeople({ to: [people.data.creator_a, people.data.creator_b], from: creatorId, kind: "messages", subject: thread, did: "sent you a message", open: "Read it and reply", path: `/messages/${thread}` });
    return { id };
  },
  { rateLimit: 60 },
);
