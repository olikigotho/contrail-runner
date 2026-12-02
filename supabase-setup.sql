-- Contrail Runner: shared daily leaderboard.
-- Paste this whole file into Supabase → SQL Editor → New query, and click Run.

create table if not exists scores (
  id bigint generated always as identity primary key,
  day date not null,
  name text not null check (char_length(name) between 1 and 14 and name ~ '^[A-Za-z0-9 _.\-]+$'),
  score integer not null check (score between 0 and 10000),
  created_at timestamptz not null default now()
);

create index if not exists scores_day_score on scores (day, score desc);

alter table scores enable row level security;

-- Let the website (the "anon" role) reach the table at all; the policies below decide what it may do.
-- Newer Supabase projects no longer grant this automatically.
grant select, insert on table scores to anon;

-- Anyone can read the board.
drop policy if exists "anyone can read scores" on scores;
create policy "anyone can read scores" on scores for select using (true);

-- Anyone can add a score, but only for today's board (UTC, allowing for clocks around midnight).
-- There are no update or delete policies, so nobody can change or remove scores through the API.
drop policy if exists "anyone can add a score" on scores;
create policy "anyone can add a score" on scores for insert
  with check (day between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1);

-- ── Play counter ─────────────────────────────────────────────
-- One row each time someone starts a flight: the day and an anonymous random ID that the game
-- makes up and keeps in the player's browser (no names, emails or IP addresses).
-- The website can only add rows, not read them, so the counts are private to you.
create table if not exists plays (
  id bigint generated always as identity primary key,
  day date not null,
  player uuid not null,
  created_at timestamptz not null default now()
);

alter table plays enable row level security;
grant insert on table plays to anon;

drop policy if exists "anyone can count a play" on plays;
create policy "anyone can count a play" on plays for insert
  with check (day between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1);

-- To see the numbers, run these in the SQL Editor. The "+ 7" counts the 7 plays from before the
-- counter existed (those plays have no rows, so they aren't in the per-day or player numbers).
--   select count(*) + 7 as times_played, count(distinct player) as players_since_counting from plays;
--   select day, count(*) as flights, count(distinct player) as players from plays group by day order by day desc;
