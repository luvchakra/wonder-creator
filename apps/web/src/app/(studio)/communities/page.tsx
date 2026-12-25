import { redirect } from "next/navigation";

/** /communities — Communities and Creative Rooms are one feature (owner, 25 Dec 2026; docs/communities.md). */
export default function CommunitiesIndex() {
  redirect("/rooms");
}
