CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages (created_at);
CREATE INDEX IF NOT EXISTS idx_contact_closed ON shipsite_contact_messages (closed_at);
