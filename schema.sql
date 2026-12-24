-- Kept in the repo for reference — this is exactly what was run in the
-- Supabase SQL editor to set up the Groove database. Not executed by the
-- app itself.

-- Every signed-in user gets a profile row automatically. Role defaults to
-- 'client' — Greg's own account gets flipped to 'trainer' by hand after
-- he signs up (see notes at the bottom of this file).
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'client',
  -- self-reported bodyweight, editable from Birdseye — used so "bodyweight"
  -- can be logged as a set's weight (e.g. pull-ups, dips) without retyping it
  bodyweight_lb numeric,
  -- which day starts the week for weekly-goal / calendar math — 'sunday' or 'monday'
  week_start_day text not null default 'sunday',
  -- a client's own saved custom movement types (Move's "what kind of
  -- movement" picker), so a typed-in activity is remembered next time
  custom_activities text[] not null default '{}',
  -- heart-rate-reserve inputs for ACSM-style intensity prescription
  resting_hr_bpm numeric,
  max_hr_bpm numeric,
  max_hr_measured boolean not null default false,
  -- trainer-set target intensity zone for this client's aerobic work
  prescribed_hr_zone text,
  -- client-adjustable weekly goals shown on Birdseye
  resistance_goal integer not null default 3,
  aerobic_goal integer not null default 3,
  flexibility_goal integer not null default 2,
  -- Aerobic's real target: moderate-equivalent minutes/week (moderate +
  -- 2x vigorous), matching how ACSM actually phrases the guideline.
  -- aerobic_goal (session count) stays too, purely for clients who'd
  -- rather see progress in sessions than minutes — a view toggle, not a
  -- second target.
  aerobic_goal_minutes integer not null default 150,
  -- lets a client hide any of the three modes' rows from Weekly Goals
  track_flexibility_goal boolean not null default true,
  track_aerobic_goal boolean not null default true,
  track_resistance_goal boolean not null default true,
  -- self-reported, entered from Account — age feeds the age-based max HR
  -- estimate when no measured max HR is on file; gender only drives a
  -- cosmetic emoji next to "Start workout" in Move
  age integer,
  gender text,
  -- one-time app walkthrough shown right after signup, gating access the
  -- way the full baseline intake used to — baseline itself no longer
  -- blocks entry, it's prompted from inside Birdseye instead
  tour_done boolean not null default false,
  -- public URL of the account photo shown in the header, once uploaded
  -- (see the "avatars" storage bucket + policies below)
  avatar_url text,
  -- Best VO2max estimate on file, from whichever submaximal field test
  -- (Rockport walk / Queens College step / 1-mile jog) produced it —
  -- see estimated_1rms below for the strength-side equivalent.
  vo2max_estimate numeric,
  vo2max_method text,
  vo2max_tested_at timestamptz,
  -- informed consent: when it was accepted and which wording version
  consented_at timestamptz,
  consent_version text,
  -- ACSM preparticipation health screening answers + result (see
  -- src/features/screening/screening.js); null until completed
  screening jsonb,
  created_at timestamptz not null default now()
);
alter table profiles enable row level security;

-- Everyone can see their own profile; a trainer can see every client's
-- profile (needed for the client list on the coach side).
create policy "profiles_self_select" on profiles for select
  using (auth.uid() = id);
create policy "profiles_trainer_select_all" on profiles for select
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'));
create policy "profiles_self_update" on profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);
-- lets the trainer set a client's prescribed_hr_zone from the client view
create policy "profiles_trainer_update" on profiles for update
  using (public.is_trainer()) with check (public.is_trainer());

-- Auto-create a profile row whenever someone signs up.
create function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);
  return new;
end;
$$ language plpgsql security definer;

-- Run once on an existing database to add consent + health screening:
--   alter table profiles add column if not exists consented_at timestamptz;
--   alter table profiles add column if not exists consent_version text;
--   alter table profiles add column if not exists screening jsonb;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The full "Getting Acquainted" intake form, plus the physical
-- self-assessment (push-ups, plank, walk, stairs, estimated 1RMs).
-- Stored as JSONB since the question set is still evolving — each key
-- is a stable slug for one form question/section.
create table baseline_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  form_answers jsonb not null default '{}',
  fitness_assessment jsonb not null default '{}',
  submitted_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table baseline_responses enable row level security;
