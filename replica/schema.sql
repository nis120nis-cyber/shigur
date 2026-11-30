-- Later: server copy for sync + subscription. Cloudflare D1 (SQLite).
-- v1 keeps all of this on the device (see architecture.md).
-- Ids: text UUIDs. Times: ISO-8601 UTC text. Access: every query filters by user_id in the Worker.

create table users (
  id text primary key,
  google_sub text not null unique,
  email text not null,
  name text,
  lang text not null default 'he' check (lang in ('he','en')),
  daily_goal_s integer not null default 300 check (daily_goal_s between 60 and 3600),
  reminder_time text,               -- 'HH:MM' local
  time_zone text not null default 'Asia/Jerusalem',
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table rounds (
  id text primary key,              -- generated on the device; makes sync idempotent
  user_id text not null references users(id) on delete cascade,
  game_id text not null,
  started_at text not null,
  local_date text not null,         -- 'YYYY-MM-DD' on the device when the round started
  duration_s integer not null check (duration_s >= 0),
  active_s integer not null check (active_s >= 0 and active_s <= duration_s),
  score integer not null check (score >= 0),
  medal text not null default 'none' check (medal in ('none','bronze','silver','gold')),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index rounds_user_date on rounds (user_id, local_date);
create index rounds_user_game_score on rounds (user_id, game_id, score desc);

-- days, streaks and bests are derived from rounds (group by local_date / max(score)).

create table subscriptions (
  user_id text primary key references users(id) on delete cascade,
  status text not null check (status in ('trialing','active','past_due','canceled','expired')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  trial_ends_at text,
  current_period_end text,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table stripe_events (        -- webhook idempotency
  id text primary key,
  received_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
