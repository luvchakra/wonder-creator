import { sharedSpaces } from "@wonder/creator-projects";
import { withApi } from "@/lib/api";

/** The caller's Creative Rooms and Communities that other people are in, asked before their account is deleted. */
export const GET = withApi(async ({ db }) => ({ spaces: await sharedSpaces(db) }));