create policy "baseline_client_all" on baseline_responses for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "baseline_trainer_select" on baseline_responses for select
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'));
create unique index baseline_responses_user_uq on baseline_responses(user_id);

-- A program is what Greg assigns; program_exercises is the prescribed
-- plan. A client's actual workouts/workout_sets can reference a program
-- (they followed it) or not (they trained on their own) — comparing the
-- two is how a "deviation" shows up on the coach side.
create table programs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id),
  trainer_id uuid not null references auth.users(id) default auth.uid(),
  name text not null,
  created_at timestamptz not null default now()
);
alter table programs enable row level security;
create policy "programs_client_select" on programs for select
  using (auth.uid() = client_id);
create policy "programs_trainer_all" on programs for all
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'))
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'));

create table program_exercises (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs(id) on delete cascade,
  exercise_name text not null,
  muscle_group text not null,
  target_sets integer not null,
  target_reps text not null,
  order_index integer not null default 0
);
alter table program_exercises enable row level security;
create policy "program_exercises_client_select" on program_exercises for select
  using (exists (select 1 from programs pr where pr.id = program_id and pr.client_id = auth.uid()));
create policy "program_exercises_trainer_all" on program_exercises for all
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'))
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'));

-- Workout logging — same shape as LifeOS's Fitness tab tables, plus an
-- optional link back to the program it was following.
create table workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  program_id uuid references programs(id),
  muscle_groups text[] not null default '{}',
  -- training style picked for this session — drives the suggested
  -- sets/reps/progression (power: low reps, heavy; strength: moderate;
  -- endurance: high reps, lighter)
  style text,
  -- where the session happens: 'Outdoors' | 'In the Home' | 'At the Gym' —
  -- narrows the suggested exercise pool to what's realistically available
  location text,
  -- non-resistance activity types picked for this session (Walking,
  -- Yoga, Dancing, etc.) — shown alongside muscle_groups in the header
  activities text[] not null default '{}',
  -- 'Aerobic' | 'Resistance' | 'Combined' | 'Flexibility' — set at
  -- creation so history/calendar/goal math doesn't have to guess from
  -- muscle_groups/activities alone (both are used by more than one mode)
  movement_mode text,
  -- soft delete: kept (not removed) so it can be restored from Birdseye's
  -- "Deleted Workouts" list; excluded from History/calendar/streak math
  deleted_at timestamptz,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  -- the in-progress exercise plan (names, targets, order, supersets) for
  -- an active session, kept in sync while the workout is open so it can
  -- be rebuilt after a crash, app switch, or reload instead of leaving
  -- the workout row orphaned (visible in Birdseye, unreachable from Move)
  plan jsonb not null default '[]'::jsonb
);
alter table workouts enable row level security;
create policy "workouts_client_all" on workouts for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "workouts_trainer_select" on workouts for select
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'));

create table workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  workout_id uuid not null references workouts(id) on delete cascade,
  exercise_name text not null,
  muscle_group text not null,
  set_number integer not null,
  weight numeric,
  reps integer,
  -- 'resistance' (default) or 'aerobic' — aerobic sets use duration/distance
  -- instead of weight/reps
  movement_type text not null default 'resistance',
  is_bodyweight boolean not null default false,
  duration_seconds integer,
  distance text,
  -- For aerobic sets: minutes spent at each intensity, so weekly aerobic
  -- progress can be tracked the way ACSM actually phrases the
  -- guideline (150 min/week moderate, or a moderate-equivalent
  -- combination) instead of just a session count. duration_seconds
  -- stays as light+moderate+vigorous summed, for display/back-compat.
  light_minutes numeric,
  moderate_minutes numeric,
  vigorous_minutes numeric,
  created_at timestamptz not null default now()
);
alter table workout_sets enable row level security;
create policy "workout_sets_client_all" on workout_sets for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "workout_sets_trainer_select" on workout_sets for select
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer'));

-- Journal: simple prompt-and-response entries.
create table journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  prompt text not null,
  response text not null,
  -- set for guided "daily check-in" entries (mood, favorite/least favorite
  -- movement, etc.) so they can render as structured fields instead of a
  -- single response string; null for freeform single-prompt entries
  structured jsonb,
  -- every entry is private; kept for older rows only
  is_private boolean not null default true,
  created_at timestamptz not null default now()
);
alter table journal_entries enable row level security;
-- Only the author can ever read their journal — no trainer policy.
create policy "journal_client_all" on journal_entries for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Run once on an existing database to make journals author-only:
--   drop policy if exists "journal_trainer_select" on journal_entries;
--   alter table journal_entries alter column is_private set default true;
--   update journal_entries set is_private = true;

