-- Platform connections: the outgoing mailbox (owner, 10 Dec 2026: Send to Kindle showed "Not sent" because no mailbox
-- was set in the hosting dashboard; keys belong in Settings › Platform connections instead). The same SMTP mailbox
-- sends books to Kindle and Contact-page notes. Values live in Vault like the others; environment variables stay a
-- fallback. Names only: the table, functions and policies are unchanged.

alter table public.platform_connections drop constraint platform_connections_name_check;
alter table public.platform_connections add constraint platform_connections_name_check check (name in (
  'youtube_api_key', 'instagram_access_token', 'instagram_user_id', 'video_model', 'video_api_key',
  'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'kindle_from_email'
));
