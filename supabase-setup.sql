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
