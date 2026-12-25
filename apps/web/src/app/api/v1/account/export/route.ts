import { audit, log } from "@wonder/core";
import { z } from "zod";
import { withApi } from "@/lib/api";
import { FILE_KEY, planParts } from "@/lib/data-export/plan";
import { exportEntries, ownFiles } from "@/lib/data-export/service";
import { streamOf, zipBytes } from "@/lib/data-export/zip";

export const maxDuration = 300;

const key = z.string().regex(FILE_KEY, "That download link isn't complete. Start again from Settings.").optional();
const query = z.object({ part: z.coerce.number().int().min(1).max(10_000).default(1), after: key, upto: key });

/**
 * Personal-data export (GDPR Art. 15 and 20; DPDP §11): every table holding the creator's rows as machine-readable JSON,
 * with the creator's own files, as a .zip. RLS guarantees only their own rows; EXPORT_TABLES is checked against the schema
 * in tests/db/privacy.test.ts. A large account comes in parts (`parts/route.ts`); with no range this is the first.
 */
export const GET = withApi(async ({ db, creatorId, requestId, req }) => {
  const { part, after, upto } = query.parse(Object.fromEntries(req.nextUrl.searchParams));
  const files = await ownFiles(db, creatorId);
  const range = after || upto ? { after: after ?? null, upto: upto ?? null } : planParts(files)[0];
  await audit(db, { action: "account.exported", objectType: "creator", objectId: creatorId, requestId, metadata: { part } });
  const body = streamOf(zipBytes(exportEntries(db, creatorId, files, range)), (e) =>
    log("error", "account.export_failed", { requestId, part, error: e instanceof Error ? `${e.message} ${e.cause instanceof Error ? e.cause.message : ""}`.trim() : "unknown" }),
  );
  return new Response(body, {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="wonder-creator-export${part > 1 ? `-part-${part}` : ""}.zip"`, "cache-control": "no-store" },
  });
}, { rateLimit: 20 });
