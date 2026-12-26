-- Sign-up, password reset and email change messages are written and sent by the app (CREATOR-83, docs/sign-in-emails.md).
-- Supabase Auth gives a web address 5 seconds to answer and refuses the sign-up when it doesn't; the app needs longer after a
-- quiet spell. So Auth calls this function instead: it signs the request (Standard Webhooks) and leaves it with pg_net, which
-- sends it once the sign-up is saved and can wait. Nothing calls it until the hook is switched on in Authentication › Hooks.
create extension if not exists pg_net with schema extensions;

create or replace function app.send_auth_email(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_secret text;
  v_id text := gen_random_uuid()::text;
  v_at text := floor(extract(epoch from clock_timestamp()))::bigint::text;
  -- Only what the email needs leaves the database. The text signed here is the text pg_net sends.
  v_body jsonb := jsonb_build_object(
    'user', jsonb_build_object('email', event #> '{user,email}', 'new_email', event #> '{user,new_email}'),
    'email_data', jsonb_build_object(
      'email_action_type', event #> '{email_data,email_action_type}',
      'token_hash', event #> '{email_data,token_hash}',
      'token_hash_new', event #> '{email_data,token_hash_new}'));
begin
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'auth_email_hook_secret';
  if v_secret is null then
    return jsonb_build_object('error', jsonb_build_object('http_code', 500, 'message', 'The email could not be sent.'));
  end if;
  perform net.http_post(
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
    timeout_milliseconds := 30000);
  return '{}'::jsonb;
end $$;

-- The auth server alone may call it: it sends email from the app's mailbox.
revoke execute on function app.send_auth_email(jsonb) from public, anon, authenticated, service_role;
grant usage on schema app to supabase_auth_admin;
grant execute on function app.send_auth_email(jsonb) to supabase_auth_admin;
