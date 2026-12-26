-- Platform admin › Feature flags has two switches per feature (Kunal, 26 Dec 2026): one for platform administrators and
-- one for everyone else, so a feature can be tried on the live site before anyone else sees it. `enabled` is the users'
-- switch; `enabled_for_admins` is the administrators', and follows `enabled` while it is null. Both keep what was on.
alter table public.feature_flags add column enabled_for_admins boolean;
update public.feature_flags set enabled_for_admins = enabled;
