// O'zbekiston archasi: the regions race. Every finished game lights one light for the player's region; a person picks
// their region once, with one tap (and gets their earlier games counted on the spot). The board is kept in memory
// and written every few seconds, so showing it never touches the database.
'use strict';

// id → [uz, ru, en]. The order is fixed: ids are stored.
const REGIONS = [
  null,
  ["Toshkent sh.", 'г. Ташкент', 'Tashkent city'],
  ["Toshkent vil.", 'Ташкентская обл.', 'Tashkent region'],
  ['Andijon', 'Андижан', 'Andijan'],
  ["Farg'ona", 'Фергана', 'Fergana'],
  ['Namangan', 'Наманган', 'Namangan'],
  ['Samarqand', 'Самарканд', 'Samarkand'],
  ['Buxoro', 'Бухара', 'Bukhara'],
  ['Navoiy', 'Навои', 'Navoi'],
  ['Qashqadaryo', 'Кашкадарья', 'Kashkadarya'],
  ['Surxondaryo', 'Сурхандарья', 'Surkhandarya'],
  ['Jizzax', 'Джизак', 'Jizzakh'],
  ['Sirdaryo', 'Сырдарья', 'Syrdarya'],
  ['Xorazm', 'Хорезм', 'Khorezm'],
  ["Qoraqalpog'iston", 'Каракалпакстан', 'Karakalpakstan'],
  ['Chet el 🌍', 'Зарубежье 🌍', 'Abroad 🌍']
];
const N = REGIONS.length - 1;
const BACKFILL_MAX = 30; // earlier games counted when someone picks their region

function create(opts) {
  const q = opts.q, stat = opts.stat || (() => {});
  const now = opts.now || (() => Date.now());
  // the day in Tashkent, as YYYY-MM-DD
  const day = () => new Date(now() + 5 * 3600000).toISOString().slice(0, 10);

  const total = new Array(N + 1).fill(0);   // all time
  const today = new Array(N + 1).fill(0);   // since midnight in Tashkent
  let todayKey = day();
  const add = new Array(N + 1).fill(0);     // not written yet
  const who = new Map();                    // user id → region id (0: asked, has none); a cache, capped
  let snap = null, snapAt = 0;

  async function load() {
    const t = (await q('SELECT region, n FROM region_lights')).rows;
    for (const r of t) { if (r.region >= 1 && r.region <= N) { total[r.region] = Number(r.n); } }
    todayKey = day();
    const d = (await q('SELECT region, n FROM region_days WHERE day=$1', [todayKey])).rows;
    for (const r of d) { if (r.region >= 1 && r.region <= N) { today[r.region] = Number(r.n); } }
  }

  function bump(region, n) {
    if (!(region >= 1 && region <= N) || !(n > 0)) { return; }
    const k = day();
    if (k !== todayKey) { todayKey = k; today.fill(0); }
    total[region] += n; today[region] += n; add[region] += n;
    snap = null;
  }

  /** Writes what was added since the last time (every few seconds). */
  async function flush() {
    const ids = [], ns = [];
    for (let i = 1; i <= N; i++) { if (add[i]) { ids.push(i); ns.push(add[i]); add[i] = 0; } }
    if (!ids.length) { return; }
    try {
      await q(`INSERT INTO region_lights (region, n) SELECT * FROM unnest($1::smallint[], $2::bigint[])
        ON CONFLICT (region) DO UPDATE SET n = region_lights.n + EXCLUDED.n`, [ids, ns]);
      await q(`INSERT INTO region_days (day, region, n) SELECT $3::date, * FROM unnest($1::smallint[], $2::bigint[])
        ON CONFLICT (day, region) DO UPDATE SET n = region_days.n + EXCLUDED.n`, [ids, ns, todayKey]);
    } catch (e) {
      ids.forEach((id, i) => { add[id] += ns[i]; }); // try again next time
      throw e;
    }
  }

  function remember(uid, region) {
    if (who.size > 400000) { who.clear(); }
    who.set(uid, region);
  }
  async function regionOf(uid) {
    if (who.has(uid)) { return who.get(uid); }
    const r = (await q('SELECT region FROM user_regions WHERE user_id=$1', [uid])).rows[0];
    const v = r ? r.region : 0;
    remember(uid, v);
    return v;
  }

  /** A game finished: one light for the player's region. Returns { id, n: 1 } or { ask: true }. */
  async function played(uid) {
    const r = await regionOf(uid);
    if (!r) { return { ask: true }; }
    bump(r, 1); stat('rg_light');
    return { id: r, n: 1 };
  }

  /** The person picks (or changes) their region. The first pick also counts their earlier games. */
  async function pick(uid, region) {
    region = Number(region);
    if (!(region >= 1 && region <= N)) { return { ok: false }; }
    const prev = (await q(`INSERT INTO user_regions (user_id, region) VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET region = EXCLUDED.region, at = now()
        RETURNING (xmax = 0) AS first`, [uid, region])).rows[0];
    remember(uid, region);
    let gained = 0;
    if (prev && prev.first) {
      gained = Math.min(BACKFILL_MAX, Number((await q('SELECT count(*)::int AS n FROM plays WHERE user_id=$1 AND finished_at IS NOT NULL', [uid])).rows[0].n) || 0);
      if (gained) { bump(region, gained); }
      stat('rg_pick');
    }
    return { ok: true, id: region, gained };
  }

  /** The board: every region with its lights (all time and today), best first. Rebuilt at most every 3 s. */
  function board() {
    if (snap && now() - snapAt < 3000) { return snap; }
    const k = day();
    if (k !== todayKey) { todayKey = k; today.fill(0); }
    const list = [];
    for (let i = 1; i <= N; i++) { list.push({ id: i, n: total[i], today: today[i] }); }
    list.sort((a, b) => b.n - a.n || a.id - b.id);
    list.forEach((x, i) => { x.rank = i + 1; });
    snap = { total: total.reduce((a, b) => a + b, 0), today: today.reduce((a, b) => a + b, 0), list };
    snapAt = now();
    return snap;
  }

  /** The board as one person sees it: their region and its place. */
  async function view(uid) {
    const b = board(), mine = uid ? await regionOf(uid) : 0;
    const row = mine ? b.list.find((x) => x.id === mine) : null;
    return Object.assign({ mine: mine || null, rank: row ? row.rank : null }, b);
  }

  return { load, flush, played, pick, board, view, regionOf, remember, _state: () => ({ total, today, add, who }) };
}

module.exports = { create, REGIONS, N };
