-- Feedback / complaints become customer tickets in the WonderApps portal (Kunal, 29 Dec 2026). docs/feedback.md › Customer tickets.
-- Only the server writes these: creators keep insert on the same five columns as before.
alter table public.app_feedback
  add column ticket text check (char_length(ticket) <= 40),  -- the portal's number, once it has it
  add column ticket_tried_at timestamptz,                    -- set just before the first try, so a deletion knows the portal may have it
  add column ticket_stopped_at timestamptz;                  -- refused for good, or a week without an answer
create index app_feedback_no_ticket_idx on public.app_feedback(created_at) where ticket is null and ticket_stopped_at is null;

-- What the portal must still be asked to forget. Only the message's own id: whose it was is gone with the account.
create table public.feedback_ticket_forgets (
  ref uuid primary key,
  created_at timestamptz not null default now()
);
alter table public.feedback_ticket_forgets enable row level security;
revoke all on public.feedback_ticket_forgets from public, anon, authenticated;
grant select, insert, delete on public.feedback_ticket_forgets to service_role;

create or replace function app.feedback_ticket_forget()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.feedback_ticket_forgets(ref) values (old.id) on conflict (ref) do nothing;
  return old;
end $$;
revoke execute on function app.feedback_ticket_forget() from public, anon, authenticated;
create trigger app_feedback_forget after delete on public.app_feedback
  for each row when (old.ticket_tried_at is not null) execute function app.feedback_ticket_forget();
