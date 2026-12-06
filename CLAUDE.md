# Archa — notes for anyone (human or Claude) working on this repo

Archa is a Telegram Mini App + bot (@archa_ai) and a website (www.archa.site): you answer 10 questions about yourself,
friends guess, and each friend's bauble hangs on the branch that matches their score. Launched 29–30 Nov 2026;
2.7M+ players by 6 Dec. Production serves real traffic (10–30k requests a minute), so every push matters.

## Where it runs
- **Livops** project `archa` (id `a375519c-92bf-4745-8e06-edbaa40c338d`), one Node process, 2 GB tier.
  Every push to `main` deploys by itself in ~20 s; a deploy runs old and new side by side for ~15 s.
- **Postgres 16** on Livops (id `04850d31-c9d6-42a4-a76d-05cf883cdf77`), 15 GB disk (the largest tier),
  `max_connections` 40, pool `PG_POOL` (see src/db.js for why two pools must fit during a deploy).
  Snapshots every 6 h (`list_backups`).
- Secrets live in Livops variables only (BOT_TOKEN, ADMIN_PASSWORD, WEBHOOK_SECRET, DATABASE_URL…). **Never paste a
  secret into a chat, a commit, a PR or a screenshot.** Chats get shared; on 6 Dec a shared chat leaked the admin password.

## Code map
- `src/server.js` — HTTP API, static files, bot updates, admin API, broadcasts, nudges. Big; search by route.
- `src/db.js` — schema (created/migrated on start), pool, query stats, late CONCURRENTLY indexes.
- `src/assets.js` — bundles `public/*.js` into one hashed file at start. The client is plain ES5-style JS on purpose:
  old Android WebViews must be able to parse it (no `?.`, `??`, `/u` regex literals with `\p{}`).
- Features, one module each: `qorbobo*.js` (group game), `letters.js` (New Year letters, open 1 Jan 00:00 Tashkent),
  `channels.js` (trees posted in channels), `partners.js` (paid partner channels behind the must-join gate),
  `pay.js` (card payments by receipt), `webads.js` (Monetag on the website only), `regions.js`, `top.js`,
  `daily.js` (/today report, morning message), `milestone.js`, `groupmsg.js`, `prune.js` (activity-log retention).
- `public/` — the Mini App and website (same app; web visitors have negative user ids).
- `test/*.test.js` — run with `node test/<name>.test.js`; most use a pretend database, some need `DATABASE_URL`.

## Rules learned the hard way
- **The database is the bottleneck, not the app server.** Heavy counts over `users`/`plays`/`trees` have crashed it.
  Admin/analysis queries: use indexes, stat_days/stat_hours, or the cached overview. No ad-hoc full scans at peak
  (18:00–23:00 Tashkent). Parallel workers fail here (container shared memory), so heavy queries set
  `max_parallel_workers_per_gather = 0`.
- **Disk**: `events` is the activity log and was 3 GB by 6 Dec. `EVENTS_KEEP_DAYS` turns on pruning (src/prune.js).
  Totals that must survive go into `stat_days`/`stat_hours` via `bump()`, not into `events`. High-volume event types
  belong in `COUNT_ONLY` in server.js.
- **One bot token carries everything** (game, notifications, broadcasts, Qorbobo). Telegram rate limits and user
  blocks/reports affect all of it. Broadcasts: at most one per segment per week; never to "everyone" by default.
- Writes to the users row are throttled; events are batched once a second; trees and boards are cached in memory.
  Keep it that way: per-tap database writes broke things at peak.
- Telegram Stories can only carry tappable links for Premium users; Instagram link stickers work for everyone.
- Admin panel: `/admin` on the website, password in `ADMIN_PASSWORD` (changing it logs everyone out). Admin Telegram
  ids in `ADMIN_IDS`.

## Working on it
- Small, tested changes; one concern per commit. Prefer a branch + PR when the change is risky.
- After a deploy, read the minute lines in the log: `[db]`, `[health]`, `[core]`, `[bot]`, `[qorbobo]`.
  Roll back with Livops `rollback` to the previous deploy if errors jump.
