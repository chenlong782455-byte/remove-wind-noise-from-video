-- The platform auth module (lib/shipsite-auth.mjs, mounted in worker.mjs)
-- owns Google sign-in and writes standard rows into shipsite_sessions
-- (id, token_hash, user_sub, user_email, expires_at), where token_hash is
-- the SHA-256 hex of the shipsite_session cookie token. The site's old
-- table carried the raw session id as the cookie token, so hashing the old
-- row id into token_hash keeps every existing session valid across the
-- migration.

ALTER TABLE shipsite_sessions RENAME TO shipsite_sessions_legacy;

CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_token_hash ON shipsite_sessions (token_hash);
CREATE INDEX IF NOT EXISTS sessions_expiry2 ON shipsite_sessions (expires_at);

INSERT OR IGNORE INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at)
  SELECT s.id, s.id, COALESCE(u.google_sub, ''), u.email, s.expires_at
  FROM shipsite_sessions_legacy s LEFT JOIN shipsite_users u ON u.id = s.user_id;

DROP TABLE shipsite_sessions_legacy;

-- The subscription id a checkout created, so later subscription events
-- match the order even when provider metadata does not survive.
ALTER TABLE shipsite_pay_orders ADD COLUMN subscription TEXT;

-- Stripe events applied through fulfillStripeEvent (shared by
-- /api/pay/webhook and the /api/pay/relay mount), deduped by Stripe event
-- id across both routes.
CREATE TABLE IF NOT EXISTS shipsite_pay_events (
  event_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  order_key TEXT,
  applied_at TEXT NOT NULL
);
