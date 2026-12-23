-- Free-tier export quota ledger (backend-manifest.json: /api/quota/export).
-- One row per recorded export; the monthly free allowance is the simple
-- monthly sum of exported_seconds, so created_at is indexed for the scan.
CREATE TABLE IF NOT EXISTS quota_exports (
  id TEXT PRIMARY KEY,
  exported_seconds REAL NOT NULL,
  file_seconds REAL NOT NULL,
  file_mb REAL NOT NULL,
  accepted INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quota_exports_created_at ON quota_exports (created_at);
