// Keeps the activity log (events) from filling the database disk.
//
// On 6 December the log held 9.5 million rows (3 GB with its indexes) and grew about 650 MB a day; the whole
// database grew ~1.5 GB a day on a 15 GB disk, the largest Livops offers. Everything the app needs from the log is
// recent: the admin Live feed, a user's last 300 actions, and the broadcast checks. Daily totals live in stat_days
// and stat_hours, which are never pruned.
//
// Rows older than EVENTS_KEEP_DAYS are deleted in small batches by id (the primary key), oldest first, so no single
// statement holds the table or the disk for long. Deleted space is reused by new rows (autovacuum), so the table
// stops growing instead of shrinking on disk. Off unless EVENTS_KEEP_DAYS is set.
function create({ q, busy, keepDays, batch, everyMs, log }) {
  const DAYS = Number(keepDays || 0);
  const BATCH = Number(batch || 20000);
  const EVERY = Number(everyMs || 20000);
  const say = log || ((...a) => console.log(...a));
  let cut = 0, cutAt = 0, low = 0, deleted = 0, running = false, timer = null;

  // the first id that is still young enough to keep; everything below it may go
  async function findCut() {
    const r = await q(`SELECT id FROM events WHERE at >= now() - make_interval(days => $1) ORDER BY at ASC LIMIT 1`, [DAYS]);
    if (r.rows[0]) { return Number(r.rows[0].id); }
    const m = await q('SELECT max(id) AS m FROM events');
    return m.rows[0] && m.rows[0].m ? Number(m.rows[0].m) + 1 : 0;
  }
  async function step() {
    if (running || !DAYS) { return 0; }
    if (busy && busy()) { return 0; } // players first: skip this round while the database is under pressure
    running = true;
    try {
      if (!cut || Date.now() - cutAt > 10 * 60000) { cut = await findCut(); cutAt = Date.now(); }
      if (!low) { const m = await q('SELECT min(id) AS m FROM events'); low = m.rows[0] && m.rows[0].m ? Number(m.rows[0].m) : 0; }
      if (!low || low >= cut) { low = 0; return 0; }
      const hi = Math.min(cut, low + BATCH);
      const r = await q('DELETE FROM events WHERE id >= $1 AND id < $2', [low, hi]);
      low = hi;
      deleted += r.rowCount || 0;
      return r.rowCount || 0;
    } catch (e) {
      say('[prune]', e.message);
      low = 0; // look again next round
      return 0;
    } finally { running = false; }
  }
  function start() {
    if (!DAYS || timer) { return; }
    say(`[prune] keeping ${DAYS} days of events, ${BATCH} rows every ${Math.round(EVERY / 1000)} s`);
    timer = setInterval(() => { step(); }, EVERY);
    if (timer.unref) { timer.unref(); }
  }
  function stats() { const d = deleted; deleted = 0; return d; }
  return { start, step, stats, _state: () => ({ cut, low }) };
}
module.exports = { create };
