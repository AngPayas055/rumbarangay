CREATE TABLE players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX players_username ON players (lower(username));
CREATE TABLE sessions (
  digest text PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_player ON sessions(player_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE account_tokens (
  digest text PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify','reset')),
  expires_at timestamptz NOT NULL,
  UNIQUE(player_id, purpose)
);
CREATE TABLE races (
  id uuid PRIMARY KEY,
  circuit text NOT NULL CHECK (circuit IN ('juanico','marilaque','highland')),
  competitors smallint NOT NULL CHECK (competitors BETWEEN 2 AND 8),
  started_at timestamptz NOT NULL
);
CREATE TABLE race_results (
  race_id uuid REFERENCES races ON DELETE CASCADE,
  player_id uuid REFERENCES players ON DELETE CASCADE,
  position smallint,
  time_ms integer,
  status text NOT NULL CHECK (status IN ('finished','disconnected','timeout')),
  PRIMARY KEY (race_id, player_id),
  UNIQUE(race_id, position),
  CHECK ((status='finished' AND position IS NOT NULL AND position BETWEEN 1 AND 8 AND time_ms IS NOT NULL AND time_ms > 0)
      OR (status <> 'finished' AND position IS NULL AND time_ms IS NULL))
);
CREATE INDEX results_player ON race_results(player_id);
