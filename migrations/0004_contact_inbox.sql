-- 0002 used IF NOT EXISTS, leaving the original table unchanged.
ALTER TABLE shipsite_contact_messages RENAME TO contact_messages_legacy;
CREATE TABLE shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT);
INSERT INTO shipsite_contact_messages SELECT id, '/contact/', json_object('name','','email',email,'message',message), CASE WHEN typeof(created_at) = 'integer' THEN strftime('%Y-%m-%dT%H:%M:%fZ', CASE WHEN created_at > 9999999999 THEN created_at / 1000 ELSE created_at END, 'unixepoch') ELSE created_at END FROM contact_messages_legacy;
DROP TABLE contact_messages_legacy;
CREATE INDEX idx_inbox_created ON shipsite_contact_messages(created_at);
