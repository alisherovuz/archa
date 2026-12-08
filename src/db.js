// Postgres storage. One active tree per owner; one play per friend per tree.
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined,
  // The database allows 40 connections since 3 December (it was 20), 3 of them kept for its own admin, and a few are
  // used by the host's monitoring. During a deploy the old and the new server run side by side, so two pools must fit:
  // 14 + 14 + the rest stays under 37. (At 8, the morning of 3 December had up to 700 queries queuing for a connection
  // while the database itself, with 4 GB of memory by then, answered in a few milliseconds.) PG_POOL overrides it.
  max: Number(process.env.PG_POOL || 14),
  statement_timeout: 15000, // one slow query must never tie up the database for minutes
  // writes don't wait for the disk flush: at peak every write queued behind WAL sync. A database crash could lose
  // the last fraction of a second of answers, never corrupt anything; worth it for a game
  options: '-c synchronous_commit=off'
});
// a dropped connection (database restart) must not crash the app; the pool reconnects on its own
pool.on('error', (e) => console.warn('[db] idle client error:', e.message));
// A deploy runs the old and the new server side by side for ~15 s. With PG_POOL=20 the two pools (20 + 20) did not fit
// in the database's 37 slots, and on 3 December at 21:56 the new server got "connection slots are reserved" for 11 s.
// So a new server starts with a small pool and grows to the full size once the old one is gone.
const POOL_MAX = pool.options.max;
pool.options.max = Math.min(POOL_MAX, Number(process.env.PG_POOL_START || 12));
setTimeout(() => { pool.options.max = POOL_MAX; }, Number(process.env.PG_POOL_GROW_MS || 30000)).unref();
// if the database is out of slots anyway, the query waits and tries again (up to ~10 s) instead of failing
const FULL = (e) => e && (e.code === '53300' || /remaining connection slots|too many clients/i.test(e.message || ''));
function run(text, params, tries) {
  return pool.query(text, params).catch((e) => {
    if (FULL(e) && tries < 40) { return new Promise((r) => setTimeout(r, 250)).then(() => run(text, params, tries + 1)); }
    throw e;
  });
}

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
-- friends who finished each tree's quiz, for the 🏆 board (src/top.js): a small table of its own, so the big trees
-- table isn't rewritten at every finished game
CREATE TABLE IF NOT EXISTS tree_friends (tree_id INT PRIMARY KEY, n INT NOT NULL);
CREATE INDEX IF NOT EXISTS tree_friends_n ON tree_friends (n DESC, tree_id);
ALTER TABLE trees ADD COLUMN IF NOT EXISTS short_code INT;
-- a shop order paid in Telegram Stars: how many Stars (amount then stays 0 so'm, so so'm income isn't inflated)
ALTER TABLE pay_orders ADD COLUMN IF NOT EXISTS stars INT;
-- one-more-go purchases (src/pay.js 'retry'): bought and used, one row a person
CREATE TABLE IF NOT EXISTS retry_credits (user_id BIGINT PRIMARY KEY, bought INT NOT NULL DEFAULT 0, used INT NOT NULL DEFAULT 0);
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
-- trees_owner covers only live trees, so a lookup by owner alone (moving a website tree into Telegram, the nudge
-- sweep) could not use it and read the whole table: about 3 full reads a second at the 2 December peak
CREATE INDEX IF NOT EXISTS trees_owner_any ON trees(owner_id);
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
-- new players per Tashkent day (daily report, admin charts); it had been made by hand on the old host only
CREATE INDEX IF NOT EXISTS users_day ON users (((created_at AT TIME ZONE 'Asia/Tashkent')::date));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS card_invites (inviter BIGINT NOT NULL, friend BIGINT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (inviter, friend));
CREATE TABLE IF NOT EXISTS card_last (user_id BIGINT PRIMARY KEY, file TEXT NOT NULL, lang TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS stat_days (day DATE NOT NULL, type TEXT NOT NULL, n INT NOT NULL DEFAULT 0, PRIMARY KEY (day, type));
CREATE TABLE IF NOT EXISTS card_flows (user_id BIGINT PRIMARY KEY, f JSONB NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS card_premium (user_id BIGINT PRIMARY KEY, stars INT NOT NULL, charge_id TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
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
ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS max INT NOT NULL DEFAULT 0;
-- '' = one "Open Archa" button, 'news' = four: the letter box, the tree, Qorbobo in a group, a channel (server.js bcastRows)
ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS kit TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS qb_games (id TEXT PRIMARY KEY, chat_id BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'live', state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS qb_games_live ON qb_games (updated_at) WHERE status = 'live';
-- the group message asks "is this group a channel game?" per group: without it every group read all of qb_games (7 Dec)
CREATE INDEX IF NOT EXISTS qb_games_chat ON qb_games (chat_id);
-- the same counts per hour (Tashkent time), for "today against yesterday at this hour"; type 'users' holds the
-- total number of players at the first count of each hour
CREATE TABLE IF NOT EXISTS stat_hours (day DATE NOT NULL, hour SMALLINT NOT NULL, type TEXT NOT NULL, n BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (day, hour, type));
-- people a paid partner channel got through Archa's own invite link: once per person, with when they left
CREATE TABLE IF NOT EXISTS channel_joins (chat_id BIGINT NOT NULL, user_id BIGINT NOT NULL, joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), left_at TIMESTAMPTZ, PRIMARY KEY (chat_id, user_id));
-- a partner channel that collects join requests: TRUE while the request waits to be accepted (src/partners.js)
ALTER TABLE channel_joins ADD COLUMN IF NOT EXISTS pending BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS channel_joins_pending ON channel_joins(chat_id, joined_at) WHERE pending;
-- channels where the bot is an admin (src/channels.js): who added it, its rights, and what its posts brought in
CREATE TABLE IF NOT EXISTS channels (id SERIAL PRIMARY KEY, chat_id BIGINT UNIQUE NOT NULL, title TEXT, username TEXT, added_by BIGINT, added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  can_post BOOLEAN NOT NULL DEFAULT FALSE, can_edit BOOLEAN NOT NULL DEFAULT FALSE, can_invite BOOLEAN NOT NULL DEFAULT FALSE, members INT, gone_at TIMESTAMPTZ,
  posts INT NOT NULL DEFAULT 0, opens INT NOT NULL DEFAULT 0, new_users INT NOT NULL DEFAULT 0, plays INT NOT NULL DEFAULT 0, trees INT NOT NULL DEFAULT 0);
-- a tree posted in a channel; the post is edited as people play (dead: deleted, or the bot lost the channel)
CREATE TABLE IF NOT EXISTS channel_posts (id SERIAL PRIMARY KEY, channel_id INT NOT NULL, chat_id BIGINT NOT NULL, msg_id BIGINT NOT NULL, tree_id INT NOT NULL,
  lang TEXT NOT NULL, photo BOOLEAN NOT NULL DEFAULT TRUE, by_user BIGINT, last_text TEXT, dead BOOLEAN NOT NULL DEFAULT FALSE, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS channel_posts_live ON channel_posts (at) WHERE NOT dead;
-- games that came in through a channel post: these players, and only these, make that channel's top 10
-- owners who got the "post it in your channel" nudge (once each, src/channels.js)
CREATE TABLE IF NOT EXISTS ch_nudges (user_id BIGINT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS channel_plays (tree_id INT NOT NULL, user_id BIGINT NOT NULL, channel_id INT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (tree_id, user_id));
CREATE TABLE IF NOT EXISTS qb_groups (chat_id BIGINT PRIMARY KEY, title TEXT, lang TEXT, daily BOOLEAN NOT NULL DEFAULT FALSE, data JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- a group that removed the bot or no longer lets it write (found by the group message, src/groupmsg.js); cleared when it plays again
ALTER TABLE qb_groups ADD COLUMN IF NOT EXISTS gone_at TIMESTAMPTZ;
-- which chats got which group message, so nobody gets one twice, across restarts and stops
-- Viloyatlar bellashuvi (src/regions.js): the region a person picked, and each region's lights
ALTER TABLE users ADD COLUMN IF NOT EXISTS region SMALLINT;
CREATE TABLE IF NOT EXISTS region_lights (region SMALLINT PRIMARY KEY, n BIGINT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS gmsg_sends (run INT NOT NULL, chat_id BIGINT NOT NULL, ok BOOLEAN NOT NULL, error TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (run, chat_id));
-- paying by card (src/pay.js): a receipt each, what people own, and the style picked for their tree
CREATE TABLE IF NOT EXISTS pay_orders (id SERIAL PRIMARY KEY, user_id BIGINT NOT NULL, item TEXT NOT NULL, amount INT NOT NULL, status TEXT NOT NULL DEFAULT 'wait', hash TEXT, photo TEXT, msgs JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), decided_at TIMESTAMPTZ, decided_by BIGINT);
CREATE INDEX IF NOT EXISTS pay_orders_user ON pay_orders (user_id);
CREATE INDEX IF NOT EXISTS pay_orders_wait ON pay_orders (status) WHERE status = 'wait';
CREATE INDEX IF NOT EXISTS pay_orders_hash ON pay_orders (hash);
-- did the bot manage to tell them the answer to their receipt? if not, the app tells them on its next open
ALTER TABLE pay_orders ADD COLUMN IF NOT EXISTS told BOOLEAN;
-- rounds (6 Dec): an owner can start round 2 with new questions; round 1 stays, with its friends and wishes.
-- prev_id: the round before; next_code: the round after (friends who open an old round's link are offered the new one)
ALTER TABLE trees ADD COLUMN IF NOT EXISTS prev_id INT;
ALTER TABLE trees ADD COLUMN IF NOT EXISTS round SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE trees ADD COLUMN IF NOT EXISTS next_code TEXT;
CREATE TABLE IF NOT EXISTS pay_owned (user_id BIGINT NOT NULL, item TEXT NOT NULL, via TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, item));
CREATE TABLE IF NOT EXISTS tree_skins (user_id BIGINT PRIMARY KEY, skin SMALLINT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
-- a tree style opened for 24 hours by watching one AdsGram reward ad (src/pay.js adReward)
-- Payme Merchant API transactions (src/payme.js): Payme's id, our order, state 1 created / 2 paid / -1 / -2 cancelled
CREATE TABLE IF NOT EXISTS payme_tx (id TEXT PRIMARY KEY, order_id INT NOT NULL, amount BIGINT NOT NULL, state SMALLINT NOT NULL, create_time BIGINT NOT NULL, perform_time BIGINT, cancel_time BIGINT, reason SMALLINT, payme_time BIGINT);
CREATE INDEX IF NOT EXISTS payme_tx_order ON payme_tx (order_id);
CREATE INDEX IF NOT EXISTS payme_tx_time ON payme_tx (payme_time);
CREATE TABLE IF NOT EXISTS ad_unlocks (user_id BIGINT NOT NULL, item TEXT NOT NULL, until TIMESTAMPTZ NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, item));
-- Yangi yil maktublari (src/letters.js): letters sealed until New Year, and who is writing one right now
CREATE TABLE IF NOT EXISTS ny_letters (id SERIAL PRIMARY KEY, to_id BIGINT NOT NULL, from_id BIGINT NOT NULL, from_name TEXT NOT NULL, text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), opened_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS ny_letters_to ON ny_letters (to_id);
CREATE INDEX IF NOT EXISTS ny_letters_from ON ny_letters (from_id, created_at);
CREATE TABLE IF NOT EXISTS ny_drafts (user_id BIGINT PRIMARY KEY, to_id BIGINT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
-- clues before New Year (src/letters.js peekOf): only letters whose writer was told; older letters stay fully sealed
ALTER TABLE ny_letters ADD COLUMN IF NOT EXISTS peek BOOLEAN NOT NULL DEFAULT false;
-- safety (Dec 2026): the box owner hid a letter, or reported it (src/letters.js hide/report)
ALTER TABLE ny_letters ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;
ALTER TABLE ny_letters ADD COLUMN IF NOT EXISTS reported_at TIMESTAMPTZ;
ALTER TABLE ny_drafts ADD COLUMN IF NOT EXISTS peek BOOLEAN NOT NULL DEFAULT true;
-- who opened a friend's box to write (once per pair), and the owners told "they opened it but didn't write"
CREATE TABLE IF NOT EXISTS ny_visits (to_id BIGINT NOT NULL, from_id BIGINT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (to_id, from_id));
CREATE INDEX IF NOT EXISTS ny_visits_at ON ny_visits (at);
CREATE TABLE IF NOT EXISTS ny_nudges (user_id BIGINT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), n INT NOT NULL DEFAULT 0);
-- Archa 2026 (the year's recap): who asked to be told when it opens
CREATE TABLE IF NOT EXISTS wrap_wait (user_id BIGINT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now());
`;

/** Runs the schema one statement at a time. Anything already in place is skipped without touching the table
 *  (ALTER TABLE takes a lock even when the column exists, and with the old version still serving traffic
 *  that wait stopped new versions from starting). Each statement waits at most 3 s for a lock. */
let migrateTries = 0;
async function migrate() {
  const c = await pool.connect();
  try {
    await c.query("SET lock_timeout = '3s'");
    const cols = new Set((await c.query("SELECT table_name || '.' || column_name AS k FROM information_schema.columns WHERE table_schema = current_schema()")).rows.map((r) => r.k));
    const idx = new Set((await c.query("SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()")).rows.map((r) => r.indexname));
    const stmts = SCHEMA.replace(/--[^\n]*/g, '').split(';').map((x) => x.trim()).filter(Boolean);
    let todo = stmts;
    for (let pass = 0; pass < 2 && todo.length; pass++) { // a second pass for statements whose table came later in the list
      const failed = [];
      for (const st of todo) {
        const add = /^ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+)/i.exec(st);
        if (add && cols.has(add[1] + '.' + add[2])) { continue; }
        const ix = /^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS (\w+)/i.exec(st);
        if (ix && idx.has(ix[1])) { continue; }
        try { await c.query(st); } catch (e) { failed.push(st); if (pass) { console.warn('[migrate] skipped:', st.slice(0, 80).replace(/\s+/g, ' '), '-', e.message); } }
      }
      todo = failed;
    }
    // a new column that couldn't get its lock (a long count was reading the table) is tried again every minute
    if (todo.length && ++migrateTries < 120) { setTimeout(() => migrate().catch((e) => console.warn('[migrate]', e.message)), 60000); }
  } finally { c.release(); }
}

// Every query is timed from the moment it is asked for (so waiting for a free connection counts): the health line
// shows once a minute whether requests are slow because of the database, and whether the pool is too small.
const stat = { n: 0, ms: 0, slow: 0, max: 0, waiting: 0, busy: 0 };
// a running average of how long a query takes (waiting for a connection included): the senders slow down by this
let lagAvg = 0;
function q(text, params) {
  const t0 = Date.now();
  if (pool.waitingCount > stat.waiting) { stat.waiting = pool.waitingCount; }
  const used = pool.totalCount - pool.idleCount;
  if (used > stat.busy) { stat.busy = used; }
  const done = () => { const ms = Date.now() - t0; stat.n++; stat.ms += ms; if (ms > 1000) { stat.slow++; } if (ms > stat.max) { stat.max = ms; } lagAvg = lagAvg * 0.98 + ms * 0.02; };
  const p = run(text, params, 0);
  p.then(done, done);
  return p;
}
/** The last minute's numbers, then starts counting again. */
function dbStats() {
  const out = { n: stat.n, avg: stat.n ? Math.round(stat.ms / stat.n) : 0, slow: stat.slow, max: stat.max, waiting: stat.waiting, busy: stat.busy, size: pool.options.max };
  Object.assign(stat, { n: 0, ms: 0, slow: 0, max: 0, waiting: 0, busy: 0 });
  return out;
}

// Indexes on the big tables are built in the background, CONCURRENTLY, so answers keep being saved while they are
// made (a plain CREATE INDEX on plays, 1.6 million rows, would hold every answer for seconds). One extra connection,
// no time limit; an interrupted build leaves an invalid index, which is dropped and built again.
const LATE_INDEXES = [
  // the nudge sweep looks for games finished in the last two hours. Without this it walked the whole plays table
  // (800 MB) once a minute and was cut off at the 15 s limit every time, holding a connection the whole while
  ['plays_finished', 'CREATE INDEX CONCURRENTLY IF NOT EXISTS plays_finished ON plays (finished_at) WHERE finished_at IS NOT NULL']
];
const ready = new Set();
async function buildIndexes() {
  const { Client } = require('pg');
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined });
  await c.connect();
  try {
    await c.query("SET statement_timeout = 0"); await c.query("SET lock_timeout = '10s'");
    for (const [name, sql] of LATE_INDEXES) {
      const st = (await c.query('SELECT i.indisvalid AS ok FROM pg_class x JOIN pg_index i ON i.indexrelid = x.oid WHERE x.relname = $1', [name])).rows[0];
      if (st && st.ok) { ready.add(name); continue; }
      if (st) { await c.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`); }
      const t0 = Date.now();
      await c.query(sql);
      ready.add(name);
      console.log(`[db] index ${name} built in ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  } finally { await c.end().catch(() => {}); }
}
const indexReady = (name) => ready.has(name);

// A second connection, outside the pool that serves requests, for the handful of jobs that read a lot of rows
// in one go (the nudge sweep, a broadcast's recipient pages, counting an audience): on 6 December these kept
// losing the race for one of the pool's slots behind thousands of per-request queries, then timing out anyway
// once they got one. One connection, lazily made and remade if it drops, with room to actually finish.
let sidePromise = null;
function sideConnect() {
  const { Client } = require('pg');
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined });
  c.on('error', (e) => { console.warn('[db] side connection:', e.message); if (sidePromise && sidePromise.c === c) { sidePromise = null; } });
  const p = c.connect()
    .then(() => c.query("SET statement_timeout = '90s'")) // the heaviest of these (counting "everyone") used to get 120s of its own
    .then(() => c.query('SET max_parallel_workers_per_gather = 0'))
    .then(() => c);
  p.c = c;
  return p;
}
async function sideQuery(text, params) {
  if (!sidePromise) { sidePromise = sideConnect(); }
  let c;
  try { c = await sidePromise; } catch (e) { sidePromise = null; throw e; }
  try { return await c.query(text, params); } catch (e) { if (/ECONNRESET|terminat|Client has encountered|connection/i.test(e.message || '')) { sidePromise = null; } throw e; }
}

module.exports = { pool, migrate, q, sideQuery, dbStats, dbLag: () => Math.round(lagAvg), buildIndexes, indexReady };
