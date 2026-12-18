-- Pay orders: an opaque row per hosted checkout, persisted before the
-- buyer is redirected, settled by webhook or verified return. No
-- entitlement is granted from this table while the site is in its
-- free-first launch (no accounts exist yet).
CREATE TABLE IF NOT EXISTS shipsite_pay_orders (
  id TEXT PRIMARY KEY,
  session_id TEXT UNIQUE,
  payment_intent TEXT,
  project TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  interval TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'test',
  buyer TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pay_orders_session ON shipsite_pay_orders (session_id);
CREATE INDEX IF NOT EXISTS pay_orders_intent ON shipsite_pay_orders (payment_intent);
