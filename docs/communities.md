# Communities and Creative Rooms: one feature

**Owner, 25 Dec 2026: "Merge community and creative room features into one feature."** (Migration 124.)

* **One thing, one name.** Everything is a **Creative Room** (`projects`). "Community" is no longer a word people see for
  a kind of place; it stays in code (`creator-community`, `community_*` functions, `/api/v1/communities`).
* **One choice.** Every Room is **Private** (the default), **Unlisted** or **Public**; `projects.community_privacy` is never
  null. Its owner changes it from the line under the Room's name. Opening a Private Room says what others will see.
* **One list, `/rooms`**: invitations, search, *Latest in your Rooms*, your Rooms, *Discover* (Public ones, latest activity first).
* **One page, `/rooms/[id]`**: Topics, Overview, Work, Tasks, Chat, Contributions, Rights. An Unlisted or Public Room opens
  on Topics; a Private one, or one made of parts, opens on Overview. A Private Room has Topics once it has a crew.
* **From outside** (`visitor-view.tsx`), an open Room shows its name, brief, pictures, members and topics, and Join. Never its
  work, tasks, chat, budget or rights. An invited person is sent to the invitation's own page to answer.
* **Nobody gained sight of anything.** Existing Rooms became Private, with the same readers as before. An invitation past its
  date opens nothing.
* **Where a Room came from isn't a topic.** The conversation a Room was started from is linked as `kind = 'origin'`: it keeps
  its own audience. Only a conversation's author can make it a topic.
* **Old addresses**: `/communities`, `/communities/[id]` and `/pulse?filter=communities` lead to the Room pages.
* **Undoing it**: `app.room_merge_backup` lists the Rooms that had no privacy set and the links that changed kind.
* `communities_enabled` off leaves Private Rooms only: no topics, privacy choice, Discover or outside view.

Below is how the open side of a Room came to be. Where it differs from the list above, the list above wins.


Owner brief, 2 Oct 2026: interest-based communities, with topics and posts, in the spirit of Orkut. Owner, 3 Oct 2026:
Public, Unlisted and Private communities; only members add anything; communities easy to find from Home.
Built from what already exists. No new community tables, no new global navigation, no likes, follower counts or ranking.

## Terms

| Orkut term | What it is in Wonder Creator |
|---|---|
| Community | A Creative Room (`projects`) with `community_privacy` set: `public`, `unlisted` or `private` |
| Members | The room's crew (`crew_members`, `status = 'active'`) |
| Owner · Moderators | The crew's `owner` · `admin` members |
| Forum | The Open Conversations linked to the room (`open_conversation_links`, `kind = 'project'`) |
| Topic · Post | An Open Conversation · its replies |
| Huddles | Live Huddles started from the community's topics (the name stays Huddle) |
| Creations | Work members shared with the room's crew |

UI terms change in the presentation layer only. Tables, routes and APIs keep their names. The older open space for
conversations, asks and people (`/pulse`, the `creator-community` package) is called **Pulse** in the UI from
2 Oct 2026, so "Community" means only these communities.

## Rules

* **Privacy** (owner, 3 Oct 2026; migration 081 replaces 077's "always public"):
  * **Public**: listed and searchable (`community_list`); anyone signed in sees it and joins.
  * **Unlisted**: never listed or searched; anyone with the link sees it and joins. Its topics open from a link but are
    never listed to non-members (Pulse filters them with `open_conversations_unlisted_for_me`).
  * **Private**: only members (and people its hosts invited) see it; others get "not found". People join by
    invitation (the crew invite; joining accepts it). Its topics are members-only (`can_view_conversation`).
  * Only the owner opens a room as a community or changes its privacy (`community_set_privacy`, audited
    `community.opened` / `community.privacy_changed`). A community stays one; it can go Private. `projects.visibility`
    stays as a mirror (`discoverable` exactly when Public).
* **Members only** (owner, 3 Oct 2026: "do not allow someone to add anything in a community unless they have joined
  it"). Starting a topic, posting, sharing a Creation in a post and starting a Huddle from a topic all need membership
  of a community the topic is in, enforced in the database (`can_reply_conversation`, `open_conversation_link`); the
  app asks `open_conversation_can_add` and offers **Join** instead of a reply box. Huddles from an Unlisted or Private
  community's topic are invite-only, inviting the topic's people.
* **Topics stay with their community.** A `limited` topic can't join a community, and a topic in one can't be narrowed
  to `limited`.
* **Every Room is Private until its owner opens it.** Reads of the `projects` table
  stay owner + crew only.
* **Safe fields only.** Non-members see a community through security-definer functions (`community_list`,
  `community_card`, `community_members`) that return its name, what it's about, cover, owner and members. Budget, rights
  notes and goals stay with the crew. Nobody blocked by, or blocking, the owner sees the community.
* **Join.** `community_join` adds a member (Public, Unlisted, or an invited person for Private), creating the crew if
  needed. Someone the hosts removed can't rejoin. Leaving uses `crew_leave`; the owner can't leave.
* **Topics.** Members start topics (`startTopic`, then `open_conversation_link`). Members can link only their own topics.
* **Moderation.** The owner and moderators take a topic out of the forum (`community_remove_topic`; the topic stays with
  its author) and remove posts in its topics (`open_conversation_remove_reply`, audited `by: community_host`).
* **Profile picture** (owner, 2 Oct 2026). Every community has a face: the picture its owner or a moderator chose
  (migration 080, `community_set_avatar`; it must be the setter's own clean image, made a 512px square WebP with
  metadata stripped), or a painted monogram. It shows on the community page (hosts change it from the camera on the
  picture), in community lists and beside "In ‹community›" on topics, and can be chosen when starting a community. It
  belongs to the Community: when the owner or moderator who chose it deletes their account, it passes to the owner.
* **What's new to a member** (owner, 25 Dec 2026: "make this more useful from a community member perspective"; migration
  123). `community_topics_for_me` returns the latest topics of the communities the viewer belongs to, each with its last
  post and whether it is new: someone else posted after the viewer last read it, or after they joined. Private to the
  reader; a mark, never a count. Muted and blocked people are left out. Private communities' topics go to members only.
* **No popularity.** Lists are ordered by latest activity. No likes, follower counts, trending or ranking.

## Where it lives

* Database: migrations `20261002000077_communities.sql`, `…080_community_avatar.sql`, `20261003000081_community_privacy.sql`;
  tests `tests/db/communities.test.ts`.
* Domain: `packages/creator-community/src/communities.ts`.
* API: `/api/v1/communities` (list, start with `privacy`), `/api/v1/communities/:id` (read; PATCH `{privacy}` opens a
  room as a community or changes its privacy), `join`, `leave`,
  `topics`, `topics/:topicId` (remove). Flag `communities_enabled`.
* UI: `apps/web/src/app/(studio)/rooms/`, `components/rooms/room-topics.tsx`, `components/community/`. Home has one row, Creative Rooms.
* Palette (`page: "community"`): a Room seen from outside. Inside, it is `page: "room"`.
* E2E: `e2e/communities.spec.ts`.
