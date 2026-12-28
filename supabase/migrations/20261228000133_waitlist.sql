-- The waitlist (Kunal, 28 Dec 2026; docs/coming-soon.md): an email address someone leaves while sign-up says Coming soon, so they
-- can be told when it opens. Nothing else about them is kept. Only the server reads or writes it, for platform administrators.
-- The pattern keeps out anything a spreadsheet could run when the list is downloaded.
create table public.waitlist (
  email text primary key check (char_length(email) <= 200 and email = lower(email) and email ~ '^[a-z0-9_][^\s@,;"<>]*@[^\s@,;"<>]+\.[^\s@,;"<>]+$'),
  created_at timestamptz not null default now()
);
create index waitlist_created_idx on public.waitlist (created_at desc);
alter table public.waitlist enable row level security;
revoke all on public.waitlist from public, anon, authenticated;
grant select, insert, delete on public.waitlist to service_role;

-- Retention: an address goes after 12 months. (Same function as before, plus that one line.)
create or replace function app.run_retention()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb := '{}'::jsonb;
  n bigint;
begin
  delete from public.ai_proposals where status in ('expired', 'rejected', 'cancelled', 'failed', 'executed') and created_at < now() - interval '90 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('ai_proposals', n);
  delete from public.ai_proposals where status = 'pending' and expires_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('ai_proposals_expired', n);
  delete from public.artifact_shares where expires_at is not null and expires_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('artifact_shares', n);
  delete from public.open_conversation_replies where deleted_at is not null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('conversation_replies_deleted', n);
  delete from public.moment_references where deleted_at is not null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('moment_references_deleted', n);
  delete from public.moment_connections where expires_at is not null and expires_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('moment_connections', n);
  delete from public.jobs where status in ('succeeded', 'dead') and updated_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('jobs', n);
  delete from public.capture_receipts where created_at < now() - interval '90 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('capture_receipts', n);
  delete from public.rate_limit_counters where window_start < now() - interval '1 day';
  get diagnostics n = row_count; result := result || jsonb_build_object('rate_limit_counters', n);
  delete from public.privacy_requests where closed_at is not null and closed_at < now() - interval '3 years';
  get diagnostics n = row_count; result := result || jsonb_build_object('privacy_requests', n);
  delete from public.source_context_records where expires_at is not null and expires_at < now();
  get diagnostics n = row_count; result := result || jsonb_build_object('source_context_records', n);
  delete from public.context_candidates where expires_at < now() and state <> 'imported';
  get diagnostics n = row_count; result := result || jsonb_build_object('context_candidates', n);
  delete from public.source_sync_jobs where status in ('completed', 'partially_complete', 'cancelled', 'failed') and updated_at < now() - interval '30 days';
  get diagnostics n = row_count; result := result || jsonb_build_object('source_sync_jobs', n);
  delete from public.contact_messages where created_at < now() - interval '12 months';
  get diagnostics n = row_count; result := result || jsonb_build_object('contact_messages', n);
  delete from public.waitlist where created_at < now() - interval '12 months';
  get diagnostics n = row_count; result := result || jsonb_build_object('waitlist', n);
  perform app.record_audit('retention.run', 'system', null, result, null);
  return result;
end $$;
revoke execute on function app.run_retention() from public, anon, authenticated;
