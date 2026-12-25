import { inviteToConversation } from "@wonder/creator-community";
import { z } from "zod";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { emailConversationInvites } from "@/lib/people-mail";

/** POST `{creatorIds}` — owner adds people to a Limited conversation (only people they may see; never across a block). */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId, req }, { id }) => {
    const { creatorIds } = z.object({ creatorIds: z.array(z.string().uuid()).min(1).max(20) }).parse(await readJson(req));
    const conversation = requireUuid(id, "conversation");
    const added = await inviteToConversation(db, conversation, creatorIds);
    if (added) emailConversationInvites(creatorId, conversation, creatorIds);
    return { added };
  },
  { feature: "open_conversations_enabled", rateLimit: 20 },
);
