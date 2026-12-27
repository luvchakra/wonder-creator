/**
 * GET /api/version: which version answers here, so the release pipeline can tell when a new one is live (docs/releases.md).
 * It asks every few seconds, so the answer is written once, at build time: no server work, and each version has its own.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json({ version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || "local" });
}
