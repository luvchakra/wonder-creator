-- Found by the whole-app permission sweep (tests/db/permission-sweep.test.ts, 23 Dec 2026): three community functions
-- could still be called by signed-out visitors, and one of them did what it was asked.
--
-- open_conversation_remove_reply compared the conversation's owner with app.current_creator_id(). For a signed-out caller
-- that is null, `owner <> null` is null rather than true, and the check never raised: anyone holding a reply's id could
-- remove it. The check now treats "nobody" as "not the owner", and none of the three is callable signed out.

create or replace function public.open_conversation_remove_reply(p_reply uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_conv uuid; v_owner uuid; v_author uuid; v_host boolean; v_me uuid := app.current_creator_id();
begin
  if v_me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select r.conversation_id, c.creator_id, r.creator_id into v_conv, v_owner, v_author
  from public.open_conversation_replies r join public.open_conversations c on c.id = r.conversation_id where r.id = p_reply;
  if v_conv is null then raise exception 'not found' using errcode = 'P0002'; end if;
  v_host := exists (select 1 from public.open_conversation_links l where l.conversation_id = v_conv and l.kind = 'project' and app.community_host(l.project_id));
  if v_owner is distinct from v_me and not app.is_moderator() and not v_host then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.open_conversation_replies set removed_at = now() where id = p_reply and removed_at is null;
  perform app.record_audit('community.reply_removed', 'open_conversation_reply', p_reply,
    jsonb_build_object('conversation', v_conv, 'by', case when v_owner = v_me then 'owner' when v_host then 'community_host' else 'moderator' end, 'reason', left(p_reason, 300)), null);
end
$$;

revoke execute on function public.open_conversation_remove_reply(uuid, text) from public, anon;
revoke execute on function public.open_conversation_moderate(uuid, boolean, text) from public, anon;
revoke execute on function public.open_conversation_link(uuid, text, uuid) from public, anon;
grant execute on function public.open_conversation_remove_reply(uuid, text) to authenticated, service_role;
grant execute on function public.open_conversation_moderate(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.open_conversation_link(uuid, text, uuid) to authenticated, service_role;
