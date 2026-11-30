// Postgres storage. One active tree per owner; one play per friend per tree.
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined,
  max: 5, // the database machine has very little memory and each connection costs some; caches do most reads
  statement_timeout: 15000 // one slow query must never tie up the database for minutes
});
// a dropped connection (database restart) must not crash the app; the pool reconnects on its own
pool.on('error', (e) => console.warn('[db] idle client error:', e.message));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY,
  first_name TEXT NOT NULL,
  username TEXT,
  lang TEXT NOT NULL DEFAULT 'uz',
  can_notify BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS trees (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  owner_id BIGINT NOT NULL REFERENCES users(id),
  owner_name TEXT NOT NULL,
  lang TEXT NOT NULL,
  questions JSONB NOT NULL,          -- [{q: questionId, a: optionIndex}] x10
  card_image TEXT,                   -- id in images, for sharing
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS lang_set BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS qorder JSONB;
ALTER TABLE images ADD COLUMN IF NOT EXISTS tg_file_id TEXT;
ALTER TABLE trees ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE trees ADD COLUMN IF NOT EXISTS short_code INT;
CREATE UNIQUE INDEX IF NOT EXISTS trees_short ON trees(short_code) WHERE short_code IS NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS reply TEXT;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS retried BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS revealed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS wish_msg_id BIGINT;
ALTER TABLE plays ADD COLUMN IF NOT EXISTS reply_prompt_id BIGINT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS source TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS via TEXT; -- web visitors: the app/browser they came through (instagram_ios, chrome_android ...)
ALTER TABLE users ADD COLUMN IF NOT EXISTS nudged_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id BIGINT,
  name TEXT,
  type TEXT NOT NULL,
  tree TEXT,
  data JSONB
);
CREATE INDEX IF NOT EXISTS events_at ON events(at DESC);
CREATE INDEX IF NOT EXISTS events_user ON events(user_id, at DESC);
CREATE INDEX IF NOT EXISTS trees_owner ON trees(owner_id) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS plays (
  id SERIAL PRIMARY KEY,
  tree_id INT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  answers JSONB NOT NULL DEFAULT '[]',
  score INT NOT NULL DEFAULT 0,
  wish TEXT,
  notified BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  UNIQUE (tree_id, user_id)
);
CREATE INDEX IF NOT EXISTS plays_board ON plays(tree_id, score DESC, finished_at ASC) WHERE finished_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  owner_id BIGINT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plays_user ON plays (user_id);
CREATE INDEX IF NOT EXISTS events_type_at ON events (type, at DESC);
CREATE INDEX IF NOT EXISTS users_source ON users (source);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS broadcasts (
  id SERIAL PRIMARY KEY,
  admin_id BIGINT NOT NULL,
  audience TEXT NOT NULL,
  texts JSONB NOT NULL,
  button BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'sending',
  total INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS broadcast_sends (
  broadcast_id INT NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL,
  ok BOOLEAN NOT NULL,
  error TEXT,
  PRIMARY KEY (broadcast_id, user_id)
);
ALTER TABLE broadcast_sends ADD COLUMN IF NOT EXISTS at TIMESTAMPTZ NOT NULL DEFAULT now();
`;

async function migrate() { await pool.query(SCHEMA); }

function q(text, params) { return pool.query(text, params); }

module.exports = { pool, migrate, q };
