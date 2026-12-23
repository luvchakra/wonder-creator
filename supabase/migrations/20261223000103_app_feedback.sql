-- Feedback on Wonder Creator (owner, 23 Dec 2026: "create option for users to provide feedback on the features,
-- functionalities, idea, issues, comments of the application"). docs/feedback.md.
-- A creator writes it from the Feedback page and sees what they sent and where it stands. It can't be changed after it is
-- sent, and where it stands is the team's to say: platform administrators read and answer it through the server
-- (service role, after the administrator check). Nobody else ever sees it. It goes with the account.
create table public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  -- Made on the sender's device for each piece of feedback, so a double tap or a retry lands once.
  client_id uuid not null,
  kind text not null check (kind in ('feature', 'how_it_works', 'idea', 'issue', 'comment')),
  message text not null check (char_length(btrim(message, E' \t\r\n')) >= 5 and char_length(message) <= 4000),
  -- The page they came from: a path in this app, never a query, a fragment or another site.
  page text check (page is null or (char_length(page) <= 200 and page ~ '^/([^/?#\s\\][^?#\s\\]*)?$')),
  status text not null default 'received' check (status in ('received', 'planned', 'done', 'closed')),
  -- Set by the server: when the status last changed, and when the team was emailed (if a mailbox is connected).
  status_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, client_id)
);
create index app_feedback_creator_idx on public.app_feedback(creator_id, created_at desc);
create index app_feedback_created_idx on public.app_feedback(created_at desc, id desc);
create index app_feedback_status_idx on public.app_feedback(status, created_at desc, id desc);

alter table public.app_feedback enable row level security;
create policy app_feedback_read on public.app_feedback for select to authenticated using (creator_id = (select app.current_creator_id()));
create policy app_feedback_insert on public.app_feedback for insert to authenticated with check (creator_id = (select app.current_creator_id()));

revoke all on public.app_feedback from anon, authenticated;
grant select on public.app_feedback to authenticated;
grant insert (creator_id, client_id, kind, message, page) on public.app_feedback to authenticated;

-- Where a piece of feedback stands. The server has checked the caller is a platform administrator; the change and its
-- audit entry (who, which, from and to; never the words) happen together. Returns nothing when there is no such row.
create or replace function public.app_feedback_set_status(p_creator uuid, p_id uuid, p_status text)
returns table (id uuid, status text, status_at timestamptz) language plpgsql security definer set search_path = ''
as $$
declare v_old text;
begin
  select f.status into v_old from public.app_feedback f where f.id = p_id for update;
  if v_old is null then return; end if;
  if v_old is distinct from p_status then
    update public.app_feedback f set status = p_status, status_at = now() where f.id = p_id;
    insert into public.audit_logs(tenant_id, actor_user_id, actor_creator_id, action, object_type, object_id, metadata)
    select c.tenant_id, c.user_id, c.id, 'admin.feedback_status', 'app_feedback', p_id, jsonb_build_object('from', v_old, 'to', p_status)
    from public.creators c where c.id = p_creator;
  end if;
  return query select f.id, f.status, f.status_at from public.app_feedback f where f.id = p_id;
end $$;
revoke execute on function public.app_feedback_set_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.app_feedback_set_status(uuid, uuid, text) to service_role;
