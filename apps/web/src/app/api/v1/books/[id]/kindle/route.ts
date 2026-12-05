import { after } from "next/server";
import { requireUuid, withApi } from "@/lib/api";
import { claimKindleSend, deliverToKindle } from "@/lib/books/service";
import { track } from "@/lib/telemetry";

export const maxDuration = 120;

/**
 * POST — send (or send again) one of your books to your Kindle address. The email goes after the response; the shelf
 * shows Sending, then Sent or what went wrong. A second ask while one is under way is refused.
 */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    const bookId = requireUuid(id, "book");
    const claim = await claimKindleSend(db, creatorId, bookId);
    if (claim) {
      after(async () => {
        const ok = await deliverToKindle(creatorId, bookId, claim.to);
        track(db, "book_sent_to_kindle", creatorId, { ok });
      });
    }
    return Response.json({ status: "sending" }, { status: 202 });
  },
  { feature: "books_enabled", rateLimit: 20 },
);
