// 🏆 The trees with the most friends, across all of Archa.
//
// A friend is someone who finished the owner's quiz (the same count as the tree's level: 3 Kumush, 10 Oltin, 25 Olmos).
// tree_friends keeps that number per tree: written whenever a game on the tree finishes, and filled in once for the
// trees that existed before (in small id ranges, in the background, after start). Deleted trees leave it.
// The top 100 and a histogram of counts (for anyone's rank) are read every 3 minutes, so a visit to the board costs
// the server one small lookup of the visitor's own tree.
'use strict';

function create(opts) {
  const q = opts.q, log = opts.log || console;
  const now = opts.now || (() => Date.now());
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const TOP = 100, EVERY = 3 * 60000;

  let ready = false, top = [], above = new Map(), counts = [], at = 0, total = 0, busy = false;

  /** A game just finished and the board already counted the tree's friends: keep that number. */
  function set(treeId, n) {
    if (!treeId) { return Promise.resolve(); }
    return q(`INSERT INTO tree_friends (tree_id, n) VALUES ($1, $2) ON CONFLICT (tree_id) DO UPDATE SET n = EXCLUDED.n
              WHERE tree_friends.n IS DISTINCT FROM EXCLUDED.n`, [treeId, Number(n) || 0]).catch(() => {});
  }
  function drop(treeId) { return q('DELETE FROM tree_friends WHERE tree_id=$1', [treeId]).catch(() => {}); }

  /** Once: every tree's count, a small range of tree ids at a time, in the background.
   *  The plays table is big and the database busy, so the range adapts: it halves when a step is slow or times out,
   *  and grows again when steps are quick. Where it got to is saved, so a restart carries on instead of starting over.
   *  The board says "being prepared" until this is done, so nobody sees half-counted ranks. */
  let filling = true; // until we know every tree has been counted
  async function backfill() {
    if ((await q("SELECT value FROM settings WHERE key='top_backfill'")).rows[0]) { filling = false; return; }
    const max = Number((await q('SELECT coalesce(max(id), 0) AS m FROM trees')).rows[0].m);
    const saved = (await q("SELECT value FROM settings WHERE key='top_backfill_at'")).rows[0];
    let a = saved ? Number(saved.value) || 0 : 0, size = 1000, fails = 0, steps = 0;
    const t0 = now();
    if (a) { log.log(`[top] counting friends again from tree ${a} of ${max}`); }
    while (a <= max) {
      const s0 = now();
      try {
        // count over the plays index alone first, then keep the trees that still exist
        await q(`INSERT INTO tree_friends (tree_id, n)
                 SELECT x.tree_id, x.k FROM (SELECT tree_id, count(*)::int AS k FROM plays
                   WHERE finished_at IS NOT NULL AND tree_id >= $1 AND tree_id < $2 GROUP BY tree_id) x
                 JOIN trees t ON t.id = x.tree_id AND t.deleted_at IS NULL
                 ON CONFLICT (tree_id) DO UPDATE SET n = EXCLUDED.n WHERE tree_friends.n IS DISTINCT FROM EXCLUDED.n`, [a, a + size]);
      } catch (e) {
        fails++;
        size = Math.max(100, Math.floor(size / 2));
        if (fails % 10 === 0) { log.warn(`[top] counting is struggling at tree ${a} (${e.message}), resting a few minutes`); await sleep(5 * 60000); }
        else { await sleep(5000); }
        continue;
      }
      fails = 0; a += size; steps++;
      const took = now() - s0;
      if (took > 3000) { size = Math.max(100, Math.floor(size / 2)); } else if (took < 600) { size = Math.min(5000, size * 2); }
      if (steps % 50 === 0) {
        await q("INSERT INTO settings (key, value) VALUES ('top_backfill_at', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [String(a)]).catch(() => {});
        log.log(`[top] friends counted up to tree ${a} of ${max} (${Math.round(a / Math.max(1, max) * 100)}%)`);
      }
      await sleep(Math.min(2000, Math.max(250, took))); // rest about as long as the step took: never more than half the database's time
    }
    await q("INSERT INTO settings (key, value) VALUES ('top_backfill', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [new Date().toISOString()]);
    await q("DELETE FROM settings WHERE key='top_backfill_at'").catch(() => {});
    filling = false;
    log.log(`[top] friends counted on every tree in ${Math.round((now() - t0) / 1000)} s`);
  }

  async function refresh() {
    if (busy) { return; }
    busy = true;
    try {
      // a few extra rows, in case some of the best trees were deleted since
      const rows = (await q(`SELECT f.tree_id, f.n, t.owner_id, t.owner_name FROM (SELECT tree_id, n FROM tree_friends WHERE n > 0 ORDER BY n DESC, tree_id ASC LIMIT ${TOP + 20}) f
                             JOIN trees t ON t.id = f.tree_id AND t.deleted_at IS NULL ORDER BY f.n DESC, f.tree_id ASC LIMIT ${TOP}`)).rows;
      const h = (await q('SELECT n, count(*)::int AS k FROM tree_friends WHERE n > 0 GROUP BY n ORDER BY n DESC')).rows;
      // above.get(n): how many trees have more than n friends (so the rank of a tree with n friends is that + 1)
      const m = new Map(); let sum = 0;
      for (const r of h) { m.set(Number(r.n), sum); sum += Number(r.k); }
      counts = h.map((r) => Number(r.n)); // high to low
      above = m; total = sum;
      top = rows.map((r) => ({ owner: Number(r.owner_id), name: String(r.owner_name || '').trim().slice(0, 28), n: Number(r.n), rank: rankOf(Number(r.n)) }));
      at = now(); ready = !filling;
    } finally { busy = false; }
  }

  /** The rank of a tree with n friends: one more than the trees that have more (ties share a place). */
  function rankOf(n) {
    if (!n) { return null; }
    if (above.has(n)) { return above.get(n) + 1; }
    let more = 0; // a count nobody else had at the last read: everything above it
    for (const c of counts) { if (c > n) { more = (above.get(c) || 0) + 1; } else { break; } }
    return more + 1;
  }

  /** The board for one visitor: the top 100, and where their own tree stands. */
  async function board(userId) {
    const mine = (await q(`SELECT t.id, coalesce(f.n, 0) AS n FROM trees t LEFT JOIN tree_friends f ON f.tree_id = t.id
                           WHERE t.owner_id=$1 AND t.deleted_at IS NULL ORDER BY t.id DESC LIMIT 1`, [userId])).rows[0];
    const n = mine ? Number(mine.n) : 0;
    const last = top.length >= TOP ? top[TOP - 1].n : 0;
    let me = { n: 0, rank: null, tree: false };
    if (mine) {
      let next = null; for (const c of counts) { if (c > n) { next = c; } else { break; } } // the smallest count above mine
      me = { n, rank: rankOf(n), toTop: top.length >= TOP && n <= last ? last - n + 1 : 0, toNext: next ? next - n : 0, tree: true };
    }
    return {
      ready, at: at ? new Date(at).toISOString() : null, total,
      top: top.map((r) => ({ rank: r.rank, name: r.name, n: r.n, you: r.owner === Number(userId) || undefined })),
      me
    };
  }

  function start() {
    // the board refreshes every 3 minutes from the start; it only says "ready" once every tree has been counted
    const t = setInterval(() => { refresh().catch((e) => log.warn('[top]', e.message)); }, EVERY);
    if (t.unref) { t.unref(); }
    const go = () => backfill().then(() => refresh(), (e) => { log.warn('[top]', e.message); setTimeout(go, 5 * 60000); }).catch((e) => log.warn('[top]', e.message));
    go();
  }

  return { start, set, drop, refresh, board, rankOf, isReady: () => ready };
}

module.exports = { create };
