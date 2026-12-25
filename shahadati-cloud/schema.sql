-- Shahadati accounts (Cloudflare D1). Apply with: npx wrangler d1 execute shahadati --file=schema.sql [--remote]
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT, store TEXT, wilaya TEXT,
  pass TEXT NOT NULL,                 -- pbkdf2$iterations$salt$hash (base64url)
  role TEXT NOT NULL DEFAULT 'seller',   -- seller | manager | admin
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected | suspended
  note TEXT,                          -- reason shown to the user when rejected or suspended
  decided_by INTEGER, decided_at TEXT,
  progress TEXT,                      -- JSON of lesson progress and results
  fails INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE INDEX IF NOT EXISTS users_status ON users(status);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,             -- SHA-256 of the bearer token
  user_id INTEGER NOT NULL,
  expires TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS certs (
  id TEXT PRIMARY KEY,                -- CND-YYYY-XXXXXXXXXX
  user_id INTEGER NOT NULL,
  data TEXT NOT NULL,                 -- JSON of the certificate as shown
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS certs_user ON certs(user_id);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor INTEGER, target INTEGER, action TEXT NOT NULL, detail TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
