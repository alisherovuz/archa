// The regions race against a real Postgres (the app's schema):
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/regions.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create, N } = require('../src/regions.js');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
let clock = Date.parse('2026-12-04T10:00:00Z');
const make = () => create({ q: db.q, now: () => clock, stat: () => {} });

async function reset() {
  await db.migrate();
  await db.q('TRUNCATE plays, trees, users, user_regions, region_lights, region_days RESTART IDENTITY CASCADE');
  await db.q("INSERT INTO users (id, first_name) VALUES (1, 'A'), (2, 'B'), (3, 'C')");
  await db.q("INSERT INTO trees (code, owner_id, owner_name, lang, questions) VALUES ('T1', 3, 'C', 'uz', '[]'), ('T2', 3, 'C', 'uz', '[]')");
  await db.q("INSERT INTO plays (tree_id, user_id, name, score, finished_at) VALUES (1, 1, 'A', 5, now()), (2, 1, 'A', 3, now()), (1, 2, 'B', 2, NULL)");
}

test('no region yet: a finished game asks; the first pick counts earlier finished games; later games add one each', async () => {
  await reset(); const R = make(); await R.load();
  assert.deepStrictEqual(await R.played(1), { ask: true });
  const p = await R.pick(1, 5);
  assert.deepStrictEqual([p.ok, p.id, p.gained], [true, 5, 2], 'two finished games, the unfinished one does not count');
  assert.deepStrictEqual(await R.played(1), { id: 5, n: 1 });
  const b = R.board();
  assert.strictEqual(b.total, 3); assert.strictEqual(b.today, 3);
  assert.strictEqual(b.list[0].id, 5); assert.strictEqual(b.list[0].rank, 1);
  // changing region later: no second backfill, earlier lights stay where they were lit
  const p2 = await R.pick(1, 3);
  assert.strictEqual(p2.gained, 0);
  await R.played(1);
  assert.strictEqual(R.board().list.find((x) => x.id === 3).n, 1);
  assert.strictEqual((await R.pick(2, 99)).ok, false, 'no such region');
});

test('written every few seconds, read back after a restart; a new day starts today from zero', async () => {
  await reset(); const R = make(); await R.load();
  await R.pick(2, 9); await R.played(2); await R.played(2);
  await R.flush(); await R.flush();
  const R2 = make(); await R2.load();
  assert.strictEqual(R2.board().list.find((x) => x.id === 9).n, 2);
  assert.strictEqual(R2.board().today, 2);
  clock += 24 * 3600000;
  const R3 = make(); await R3.load();
  assert.strictEqual(R3.board().total, 2); assert.strictEqual(R3.board().today, 0);
  await R3.played(2);
  assert.strictEqual(R3.board().today, 1);
  assert.strictEqual(R3.board().list.length, N);
});

test("view: the person's region and place; a failed write is tried again", async () => {
  await reset(); const R = make(); await R.load();
  await R.pick(1, 7); await R.pick(2, 4); await R.played(2); await R.played(2);
  const v = await R.view(1);
  assert.deepStrictEqual([v.mine, v.rank], [7, 2]);
  assert.deepStrictEqual([(await R.view(0)).mine, (await R.view(0)).rank], [null, null]);
  const R2 = create({ q: async (sql, p) => { if (/INSERT INTO region_lights/.test(sql)) { throw new Error('timeout'); } return db.q(sql, p); }, now: () => clock });
  await R2.load(); await R2.pick(3, 2);
  await R2.played(3);
  await assert.rejects(R2.flush());
  assert.strictEqual(R2._state().add[2], 1, 'kept for the next try');
});

(async () => {
  let ok = 0;
  for (const [name, fn] of tests) {
    try { await fn(); ok++; console.log('  ok ', name); } catch (e) { console.log('  FAIL', name); console.log(e); process.exitCode = 1; }
  }
  console.log(`\n${ok === tests.length ? 'all ' + ok + ' passed' : ok + ' of ' + tests.length + ' passed'}`);
  await db.pool.end();
})();
