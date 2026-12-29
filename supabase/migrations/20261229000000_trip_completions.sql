-- FillIndia: one row per completed trip. A trip that is not completed has no row.
-- Run this once in the Supabase dashboard (SQL Editor -> New query -> Run).

create table if not exists public.trip_completions (
  trip_id      text        primary key
               check (trip_id ~ '^[A-Z]{2,3}-[0-9]{2}$'),
  completed_at timestamptz not null default now()
);

comment on table public.trip_completions is
  'FillIndia progress: trips marked completed. Written only by the app server.';

-- Lock the table down. With RLS enabled and no policies, the public
-- (anon / publishable) key can neither read nor write it. The app server uses
-- the secret key, which bypasses RLS.
alter table public.trip_completions enable row level security;

revoke all on table public.trip_completions from anon, authenticated;
