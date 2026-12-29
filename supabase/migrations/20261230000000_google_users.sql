-- FillIndia: Google sign-in with per-user progress.
-- Run once in the Supabase dashboard (SQL Editor -> New query -> Run), after
-- 20261229000000_trip_completions.sql. It only adds tables; nothing is dropped.

-- People who have signed in with Google. `id` is ours; `google_sub` is Google's
-- stable account ID (emails can change, `sub` never does).
create table if not exists public.app_users (
  id              uuid        primary key default gen_random_uuid(),
  google_sub      text        not null unique,
  email           text        not null,
  name            text        not null,
  picture         text,
  created_at      timestamptz not null default now(),
  last_sign_in_at timestamptz not null default now()
);

-- One row per trip a user has completed. Deleting a user deletes their progress.
create table if not exists public.user_trip_completions (
  user_id      uuid        not null references public.app_users (id) on delete cascade,
  trip_id      text        not null check (trip_id ~ '^[A-Z]{2,3}-[0-9]{2}$'),
  completed_at timestamptz not null default now(),
  primary key (user_id, trip_id)
);

comment on table public.app_users is 'FillIndia accounts (Google sign-in). Written only by the app server.';
comment on table public.user_trip_completions is 'FillIndia per-user progress. Written only by the app server.';

-- Same lock-down as before: RLS on, no policies, so the public (publishable)
-- key has no access. The app server uses the secret key.
alter table public.app_users enable row level security;
alter table public.user_trip_completions enable row level security;
revoke all on table public.app_users from anon, authenticated;
revoke all on table public.user_trip_completions from anon, authenticated;

-- The older single-owner table `trip_completions` is kept. Any rows in it are
-- moved to the first account that signs in, after which it stays empty and can
-- be dropped:  drop table public.trip_completions;
