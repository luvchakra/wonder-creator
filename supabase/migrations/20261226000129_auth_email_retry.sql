-- An account email that didn't go out is tried again, and the team hears when it never does (CREATOR-83, docs/sign-in-emails.md).
-- Supabase Auth has its answer before the email is sent, so nobody else would notice.
create extension if not exists pg_cron;

-- What is still on its way: a row goes when the app says its email was sent. `body` holds a one-time link's token, as
-- auth.one_time_tokens does; it is gone within minutes, sent or not. A row with `alert` tells the administrators instead.
create table app.auth_emails (
  id uuid primary key default gen_random_uuid(),
  body jsonb not null,
  alert boolean not null default false,
  request_id bigint,
  tries integer not null default 0,
  tried_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table app.auth_emails enable row level security;
revoke all on app.auth_emails from public, anon, authenticated, service_role;

-- Signs one (Standard Webhooks) and leaves it with pg_net. False without a secret.
create or replace function app.auth_email_push(p_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_secret text;
  v_id text := gen_random_uuid()::text;
  v_at text := floor(extract(epoch from clock_timestamp()))::bigint::text;
  v_body jsonb;
  v_request bigint;
begin
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'auth_email_hook_secret';
  if v_secret is null then return false; end if;
  select e.body into v_body from app.auth_emails e where e.id = p_id;
  v_request := net.http_post(
    url := 'https://creator.wonderapps.biz/api/v1/auth-email',
    body := v_body,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'webhook-id', v_id,
      'webhook-timestamp', v_at,
      'webhook-signature', 'v1,' || encode(extensions.hmac(
        convert_to(v_id || '.' || v_at || '.' || v_body::text, 'UTF8'),
        decode(regexp_replace(v_secret, '^(v1,)?whsec_', ''), 'base64'),
        'sha256'), 'base64')),
    timeout_milliseconds := 60000);
  update app.auth_emails e set request_id = v_request, tries = e.tries + 1, tried_at = now() where e.id = p_id;
  return true;
end $$;

create or replace function app.send_auth_email(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_new uuid;
  -- Only what the email needs leaves the database. The text signed is the text pg_net sends.
  v_body jsonb := jsonb_build_object(
    'user', jsonb_build_object('email', event #> '{user,email}', 'new_email', event #> '{user,new_email}'),
    'email_data', jsonb_build_object(
      'email_action_type', event #> '{email_data,email_action_type}',
      'token_hash', event #> '{email_data,token_hash}',
      'token_hash_new', event #> '{email_data,token_hash_new}'));
begin
  -- Asked for again: the earlier link no longer works, so it isn't tried again.
  delete from app.auth_emails e where not e.alert and e.body #> '{user,email}' = v_body #> '{user,email}'
    and e.body #> '{email_data,email_action_type}' = v_body #> '{email_data,email_action_type}';
  insert into app.auth_emails(body) values (v_body) returning id into v_new;
  if not app.auth_email_push(v_new) then
    delete from app.auth_emails e where e.id = v_new;
    return jsonb_build_object('error', jsonb_build_object('http_code', 500, 'message', 'The email could not be sent.'));
  end if;
  return '{}'::jsonb;
end $$;

-- Every minute: clears what was sent and tries the rest again, three times in all. After that it is in App errors, and the
-- administrators are emailed as soon as the app can (tried every ten minutes for a day).
create or replace function app.auth_emails_check()
returns void language plpgsql security definer set search_path = ''
as $$
declare v app.auth_emails; v_status integer; v_said text; v_answered boolean; v_told record;
begin
  for v in select * from app.auth_emails e order by e.created_at limit 50 for update skip locked loop
    select r.status_code, r.content into v_status, v_said from net._http_response r where r.id = v.request_id;
    v_answered := found;
    -- Refused on purpose: the test site's request for someone outside the team (`sendAuthMail`).
    if v_status between 200 and 299 or (v_status = 403 and v_said like '%only emails its own team%') then
      delete from app.auth_emails e where e.id = v.id;
    -- Still on its way. pg_net gives up after a minute.
    elsif not v_answered and v.tried_at > now() - interval '90 seconds' then
      continue;
    elsif v.alert then
      if v.created_at < now() - interval '1 day' then
        delete from app.auth_emails e where e.id = v.id;
      elsif v.tried_at < now() - interval '10 minutes' then
        perform app.auth_email_push(v.id);
      end if;
    elsif v.tries < 3 and app.auth_email_push(v.id) then
      continue;
    else
      delete from app.auth_emails e where e.id = v.id;
      select * into v_told from public.app_error_record('auth_mail.undelivered', 'mail.account_email_undelivered', null,
        case when v_status is null then 'No answer from the app' else 'The app answered ' || v_status end, null, 1);
      if v_told.tell then
        insert into app.auth_emails(body, alert) values (jsonb_build_object('undelivered', v_told.seen), true) returning id into v.id;
        perform app.auth_email_push(v.id);
      end if;
    end if;
  end loop;
  -- pg_cron keeps a line for every run, for ever.
  if extract(minute from now()) = 0 then
    delete from cron.job_run_details d where d.end_time < now() - interval '1 day';
  end if;
end $$;

revoke execute on function app.auth_email_push(uuid), app.auth_emails_check() from public, anon, authenticated, service_role;

select cron.schedule('auth-emails-check', '* * * * *', 'select app.auth_emails_check()');
