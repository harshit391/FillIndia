-- FillIndia: share your map (public profile at /u/<handle>, private link at /s/<token>).
-- Run once in the Supabase dashboard (SQL Editor -> New query -> Run), after
-- 20261230000000_google_users.sql. It only adds columns; nothing is dropped.
-- Everything is off by default: a profile is visible only after its owner turns it on.

alter table public.app_users
  add column if not exists handle         text,
  add column if not exists profile_public boolean not null default false,
  add column if not exists share_token    text,
  add column if not exists public_name    text,
  add column if not exists show_photo     boolean not null default true,
  add column if not exists show_trips     boolean not null default true;

-- Handles are stored lowercase, 3-20 of a-z, 0-9 and _ (also validated in the app).
alter table public.app_users
  drop constraint if exists app_users_handle_format,
  add constraint app_users_handle_format check (handle is null or handle ~ '^[a-z0-9_]{3,20}$');

alter table public.app_users
  drop constraint if exists app_users_public_name_length,
  add constraint app_users_public_name_length check (public_name is null or char_length(public_name) between 1 and 60);

create unique index if not exists app_users_handle_key on public.app_users (handle);
create unique index if not exists app_users_share_token_key on public.app_users (share_token);
