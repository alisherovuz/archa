#!/usr/bin/env node
// Copies the live database into this server's Postgres through the app's export route (src/export.js).
// Run on the NEW server, as the postgres superuser (so foreign keys can be paused while tables arrive in any order):
//
//   sudo -u postgres env $(cat /etc/archa/import.env | xargs) node scripts/import-from.js [fresh|events]
//
// /etc/archa/import.env holds EXPORT_URL (https://www.archa.site) and EXPORT_TOKEN; TARGET_DB defaults to the local
// socket, database "archa".
//   fresh  (default) empties every table here and copies all of them again
//   events copies only the events rows newer than the newest one here (the activity log only grows), and every other
//          table fully: the cutover run, after a fresh one earlier the same night
// It prints a line per table and a check at the end: rows copied against rows here.
const { Client } = require('pg');

const BASE = String(process.env.EXPORT_URL || '').replace(/\/$/, '');
const TOKEN = process.env.EXPORT_TOKEN || '';
const TARGET = process.env.TARGET_DB || 'postgres:///archa?host=/var/run/postgresql';
const MODE = process.argv[2] || 'fresh';
const PAGE = Number(process.env.PAGE || 10000);
const PARALLEL = Number(process.env.PARALLEL || 3);
const APPEND_ONLY = new Set(['events']);
if (!BASE || TOKEN.length < 32) { console.error('EXPORT_URL and EXPORT_TOKEN (32+ characters) are needed'); process.exit(1); }
if (!['fresh', 'events'].includes(MODE)) { console.error('mode is fresh or events'); process.exit(1); }

