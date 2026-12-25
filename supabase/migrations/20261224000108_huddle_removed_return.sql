-- Someone the host removed from a Huddle comes back only if the host lets them (Kunal, 24 Dec 2026).
-- Before this, anyone still inside could accept them, and they could ask again without end.
--
-- A removal is told from leaving by its stamp: huddle_remove_participant sets left_at a day back, while leaving and
-- going quiet never stamp it before last_seen_at. So the moment of removal is left_at + 1 day.

create or replace function public.huddle_request_join(p_huddle uuid, p_message text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := app.require_creator(); v_h public.huddles; v_id uuid;
begin
  select * into v_h from public.huddles where id = p_huddle;
  if not found or v_h.status <> 'live' then raise exception 'huddle is not live' using errcode = 'P0002'; end if;
  if v_h.discoverability = 'invite_only'
     and not exists (select 1 from public.huddle_invitations where huddle_id = p_huddle and invitee_creator_id = v_me) then
    raise exception 'huddle is not live' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.huddle_participants where huddle_id = p_huddle and creator_id = v_me and status in ('joined', 'joining')) then
    raise exception 'already a participant' using errcode = '23505';
  end if;
  -- Blocked by any current participant: not allowed.
  if exists (select 1 from public.huddle_participants p join public.creator_blocks b on b.blocker_creator_id = p.creator_id
             where p.huddle_id = p_huddle and p.status = 'joined' and b.blocked_creator_id = v_me) then
    raise exception 'huddle is not live' using errcode = 'P0002';
  end if;
  -- Removed, asked again, and the host said no: that is the end of it for this Huddle.
  if exists (select 1 from public.huddle_participants p
             join public.huddle_join_requests r on r.huddle_id = p.huddle_id and r.requester_creator_id = p.creator_id
             where p.huddle_id = p_huddle and p.creator_id = v_me and p.status = 'left' and p.left_at < p.last_seen_at
               and r.status = 'declined' and r.resolved_at > p.left_at + interval '1 day') then
    raise exception 'removed for good' using errcode = '42501';
  end if;
  insert into public.huddle_join_requests(huddle_id, requester_creator_id, message)
  values (p_huddle, v_me, nullif(trim(p_message), '')) returning id into v_id;
  perform app.huddle_log(p_huddle, 'HuddleJoinRequested', jsonb_build_object('requestId', v_id));
  return v_id;
end $$;

-- Only a joined participant (never the requester) can resolve a request; only the host, for someone they removed.
create or replace function public.huddle_resolve_request(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := app.require_creator(); v_r public.huddle_join_requests;
begin
  select * into v_r from public.huddle_join_requests where id = p_request for update;
  if not found or not app.is_huddle_participant(v_r.huddle_id) then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  if v_r.requester_creator_id = v_me then raise exception 'cannot resolve own request' using errcode = '42501'; end if;
  if v_r.status <> 'pending' then raise exception 'request already resolved' using errcode = '22023'; end if;
  if app.huddle_role(v_r.huddle_id) is distinct from 'host'
     and exists (select 1 from public.huddle_participants p
                 where p.huddle_id = v_r.huddle_id and p.creator_id = v_r.requester_creator_id
                   and p.status = 'left' and p.left_at < p.last_seen_at) then
    raise exception 'only the host can let them back in' using errcode = '42501';
  end if;

  update public.huddle_join_requests
    set status = case when p_approve then 'approved' else 'declined' end, resolved_at = now(), resolved_by_creator_id = v_me
    where id = p_request;
  if p_approve then
    -- last_seen_at restarts, or someone away for over 10 minutes would lapse before they could enter.
    insert into public.huddle_participants(huddle_id, creator_id, role, status)
    values (v_r.huddle_id, v_r.requester_creator_id, 'member', 'joining')
    on conflict (huddle_id, creator_id) do update set status = 'joining', left_at = null, last_seen_at = now();
    perform app.huddle_log(v_r.huddle_id, 'HuddleJoinApproved', jsonb_build_object('requestId', p_request));
  else
    perform app.huddle_log(v_r.huddle_id, 'HuddleJoinDeclined', jsonb_build_object('requestId', p_request));
  end if;
end $$;
