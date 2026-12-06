// The activity-log pruner against a pretend database: node test/prune.test.js
'use strict';
const assert = require('assert');
const { create } = require('../src/prune.js');

function world(n, keepFrom) {
  // rows 1..n; rows with id >= keepFrom are "young enough"
  const w = { rows: new Set(), queries: [] };
  for (let i = 1; i <= n; i++) { w.rows.add(i); }
  w.q = async (sql, p) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    w.queries.push(s);
    if (/^SELECT id FROM events WHERE at >= now\(\) - make_interval\(days => \$1\) ORDER BY at ASC LIMIT 1$/.test(s)) {
      const ids = [...w.rows].filter((x) => x >= keepFrom).sort((a, b) => a - b);
      return { rows: ids.length ? [{ id: String(ids[0]) }] : [] };
    }
    if (s === 'SELECT max(id) AS m FROM events') { return { rows: [{ m: w.rows.size ? String(Math.max(...w.rows)) : null }] }; }
    if (s === 'SELECT min(id) AS m FROM events') { return { rows: [{ m: w.rows.size ? String(Math.min(...w.rows)) : null }] }; }
    if (s === 'DELETE FROM events WHERE id >= $1 AND id < $2') {
      let c = 0; for (const x of [...w.rows]) { if (x >= p[0] && x < p[1]) { w.rows.delete(x); c++; } }
      return { rowCount: c };
    }
    throw new Error('unexpected query: ' + s);
  };
  return w;
}

(async () => {
  // off without EVENTS_KEEP_DAYS: touches nothing
  {
    const w = world(100, 50);
    const p = create({ q: w.q, keepDays: undefined, log: () => {} });
    assert.strictEqual(await p.step(), 0);
    assert.strictEqual(w.queries.length, 0);
  }
  // deletes old rows in batches, never a young one, then stops
  {
    const w = world(1000, 701);
    const p = create({ q: w.q, keepDays: 3, batch: 250, log: () => {} });
    let total = 0, d;
    for (let i = 0; i < 10; i++) { d = await p.step(); total += d; }
    assert.strictEqual(total, 700);
    assert.strictEqual(w.rows.size, 300);
    assert.ok([...w.rows].every((x) => x >= 701));
    assert.strictEqual(p.stats(), 700);
    assert.strictEqual(p.stats(), 0);
  }
  // skips its turn while the database is busy
  {
    const w = world(100, 50);
    let busy = true;
    const p = create({ q: w.q, keepDays: 3, batch: 10, busy: () => busy, log: () => {} });
    assert.strictEqual(await p.step(), 0);
    assert.strictEqual(w.rows.size, 100);
    busy = false;
    assert.strictEqual(await p.step(), 10);
  }
  // nothing young at all (a quiet log): keeps the newest row's successor as the cut, so deletes everything older
  {
    const w = world(50, 10 ** 9);
    const p = create({ q: w.q, keepDays: 3, batch: 100, log: () => {} });
    await p.step();
    assert.strictEqual(w.rows.size, 0);
  }
  // a database error is logged, not thrown, and the next round starts over
  {
    const w = world(100, 50);
    let fail = true; const said = [];
    const q = (sql, p) => (fail && /DELETE/.test(sql) ? Promise.reject(new Error('timeout')) : w.q(sql, p));
    const p = create({ q, keepDays: 3, batch: 20, log: (...a) => said.push(a.join(' ')) });
    assert.strictEqual(await p.step(), 0);
    assert.ok(said.some((x) => /timeout/.test(x)));
    fail = false;
    assert.strictEqual(await p.step(), 20);
  }
  console.log('prune: all good');
})().catch((e) => { console.error(e); process.exit(1); });
