// Copying the database to another server (December 2026, the move off Livops). Livops gives its Postgres no outside
// port and its SSH tunnel did not answer, so the app hands its own tables over HTTPS instead: the new server asks for
// one table a page at a time, in primary-key order, and gets the rows as JSON lines (scripts/import-from.js).
// Off unless EXPORT_TOKEN is set (32+ characters); every request must carry it. Connections of its own, outside the pool
// that serves players, closed again after a minute without requests. Remove EXPORT_TOKEN once the move is done.
const crypto = require('crypto');
const zlib = require('zlib');
const { Pool } = require('pg');

const TOKEN = process.env.EXPORT_TOKEN || '';
const ON = TOKEN.length >= 32;
const MAX_ROWS = 20000;

// One connection while the game runs (it must not take players' database slots); MOVING=1 (src/maintenance.js) sets
// EXPORT_CONNS higher, since then nothing else uses the database and the copy is the downtime.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined,
  max: Math.max(1, Math.min(8, Number(process.env.EXPORT_CONNS || 1))),
  idleTimeoutMillis: 60000,
  options: '-c statement_timeout=60000 -c max_parallel_workers_per_gather=0'
});
pool.on('error', (e) => console.warn('[export] connection:', e.message));
const query = (text, params) => pool.query(text, params);

let tables = null; // name → { pk: [[col, type]], cols: [[col, type, notnull, default]], rows, bytes }
async function loadTables() {
  const r = await query(`SELECT c.relname AS t, c.reltuples::bigint AS rows, pg_relation_size(c.oid) AS bytes,
      (SELECT json_agg(json_build_array(a.attname, format_type(a.atttypid, a.atttypmod)) ORDER BY k.ord)
         FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum, ord)
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
        WHERE i.indrelid = c.oid AND i.indisprimary) AS pk,
      (SELECT json_agg(json_build_array(a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid)) ORDER BY a.attnum)
         FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS cols
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = current_schema() AND c.relkind = 'r' ORDER BY c.relname`);
  const m = new Map();
  for (const x of r.rows) { m.set(x.t, { pk: x.pk || [], cols: x.cols || [], rows: Number(x.rows), bytes: Number(x.bytes) }); }
  tables = m;
  return m;
}

const qi = (s) => '"' + String(s).replace(/"/g, '""') + '"';
function authorized(req) {
  const got = Buffer.from(String(req.headers['x-export-token'] || '')), want = Buffer.from(TOKEN);
  return ON && got.length === want.length && crypto.timingSafeEqual(got, want);
}
function send(req, res, code, body, headers) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const h = Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, headers || {});
  if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) && buf.length > 1024) { buf = zlib.gzipSync(buf, { level: 1 }); h['content-encoding'] = 'gzip'; }
  h['content-length'] = buf.length;
  res.writeHead(code, h);
  res.end(buf);
}

/** Handles /api/export/*; returns false for any other path. */
async function handle(req, res, url) {
  if (!url.pathname.startsWith('/api/export/')) { return false; }
  if (!authorized(req)) { send(req, res, 404, { error: 'not found' }); return true; }
  try {
    if (url.pathname === '/api/export/tables') {
      const m = await loadTables();
      send(req, res, 200, [...m].map(([t, v]) => ({ t, pk: v.pk, cols: v.cols, rows: v.rows, bytes: v.bytes })));
      return true;
    }
    if (url.pathname === '/api/export/bounds') {
      const m = tables || await loadTables();
      const t = url.searchParams.get('t'), info = m.get(t);
      if (!info || info.pk.length !== 1) { send(req, res, 400, { error: 'needs a one-column primary key' }); return true; }
      const c = qi(info.pk[0][0]);
      const r = await query(`SELECT min(${c})::text AS lo, max(${c})::text AS hi FROM ${qi(t)}`);
      send(req, res, 200, r.rows[0]);
      return true;
    }
    if (url.pathname === '/api/export/rows') {
      const m = tables || await loadTables();
      const t = url.searchParams.get('t'), info = m.get(t);
      if (!info || !info.pk.length) { send(req, res, 400, { error: 'unknown table or no primary key' }); return true; }
      const n = Math.max(1, Math.min(MAX_ROWS, Number(url.searchParams.get('n')) || 5000));
      const cols = info.pk.map(([c]) => qi(c)).join(', ');
      const params = [];
      let where = '';
      const after = url.searchParams.get('after');
      if (after) {
        const vals = JSON.parse(after);
        if (!Array.isArray(vals) || vals.length !== info.pk.length) { send(req, res, 400, { error: 'bad after' }); return true; }
        vals.forEach((v) => params.push(v));
        where = `WHERE (${cols}) > (${info.pk.map(([, type], i) => `$${i + 1}::${type}`).join(', ')})`;
      }
      // a range's upper end (one-column keys): lets the importer copy one big table in several parts at once
      const until = url.searchParams.get('until');
      if (until !== null && info.pk.length === 1) {
        params.push(until);
        where += `${where ? ' AND' : 'WHERE'} ${cols} <= $${params.length}::${info.pk[0][1]}`;
      }
      const r = await query(`SELECT row_to_json(x)::text AS j, json_build_array(${info.pk.map(([c]) => 'x.' + qi(c) + '::text').join(', ')})::text AS k
        FROM ${qi(t)} x ${where} ORDER BY ${cols} LIMIT ${n}`, params);
      const last = r.rows.length ? r.rows[r.rows.length - 1].k : '';
      send(req, res, 200, r.rows.map((x) => x.j).join('\n'), { 'content-type': 'application/x-ndjson; charset=utf-8', 'x-next': encodeURIComponent(last), 'x-count': String(r.rows.length) });
      return true;
    }
    send(req, res, 404, { error: 'not found' });
  } catch (e) {
    console.warn('[export]', e.message);
    send(req, res, 500, { error: e.message });
  }
  return true;
}

if (ON) { console.log('[export] database export is ON (EXPORT_TOKEN set)'); }
module.exports = { handle, on: ON };
