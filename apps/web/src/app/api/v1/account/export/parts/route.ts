import { withApi } from "@/lib/api";
import { partHref, planParts } from "@/lib/data-export/plan";
import { ownFiles } from "@/lib/data-export/service";

/** GET /api/v1/account/export/parts — how many downloads the export takes, and the address of each. */
export const GET = withApi(async ({ db, creatorId }) => ({ parts: planParts(await ownFiles(db, creatorId)).map((p) => ({ part: p.part, files: p.files, bytes: p.bytes, href: partHref(p) })) }), { rateLimit: 20 });
