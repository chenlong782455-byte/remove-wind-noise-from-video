-- Google sign-in: the site's own client (GOOGLE_CLIENT_ID /
-- GOOGLE_CLIENT_SECRET on the Workers). Accounts and sessions live in this
-- site's D1, beside the contact, event and order tables; the OAuth state
-- rows are one-use and expire after 15 minutes.

CREATE TABLE IF NOT EXISTS shipsite_users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  picture TEXT,
  plan TEXT NOT NULL DEFAULT 'free',
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES shipsite_users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON shipsite_sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON shipsite_sessions (expires_at);

CREATE TABLE IF NOT EXISTS shipsite_oauth_states (
  state TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  return_to TEXT NOT NULL DEFAULT '/',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS oauth_states_expiry ON shipsite_oauth_states (created_at);