const qi = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(path) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { 'x-export-token': TOKEN, 'accept-encoding': 'gzip' } });
      if (r.status !== 200) { throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`); }
      return r;
    } catch (e) {
      if (i >= 6) { throw e; }
      console.warn(`  retry ${i} (${e.message})`);
      await sleep(1000 * i * i);
    }
  }
}

async function main() {
  const t0 = Date.now();
  const tables = await (await get('/api/export/tables')).json();
  console.log(`source: ${tables.length} tables, ~${Math.round(tables.reduce((a, x) => a + x.bytes, 0) / 1048576)} MB of rows`);

  const db = new Client({ connectionString: TARGET });
  await db.connect();
  await db.query('SET synchronous_commit = off');
  // the app's own schema first (tables, columns, indexes), so this copy matches what the code expects
  process.env.DATABASE_URL = TARGET;
  const appDb = require('../src/db');
  await appDb.migrate();
  await appDb.pool.end();
  // then anything the source has that the schema code doesn't create up front (regions.js adds its own at run time)
  const have = new Map();
  for (const r of (await db.query("SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema = 'public'")).rows) {
    if (!have.has(r.t)) { have.set(r.t, new Set()); }
    have.get(r.t).add(r.c);
  }
  const plain = (d) => d && !/nextval\(/i.test(d) ? ` DEFAULT ${d}` : '';
  for (const tb of tables) {
    if (!have.has(tb.t)) {
      const cols = tb.cols.map(([c, type, nn, d]) => `${qi(c)} ${type}${nn ? ' NOT NULL' : ''}${plain(d)}`);
      if (tb.pk.length) { cols.push(`PRIMARY KEY (${tb.pk.map(([c]) => qi(c)).join(', ')})`); }
      await db.query(`CREATE TABLE ${qi(tb.t)} (${cols.join(', ')})`);
      await db.query(`ALTER TABLE ${qi(tb.t)} OWNER TO archa`).catch(() => {});
      console.log(`  made table ${tb.t}`);
      continue;
    }
    for (const [c, type, , d] of tb.cols) {
      if (!have.get(tb.t).has(c)) { await db.query(`ALTER TABLE ${qi(tb.t)} ADD COLUMN ${qi(c)} ${type}${plain(d)}`); console.log(`  added ${tb.t}.${c}`); }
    }
  }
  await db.end();

  const todo = tables.filter((x) => x.pk.length).sort((a, b) => b.bytes - a.bytes);
  const skipped = tables.filter((x) => !x.pk.length).map((x) => x.t);
  if (skipped.length) { console.warn('no primary key, not copied:', skipped.join(', ')); }
  const done = [];
  // emptied together in one go (a table that others point at can't be emptied on its own)
  const wipe = todo.filter((x) => !(MODE === 'events' && APPEND_ONLY.has(x.t)));
  if (wipe.length) { const w = new Client({ connectionString: TARGET }); await w.connect(); await w.query(`TRUNCATE ${wipe.map((x) => qi(x.t)).join(', ')}`); await w.end(); }

  // Jobs: a table, or for a big table with a one-column number key, a slice of its key range, so that the biggest
  // tables (plays, users, trees) come over in several parts at once instead of one after another.
  const SPLIT = Number(process.env.SPLIT || PARALLEL);
  const jobs = [];
  for (const tb of todo) {
    const num = tb.pk.length === 1 && /^(integer|bigint|smallint)$/.test(tb.pk[0][1]);
    let after = '';
    if (MODE === 'events' && APPEND_ONLY.has(tb.t) && tb.pk.length === 1) {
      const c = new Client({ connectionString: TARGET }); await c.connect();
      const m = (await c.query(`SELECT max(${qi(tb.pk[0][0])})::text AS m FROM ${qi(tb.t)}`)).rows[0].m;
      await c.end();
      if (m !== null) { after = m; }
    }
    if (num && SPLIT > 1 && tb.bytes > Number(process.env.SPLIT_MB || 50) * 1048576) {
      const b = await (await get(`/api/export/bounds?t=${encodeURIComponent(tb.t)}`)).json();
      if (b.lo !== null) {
        const lo = BigInt(after || (BigInt(b.lo) - 1n).toString()), hi = BigInt(b.hi);
        if (hi > lo) {
          const step = (hi - lo) / BigInt(SPLIT) + 1n;
          const parts = [];
          for (let a = lo; a < hi; a += step) { parts.push([a.toString(), (a + step < hi ? a + step : hi).toString()]); }
          const t = { tb, left: parts.length, got: 0, s0: Date.now() };
          parts.forEach(([a, z]) => jobs.push({ t, after: JSON.stringify([a]), until: z }));
          continue;
        }
      }
    }
    jobs.push({ t: { tb, left: 1, got: 0, s0: Date.now() }, after: after ? JSON.stringify([after]) : '', until: null });
  }

  async function run(job) {
    const tb = job.t.tb;
    const c = new Client({ connectionString: TARGET });
    await c.connect();
    await c.query('SET synchronous_commit = off');
    await c.query('SET session_replication_role = replica'); // foreign keys wait: tables arrive in any order
    let after = job.after, got = 0;
    for (;;) {
      const r = await get(`/api/export/rows?t=${encodeURIComponent(tb.t)}&n=${PAGE}${after ? '&after=' + encodeURIComponent(after) : ''}${job.until !== null ? '&until=' + encodeURIComponent(job.until) : ''}`);
      const n = Number(r.headers.get('x-count') || 0);
      const body = await r.text();
      if (!n) { break; }
      await c.query(`INSERT INTO ${qi(tb.t)} SELECT * FROM json_populate_recordset(NULL::${qi(tb.t)}, $1::json)`, ['[' + body.split('\n').join(',') + ']']);
      got += n; job.t.got += n;
      after = decodeURIComponent(r.headers.get('x-next') || '');
      if (n < PAGE) { break; }
      if (job.t.got % (PAGE * 20) < n) { console.log(`  ${tb.t}: ${job.t.got.toLocaleString('en')} rows…`); }
    }
    if (--job.t.left === 0) {
      const here = Number((await c.query(`SELECT count(*) AS n FROM ${qi(tb.t)}`)).rows[0].n);
      done.push({ t: tb.t, got: job.t.got, here });
      console.log(`${tb.t}: ${job.t.got.toLocaleString('en')} rows copied, ${here.toLocaleString('en')} here, ${Math.round((Date.now() - job.t.s0) / 1000)} s`);
    }
    await c.end();
  }
  const queue = jobs.slice();
  await Promise.all(Array.from({ length: PARALLEL }, async () => { while (queue.length) { await run(queue.shift()); } }));

  // serial columns carry on after the copied ids
  const fin = new Client({ connectionString: TARGET });
  await fin.connect();
  const seqs = (await fin.query(`SELECT table_name t, column_name c FROM information_schema.columns
    WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`)).rows;
  for (const s of seqs) {
    await fin.query(`SELECT setval(pg_get_serial_sequence($1, $2), GREATEST(1, (SELECT COALESCE(max(${qi(s.c)}), 0) FROM ${qi(s.t)})))`, [s.t, s.c]);
  }
  await fin.query('ANALYZE');
  await fin.end();
  const off = done.filter((x) => MODE === 'fresh' && x.got !== x.here);
  console.log(`\ndone in ${Math.round((Date.now() - t0) / 1000)} s: ${done.length} tables, ${done.reduce((a, x) => a + x.got, 0).toLocaleString('en')} rows, sequences set`);
  console.log(off.length ? 'MISMATCH: ' + off.map((x) => `${x.t} ${x.got}/${x.here}`).join(', ') : 'every table: rows here = rows copied');
}
main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
