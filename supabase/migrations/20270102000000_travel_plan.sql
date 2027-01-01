-- FillIndia: travel plan (an ordered list of trips the user wants to do next, at /plan).
-- Run once in the Supabase dashboard (SQL Editor -> New query -> Run), after
-- 20261231000000_sharing.sql. It only adds a column; nothing is dropped.

alter table public.app_users
  add column if not exists travel_plan text[] not null default '{}';

-- At most 100 trips (also validated in the app).
alter table public.app_users
  drop constraint if exists app_users_travel_plan_length,
  add constraint app_users_travel_plan_length check (cardinality(travel_plan) <= 100);
