import { withApi } from "@/lib/api";

/** GET /api/version: which version answers here, so the release pipeline can tell when a new one is live (docs/releases.md). */
export const GET = withApi(async () => ({ version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || "local" }), { public: true });
