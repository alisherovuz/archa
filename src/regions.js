// Viloyatlar bellashuvi: every tree made and every game finished lights one light ("chiroq") for the region of the
// person who did it. People pick their region once; at that moment everything they already did is counted for it.
//
// Nothing here touches the hot paths' queries. A finished game only puts the player's id in a list in memory; every
// 10 s one statement looks up the regions of everyone in the list and adds them to region_lights (15 rows), and one
// more reads the 15 totals back. So the race costs two small queries per 10 s however many games are played, and if
// the users.region column is missing (a deploy whose migration could not get its lock) nothing else breaks.
'use strict';
const REGIONS = require('../public/regions.js');

const TICK_MS = 10000;
const BACKFILL_MAX = 500; // one person's own history can't move a region by more than this
const PENDING_MAX = 200000;

function create({ q, stat = () => {}, every = TICK_MS }) {
  let ready = false;           // users.region and region_lights exist
  let pending = [];            // ids of people who just made a tree or finished a game
  let totals = new Map();      // region → lights, as last read
  let at = 0;                  // when totals were read
  let busy = null;

  const valid = (id) => Number.isInteger(id) && !!REGIONS.byId(id);

  /** Adds the column and the table if a deploy's migration could not (it gives up on a busy table after 3 s). */
  async function ensure() {
    const has = (await q(`SELECT
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'region') AS col,
        EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'region_lights') AS tbl`)).rows[0];
    if (!has.tbl) { await q('CREATE TABLE IF NOT EXISTS region_lights (region SMALLINT PRIMARY KEY, n BIGINT NOT NULL DEFAULT 0)'); }
    // adding a column with no default only changes the catalogue, but it still needs a moment alone with the table
    // one message, one implicit transaction: SET LOCAL ends with it, whether the ALTER worked or not
    if (!has.col) { await q("SET LOCAL lock_timeout = '2s'; ALTER TABLE users ADD COLUMN IF NOT EXISTS region SMALLINT"); }
    ready = true;
  }

  /** A tree was made or a game finished by this person: one light for their region, if they picked one. */
  function credit(userId) {
    if (!userId) { return; }
    pending.push(Number(userId));
    if (pending.length > PENDING_MAX) { pending.splice(0, pending.length - PENDING_MAX); }
  }

  async function flush() {
    if (!pending.length) { return; }
    const ids = pending; pending = [];
    try {
      const r = await q(`WITH c AS (
          SELECT u.region, count(*) AS n FROM unnest($1::bigint[]) AS x(id) JOIN users u ON u.id = x.id
          WHERE u.region IS NOT NULL GROUP BY u.region)
        INSERT INTO region_lights (region, n) SELECT region, n FROM c
        ON CONFLICT (region) DO UPDATE SET n = region_lights.n + EXCLUDED.n
        RETURNING region, n`, [ids]);
      let lit = 0;
      for (const row of r.rows) { const before = totals.get(Number(row.region)) || 0; totals.set(Number(row.region), Number(row.n)); lit += Math.max(0, Number(row.n) - before); }
      if (lit) { stat('region_light', lit); }
    } catch (e) {
      // try again next time, unless the list has grown past its cap meanwhile
      pending = ids.concat(pending).slice(-PENDING_MAX);
      throw e;
    }
  }

  async function read() {
    const r = await q('SELECT region, n FROM region_lights');
    const next = new Map();
    for (const row of r.rows) { next.set(Number(row.region), Number(row.n)); }
    totals = next; at = Date.now();
  }

  /** Writes what is waiting and reads every region's total: once per tick, never two at a time. */
  function tick() {
    if (busy) { return busy; }
    busy = (async () => {
      try {
        if (!ready) { await ensure(); }
        await flush();
        await read();
      } catch (e) { console.warn('[regions]', e.message); }
    })().finally(() => { busy = null; });
    return busy;
  }

  /** The race as everyone sees it: the 14 regions by lights (ties by id), and people abroad on their own. */
  function board() {
    const rows = REGIONS.list.filter((x) => !x.abroad).map((x) => ({ id: x.id, n: totals.get(x.id) || 0 }));
    rows.sort((a, b) => b.n - a.n || a.id - b.id);
    rows.forEach((r, i) => { r.rank = i + 1; });
    const abroad = REGIONS.list.filter((x) => x.abroad).map((x) => totals.get(x.id) || 0).reduce((s, n) => s + n, 0);
    const total = rows.reduce((s, r) => s + r.n, 0) + abroad;
    return { list: rows, abroad, total, at };
  }

  /** Picks (or changes) a person's region. The first pick counts everything they already did; a later change
   *  only moves their future lights, so hopping between regions can't add anything. */
  async function choose(userId, region) {
    region = Number(region);
    if (!valid(region)) { const e = new Error('bad region'); e.status = 400; throw e; }
    if (!ready) { await tick(); }
    if (!ready) { const e = new Error('not ready'); e.status = 503; throw e; }
    const first = (await q('UPDATE users SET region = $2 WHERE id = $1 AND region IS NULL RETURNING id', [userId, region])).rows[0];
    if (!first) {
      const r = (await q('UPDATE users SET region = $2 WHERE id = $1 AND region IS DISTINCT FROM $2 RETURNING id', [userId, region])).rows[0];
      if (r) { stat('region_change'); }
      return { ok: true, first: false, added: 0, board: board() };
    }
    // what they did in the last few seconds is still waiting in the list: the count below includes it, so drop it there
    pending = pending.filter((id) => id !== Number(userId));
    const c = (await q(`SELECT (SELECT count(*) FROM trees WHERE owner_id = $1)::int AS trees,
                               (SELECT count(*) FROM plays WHERE user_id = $1 AND finished_at IS NOT NULL)::int AS games`, [userId])).rows[0];
    const added = Math.min(BACKFILL_MAX, (c.trees || 0) + (c.games || 0));
    if (added) {
      const r = await q(`INSERT INTO region_lights (region, n) VALUES ($1, $2)
                         ON CONFLICT (region) DO UPDATE SET n = region_lights.n + EXCLUDED.n RETURNING n`, [region, added]);
      totals.set(region, Number(r.rows[0].n));
      stat('region_light', added);
    }
    stat('region_pick');
    return { ok: true, first: true, added, board: board() };
  }

  function start() {
    tick();
    const t = setInterval(tick, every);
    if (t.unref) { t.unref(); }
    return t;
  }

  return { start, tick, credit, choose, board, ready: () => ready, valid, _pending: () => pending.length };
}

module.exports = { create, REGIONS };
