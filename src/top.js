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

  /** Once: every tree's count, 20 000 tree ids at a time with a breath between. */
  async function backfill() {
    if ((await q("SELECT value FROM settings WHERE key='top_backfill'")).rows[0]) { return; }
    const max = Number((await q('SELECT coalesce(max(id), 0) AS m FROM trees')).rows[0].m);
    const t0 = now();
    for (let a = 0; a <= max; a += 20000) {
      await q(`INSERT INTO tree_friends (tree_id, n)
               SELECT p.tree_id, count(*)::int FROM plays p JOIN trees t ON t.id = p.tree_id AND t.deleted_at IS NULL
               WHERE p.finished_at IS NOT NULL AND p.tree_id >= $1 AND p.tree_id < $2 GROUP BY p.tree_id
               ON CONFLICT (tree_id) DO UPDATE SET n = EXCLUDED.n WHERE tree_friends.n IS DISTINCT FROM EXCLUDED.n`, [a, a + 20000]);
      await sleep(250);
    }
    await q("INSERT INTO settings (key, value) VALUES ('top_backfill', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [new Date().toISOString()]);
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
      at = now(); ready = true;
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
    backfill().then(() => refresh()).catch((e) => log.warn('[top]', e.message)).then(() => {
      if (!ready) { refresh().catch(() => {}); }
      const t = setInterval(() => { refresh().catch((e) => log.warn('[top]', e.message)); }, EVERY);
      if (t.unref) { t.unref(); }
    });
  }

  return { start, set, drop, refresh, board, rankOf, isReady: () => ready };
}

module.exports = { create };