-- Messages: real-time chat between a client and Greg. Since there's only
-- one trainer for now, each row is just sender -> recipient.
create table messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) default auth.uid(),
  recipient_id uuid not null references auth.users(id),
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table messages enable row level security;
create policy "messages_participant_select" on messages for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);
create policy "messages_sender_insert" on messages for insert
  with check (auth.uid() = sender_id);
create policy "messages_recipient_update" on messages for update
  using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);

-- Realtime needs to know which tables to broadcast changes for.
alter publication supabase_realtime add table messages;

-- "Reasons to Move" — short weekly articles Greg posts, shown in the
-- Learn tab. Everyone can read; only the trainer can write.
create table articles (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references auth.users(id) default auth.uid(),
  title text not null,
  summary text not null,
  url text,
  -- keeps a tidbit pinned at the top of Learn regardless of when it was
  -- posted (Greg calling out a specific must-read) until he unpins it
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
alter table articles enable row level security;
create policy "articles_select_all" on articles for select using (true);
create policy "articles_trainer_write" on articles for all
  using (public.is_trainer()) with check (public.is_trainer());

-- A client's own saved/favorited articles — private to them, one row
-- per (client, article) pair.
create table article_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  article_id uuid not null references articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, article_id)
);
alter table article_favorites enable row level security;
create policy "article_favorites_own" on article_favorites for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Submaximal 1RM estimates (Epley formula from a near-failure set, not
-- an actual max attempt) — one row per lift per time it's estimated, so
-- history builds up rather than overwriting.
create table estimated_1rms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  exercise_name text not null,
  estimated_1rm_lb numeric not null,
  created_at timestamptz not null default now()
);
alter table estimated_1rms enable row level security;
create policy "estimated_1rms_own" on estimated_1rms for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Planned workouts: a workout scheduled for a future day. A plan is either
-- a short title ("Outdoor walk") or carries details (location, type,
-- muscle groups, style, activities) collected by Move's start flow.
create table planned_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  planned_for date not null,
  title text not null,
  notes text,
  details jsonb,
  created_at timestamptz not null default now()
);
alter table planned_workouts enable row level security;
create policy "planned_workouts_own" on planned_workouts for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "planned_workouts_trainer_select" on planned_workouts for select
  using (public.is_trainer());

-- Account photos: one public bucket, each user can only write inside
-- their own folder (avatars/<user id>/...). Public read since these are
-- just profile pictures shown in the header, nothing sensitive.
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
  on conflict (id) do nothing;
create policy "avatars_public_read" on storage.objects for select
  using (bucket_id = 'avatars');
create policy "avatars_owner_write" on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_owner_update" on storage.objects for update
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_owner_delete" on storage.objects for delete
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ── After running everything above, run this ONE line yourself, once ──
-- ── you've signed up your own account in the app, to make yourself   ──
-- ── the trainer (replace the email if you sign up with a different   ──
-- ── one):                                                             ──
--
-- update profiles set role = 'trainer' where email = 'gpspicer2@gmail.com';

-- Post-workout check-in (effort 1-10, anything hurt/off)
alter table public.workouts add column if not exists rpe smallint;
alter table public.workouts add column if not exists felt_off boolean;
alter table public.workouts add column if not exists felt_off_note text;

-- History of resting HR, bodyweight, VO2max for the "Your Fitness" trends card
create table fitness_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  kind text not null, -- 'resting_hr' | 'bodyweight' | 'vo2max'
  value numeric not null,
  measured_at timestamptz not null default now()
);
alter table fitness_measurements enable row level security;
create policy "fitness_measurements_own" on fitness_measurements for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "fitness_measurements_trainer_read" on fitness_measurements for select
  using (public.is_trainer());

-- Optional Balance (neuromotor) weekly goal
alter table public.profiles add column if not exists balance_goal smallint;
alter table public.profiles add column if not exists track_balance_goal boolean default false;

-- Coach: private notes about each member (only the trainer can read/write)
create table coach_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id),
  body text not null,
  created_at timestamptz not null default now()
);
alter table coach_notes enable row level security;
create policy "coach_notes_trainer_all" on coach_notes for all
  using (public.is_trainer()) with check (public.is_trainer());

