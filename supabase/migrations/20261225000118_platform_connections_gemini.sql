-- Platform connections: the app's own Gemini keys (owner, 25 Dec 2026: set them in the platform admin page, not in the
-- hosting dashboard). One for CreativeMind (writing, transcription, search indexing) and an optional one for pictures.
-- Values live in Vault like the others; environment variables stay a fallback. Names only: the table, functions and
-- policies are unchanged.

alter table public.platform_connections drop constraint platform_connections_name_check;
alter table public.platform_connections add constraint platform_connections_name_check check (name in (
  'gemini_api_key', 'gemini_image_api_key',
  'youtube_api_key', 'instagram_access_token', 'instagram_user_id', 'video_model', 'video_api_key',
  'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'kindle_from_email'
));
