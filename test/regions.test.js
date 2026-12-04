// Viloyatlar archasi against a pretend database: node test/regions.test.js
'use strict';
const assert = require('assert');
const { create } = require('../src/regions.js');

function world() {
  const w = { users: new Map(), trees: new Map(), games: new Map(), lights: new Map(), stats: {}, col: true, tbl: true, queries: [], fail: false };
  w.q = async (sql, p) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    w.queries.push(s);
    if (w.fail) { throw new Error('database down'); }
    if (/information_schema/.test(s)) { return { rows: [{ col: w.col, tbl: w.tbl }] }; }
    if (/^CREATE TABLE IF NOT EXISTS region_lights/.test(s)) { w.tbl = true; return { rows: [] }; }
    if (/ALTER TABLE users ADD COLUMN IF NOT EXISTS region/.test(s)) { w.col = true; return { rows: [] }; }
    if (/^WITH c AS/.test(s)) {
      const c = new Map();
      for (const id of p[0]) { const r = (w.users.get(id) || {}).region; if (r) { c.set(r, (c.get(r) || 0) + 1); } }
      return { rows: [...c].map(([region, n]) => { w.lights.set(region, (w.lights.get(region) || 0) + n); return { region, n: String(w.lights.get(region)) }; }) };
    }
    if (/^SELECT region, n FROM region_lights/.test(s)) { return { rows: [...w.lights].map(([region, n]) => ({ region, n: String(n) })) }; }
    if (/AND region IS NULL RETURNING id/.test(s)) { const u = w.users.get(p[0]); if (u && !u.region) { u.region = p[1]; return { rows: [{ id: p[0] }] }; } return { rows: [] }; }
    if (/IS DISTINCT FROM/.test(s)) { const u = w.users.get(p[0]); if (u && u.region !== p[1]) { u.region = p[1]; return { rows: [{ id: p[0] }] }; } return { rows: [] }; }
    if (/FROM trees WHERE owner_id/.test(s)) { return { rows: [{ trees: w.trees.get(p[0]) || 0, games: w.games.get(p[0]) || 0 }] }; }
    if (/^INSERT INTO region_lights \(region, n\) VALUES/.test(s)) { w.lights.set(p[0], (w.lights.get(p[0]) || 0) + p[1]); return { rows: [{ n: String(w.lights.get(p[0])) }] }; }
    throw new Error('unexpected query: ' + s);
  };
  w.r = create({ q: w.q, stat: (k, n) => { w.stats[k] = (w.stats[k] || 0) + (n || 1); }, every: 1e9 });
  return w;
}

(async () => {
  let n = 0;
  const ok = (name) => { n++; console.log('✓', name); };

  {
    const w = world();
    w.col = false; w.tbl = false;
    await w.r.tick();
    assert(w.r.ready() && w.col && w.tbl, 'adds the column and the table when the migration could not');
    assert(w.queries.some((s) => /SET LOCAL lock_timeout/.test(s)), 'never waits long for the users table');
    ok('a missing column or table is added, with a short lock wait');
  }

  {
    const w = world();
    await w.r.tick();
    const b = w.r.board();
    assert.strictEqual(b.list.length, 14, 'the 14 regions race; abroad is apart');
    assert.deepStrictEqual(b.list.map((r) => r.rank), [...Array(14).keys()].map((i) => i + 1));
    assert.strictEqual(b.total, 0);
    ok('an empty race: 14 regions ranked by id, nothing lit');
  }

  {
    const w = world();
    w.users.set(1, {}); w.trees.set(1, 1); w.games.set(1, 6);
    w.users.set(2, {}); w.games.set(2, 2);
    await w.r.tick();
    const a = await w.r.choose(1, 8);
    assert.strictEqual(a.first, true); assert.strictEqual(a.added, 7, 'a first pick counts the tree and the 6 games already played');
    const rows = a.board.list;
    assert.strictEqual(rows[0].id, 8); assert.strictEqual(rows[0].n, 7); assert.strictEqual(rows[0].rank, 1);
    const again = await w.r.choose(1, 5);
    assert.strictEqual(again.first, false); assert.strictEqual(again.added, 0, 'changing region adds nothing');
    assert.strictEqual(w.users.get(1).region, 5);
    assert.strictEqual(w.r.board().list.find((r) => r.id === 8).n, 7, 'old lights stay where they were');
    await assert.rejects(w.r.choose(2, 16), /bad region/);
    await assert.rejects(w.r.choose(2, 0), /bad region/);
    assert.strictEqual(w.stats.region_pick, 1); assert.strictEqual(w.stats.region_change, 1);
    ok('first pick counts the past once; a change only moves future lights; bad ids refused');
  }

  {
    const w = world();
    w.users.set(1, { region: 3 }); w.users.set(2, { region: 3 }); w.users.set(3, {}); w.users.set(4, { region: 15 });
    await w.r.tick();
    [1, 2, 2, 3, 4, 1].forEach((id) => w.r.credit(id));
    assert.strictEqual(w.r._pending(), 6);
    await w.r.tick();
    const b = w.r.board();
    assert.strictEqual(b.list[0].id, 3); assert.strictEqual(b.list[0].n, 4, 'four lights for Andijon: one per tree or game, the same person counted each time');
    assert.strictEqual(b.abroad, 1, 'abroad is counted on its own line');
    assert.strictEqual(b.total, 5, 'someone without a region lights nothing yet');
    assert.strictEqual(w.stats.region_light, 5);
    const writes = w.queries.filter((s) => /^WITH c AS/.test(s)).length;
    assert.strictEqual(writes, 1, 'six games, one write');
    ok('games are written in one batch per tick; people without a region are skipped');
  }

  {
    const w = world();
    w.users.set(1, {}); w.trees.set(1, 1); w.games.set(1, 1);
    await w.r.tick();
    w.r.credit(1); w.r.credit(1); // made a tree and finished a game a moment ago, then picked a region
    const a = await w.r.choose(1, 9);
    assert.strictEqual(a.added, 2);
    await w.r.tick();
    assert.strictEqual(w.r.board().list[0].n, 2, 'counted by the pick, not again by the batch');
    ok('a pick right after playing counts those games once');
  }

  {
    const w = world();
    w.users.set(1, { region: 12 });
    await w.r.tick();
    w.r.credit(1); w.r.credit(1);
    w.fail = true;
    await w.r.tick();
    assert.strictEqual(w.r._pending(), 2, 'kept for the next tick when the database is down');
    w.fail = false;
    await w.r.tick();
    assert.strictEqual(w.r.board().list[0].n, 2);
    assert.strictEqual(w.r._pending(), 0);
    ok('a failed write is retried, nothing lost and nothing doubled');
  }

  {
    const w = world();
    for (let i = 1; i <= 3; i++) { w.users.set(i, { region: i === 3 ? 7 : 4 }); }
    await w.r.tick();
    w.r.credit(1); w.r.credit(2); w.r.credit(3);
    await w.r.tick();
    const b = w.r.board();
    assert.deepStrictEqual(b.list.slice(0, 2).map((r) => [r.id, r.n, r.rank]), [[4, 2, 1], [7, 1, 2]]);
    ok('the board is ranked by lights');
  }

  console.log(`\n${n} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