-- Membership (Stripe). membership_status: active | trialing | past_due | canceled | comped
alter table public.profiles add column if not exists membership_status text;
alter table public.profiles add column if not exists membership_renews_at timestamptz;
alter table public.profiles add column if not exists stripe_customer_id text;
alter table public.profiles add column if not exists stripe_subscription_id text;
-- Which paid plan: 'app' (Groove) or 'mentor' (Groove with Greg). Set by the payment webhook.
alter table public.profiles add column if not exists membership_plan text;

-- Push notification devices (one row per phone/browser that turned reminders on)
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  tz text,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
create policy "push_subscriptions_own" on push_subscriptions for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── Friends & family get a free membership automatically ─────────────────
-- Anyone whose email contains "spice" (covers "spicer") or "tamplen", or the
-- whole word "roy" (so roy.smith@ and roy1@ match, but troy@ / royal@ / enjoy@
-- do not), is marked 'comped' when their profile is created. Existing matching
-- members are comped once, below. Greg can still change anyone on the coach
-- Billing tab.
create or replace function public.is_friend_or_family(e text) returns boolean
language sql immutable as $$
  select coalesce(lower(e) ~ '(spice|tamplen)' or lower(e) ~ '(^|[^a-z])roy([^a-z]|$)', false)
$$;

create or replace function public.comp_friends_and_family() returns trigger
language plpgsql as $$
begin
  if new.role is distinct from 'trainer' and new.membership_status is null and public.is_friend_or_family(new.email) then
    new.membership_status := 'comped';
  end if;
  return new;
end $$;

drop trigger if exists comp_friends_and_family on public.profiles;
create trigger comp_friends_and_family before insert on public.profiles
  for each row execute function public.comp_friends_and_family();

update public.profiles set membership_status = 'comped'
where role = 'client' and membership_status is null and public.is_friend_or_family(email);

-- ── Members can't give themselves a membership (or the coach role) ──────────
-- profiles_self_update lets a signed-in user change their own row, which
-- included role and membership_status. Only the coach, or the server (which
-- has no signed-in user, like the payment webhook), may change these.
create or replace function public.protect_profile_columns() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_trainer() then
    new.role := old.role;
    new.membership_status := old.membership_status;
    new.membership_renews_at := old.membership_renews_at;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.membership_plan := old.membership_plan;
  end if;
  return new;
end $$;

drop trigger if exists protect_profile_columns on public.profiles;
create trigger protect_profile_columns before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- Self-guided training program (goal, method, days a week, start date).
-- Until this runs, the app keeps each member's program on their own device.
alter table public.profiles add column if not exists program jsonb;

-- Coach acknowledgments: once Greg opens a member, their current "needs attention" flags
-- go quiet (also in the morning push) until something new happens.
alter table public.profiles add column if not exists coach_ack jsonb;

-- Strava sync (workouts from a Garmin or Apple Watch via Strava). Run once in the SQL editor.
create table if not exists public.strava_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  athlete_id bigint,
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  last_synced_at timestamptz,
  created_at timestamptz default now()
);
-- No policies on purpose: only Groove's server (service key) can read these tokens.
alter table public.strava_connections enable row level security;
alter table public.profiles add column if not exists strava_connected boolean default false;
alter table public.workouts add column if not exists external_id text;
create unique index if not exists workouts_external_id_idx on public.workouts (user_id, external_id) where external_id is not null;

-- Injuries and limits (area, date, note). Until this runs, each member's list stays on their own device
-- and Greg can't see it in the coach view.
alter table public.profiles add column if not exists injuries jsonb;

-- Lifting experience survey (Account > Lifting experience): which lifts a member knows, wants to learn or wants skipped.
alter table public.profiles add column if not exists movement_experience jsonb;

-- Nature goal (optional: the app keeps a copy on each phone until this is run)
alter table public.profiles add column if not exists track_nature_goal boolean default true;
alter table public.profiles add column if not exists nature_goal_minutes smallint default 120;

-- Lift goals (Birdseye > Lift Goals) and the weekly routine (Birdseye > Plan My Week). The app keeps a copy on each phone until this is run.
alter table public.profiles add column if not exists lift_goals jsonb;
alter table public.profiles add column if not exists routine jsonb;
