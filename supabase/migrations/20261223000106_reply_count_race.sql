-- Replies sent at the same moment could leave a conversation's reply count short (tests/db/races.test.ts): each recount
-- ran without seeing the other's reply, and the last to finish won. The conversation is now locked first, so the count is
-- taken after the other reply is in. "No key update" because each insert already holds the weaker foreign-key lock on it:
-- a full lock there would have two replies waiting for each other.

create or replace function app.open_conversation_recount()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id uuid := coalesce(new.conversation_id, old.conversation_id);
begin
  perform 1 from public.open_conversations c where c.id = v_id for no key update;
  update public.open_conversations c set
    reply_count = (select count(*) from public.open_conversation_replies r where r.conversation_id = v_id and r.deleted_at is null and r.removed_at is null),
    participant_count = 1 + (select count(distinct r.creator_id) from public.open_conversation_replies r where r.conversation_id = v_id and r.deleted_at is null and r.removed_at is null and r.creator_id <> c.creator_id),
    last_reply_at = (select max(r.created_at) from public.open_conversation_replies r where r.conversation_id = v_id and r.deleted_at is null and r.removed_at is null)
  where c.id = v_id;
  return null;
end
$$;
