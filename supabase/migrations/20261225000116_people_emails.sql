-- Emails about direct messages, invitations and licence requests (CREATOR-23). docs/people-emails.md.

-- Each creator's own switches. No row means both are on.
create table public.email_preferences (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  messages boolean not null default true,
  invitations boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.email_preferences enable row level security;
create policy email_preferences_read on public.email_preferences for select to authenticated using (creator_id = (select app.current_creator_id()));
create policy email_preferences_insert on public.email_preferences for insert to authenticated with check (creator_id = (select app.current_creator_id()));
create policy email_preferences_update on public.email_preferences for update to authenticated
  using (creator_id = (select app.current_creator_id())) with check (creator_id = (select app.current_creator_id()));
revoke all on public.email_preferences from anon, authenticated;
grant select, insert, update on public.email_preferences to authenticated;

-- What each person was last emailed about, so nothing is sent twice. Never the address or anyone's words. The server
-- removes rows after 30 days (lib/people-mail.ts › purgeEmailNotices).
create table public.email_notices (
  creator_id uuid not null references public.creators(id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 120),
  sent_at timestamptz not null default now(),
  primary key (creator_id, subject)
);
create index email_notices_sent_idx on public.email_notices(sent_at);
alter table public.email_notices enable row level security;
-- No policies and no grants: only the service role reaches it.
revoke all on public.email_notices from anon, authenticated;

-- Whether to email somebody now, decided and recorded in one step, with the address and the sender's name to use. No row
-- means don't: switched off, blocked either way, an unconfirmed address, already told, or 20 emails in a day.
--  messages:    p_subject is the thread. Only while something from the sender is unread, and once until it is read (or a week).
--  invitations: p_subject names the invitation. Once a day for the same one.
create or replace function public.email_notice_claim(p_to uuid, p_from uuid, p_kind text, p_subject text)
returns table (email text, sender text)
language plpgsql security definer set search_path = ''
as $$
declare v_email text; v_sender text; v_read timestamptz; v_again timestamptz; v_n integer;
begin
  if p_kind not in ('messages', 'invitations') then raise exception 'invalid kind' using errcode = '22023'; end if;
  if p_to is null or p_from is null or p_to = p_from or app.blocked_between(p_to, p_from) then return; end if;
  -- One at a time per person, so the daily cap holds when several arrive together.
  select u.email into v_email
  from public.creators c join auth.users u on u.id = c.user_id
  where c.id = p_to and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())
  for no key update of c;
  if coalesce(v_email, '') = '' then return; end if;
  if exists (select 1 from public.email_preferences e where e.creator_id = p_to and not case p_kind when 'messages' then e.messages else e.invitations end) then return; end if;
  if (select count(*) from public.email_notices n where n.creator_id = p_to and n.sent_at > now() - interval '1 day') >= 20 then return; end if;

  v_again := now() - interval '1 day';
  if p_kind = 'messages' then
    select r.last_read_at into v_read from public.direct_thread_reads r where r.thread_id = p_subject::uuid and r.creator_id = p_to;
    if not exists (
      select 1 from public.direct_threads t join public.direct_messages m on m.thread_id = t.id
      where t.id = p_subject::uuid and p_to in (t.creator_a, t.creator_b) and m.creator_id = p_from and m.created_at > coalesce(v_read, '-infinity')
    ) then return; end if;
    v_again := greatest(now() - interval '7 days', coalesce(v_read, '-infinity'));
  end if;

  insert into public.email_notices as n (creator_id, subject) values (p_to, p_kind || ':' || p_subject)
  on conflict (creator_id, subject) do update set sent_at = now() where n.sent_at < v_again;
  get diagnostics v_n = row_count;
  if v_n = 0 then return; end if;

  -- A private profile's name isn't put in an email.
  select nullif(trim(c.display_name), '') into v_sender from public.creators c where c.id = p_from and c.visibility <> 'private';
  return query select v_email, v_sender;
end $$;
revoke execute on function public.email_notice_claim(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.email_notice_claim(uuid, uuid, text, text) to service_role;
