// The investor page (/investor#<key>): Archa's numbers on one read-only page, for showing the project to investors.
//
// Nothing here changes anything. The page asks /api/investor with the key from the link; without the right key it
// gets 404. The key lives in settings ('investor_key'): an admin gets the link with /investor in the bot's private chat
// and makes a new one (the old link stops working) with /investor new.
//
// It must never slow the game down, so it only reads what is cheap:
//  · players, trees and games from the landing page's own count (already in memory)
//  · the day and hour counters (stat_days, stat_hours), never the big tables
//  · small tables: pay_orders, card_premium, broadcasts, the partner report, gmsg_sends
// The live part is cached for 60 s, the money and history part for 5 minutes, the broadcast counts for 10 minutes
// (those read broadcast_sends, so they go through the side connection). Everyone who opens the page shares one copy.
//
// Money that the database doesn't know (Telegram's ad revenue share, deals agreed outside the gate) and the running
// costs come from settings ('investor_manual', JSON) so they can be changed without a deploy:
//   {"rate": 12025, "income": [{"label": "...", "usd": 90}, {"label": "...", "uzs": 200000}], "costs": [{"label": "...", "usd": 70}]}
'use strict';
const crypto = require('crypto');

const DEFAULT_MANUAL = {
  rate: 12025, // so'm per US dollar
  starUsd: 0.013, // what a developer gets for one Telegram Star
  income: [
    { label: 'Telegram ad revenue share', usd: 90 },
    { label: 'Partner deals agreed outside the gate', uzs: 200000 }
  ],
  costs: [
    { label: 'Server (Hetzner CPX42), per month', usd: 70 }
  ]
};
// how broadcasts are named on the page
const AUDIENCE = {
  all: 'Everyone', owners: 'Tree owners', no_tree: 'Players without their own tree', quiet: 'Players away for a day',
  stuck: 'Owners with few friends yet', circle: 'Owners with 3+ friends (group game invite)'
};
const ITEM = { pro: 'Pro', tree: 'Tree styles', card: 'Greeting cards' };
// the counters shown for today and yesterday, and the ones drawn day by day
const DAY_TYPES = ['new_user', 'tree_create', 'play_finish', 'share', 'insta', 'story', 'copy_link', 'ny_letter', 'card_send', 'qb_finish', 'join_ok'];
const SERIES = ['new_user', 'tree_create', 'play_finish', 'insta', 'share'];
const LAUNCH = '2026-11-29';
const LAUNCHED = '2026-11-30'; // the night the game went live

function create(opts) {
  const q = opts.q, side = opts.sideQuery || opts.q;
  const pub = opts.pub || (() => null), pace = opts.pace || (() => 0);
  const partners = opts.partners || null;
  const now = opts.now || (() => Date.now());

  let key = null, keyLoaded = false;
  async function loadKey() {
    if (keyLoaded) { return key; }
    const r = (await q("SELECT value FROM settings WHERE key='investor_key'")).rows[0];
    key = r ? r.value : null; keyLoaded = true;
    return key;
  }
  async function newKey() {
    key = crypto.randomBytes(18).toString('base64url'); keyLoaded = true;
    await q("INSERT INTO settings (key, value) VALUES ('investor_key', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [key]);
    return key;
  }
  // people who may get the link from the bot without being admins (an investor-facing partner): settings 'investor_ids'
  let viewers = null;
  async function loadViewers() {
    if (viewers) { return viewers; }
    const r = (await q("SELECT value FROM settings WHERE key='investor_ids'")).rows[0];
    let v = []; if (r) { try { v = JSON.parse(r.value) || []; } catch (e) { v = []; } }
    viewers = new Set(v.map(String));
    return viewers;
  }
  async function setViewer(id, on) {
    const v = await loadViewers();
    if (on) { v.add(String(id)); } else { v.delete(String(id)); }
    await q("INSERT INTO settings (key, value) VALUES ('investor_ids', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify([...v])]);
    return v;
  }
  const isViewer = async (id) => (await loadViewers()).has(String(id));

  async function check(given) {
    const k = await loadKey();
    const a = Buffer.from(String(given || '')), b = Buffer.from(String(k || ''));
    return !!k && a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async function manual() {
    const r = (await q("SELECT value FROM settings WHERE key='investor_manual'")).rows[0];
    let m = {};
    if (r) { try { m = JSON.parse(r.value) || {}; } catch (e) { m = {}; } }
    return Object.assign({}, DEFAULT_MANUAL, m);
  }

  // ---- the live part: counters, cheap
  async function live() {
    const today = (await q("SELECT to_char((now() AT TIME ZONE 'Asia/Tashkent'), 'YYYY-MM-DD') AS d, extract(hour FROM (now() AT TIME ZONE 'Asia/Tashkent'))::int AS h")).rows[0];
    const days = (await q(`SELECT to_char(day, 'YYYY-MM-DD') AS day, type, n::bigint AS n FROM stat_days
      WHERE day >= $1::date AND type = ANY($2::text[]) ORDER BY day`, [LAUNCH, DAY_TYPES])).rows;
    const hours = (await q(`SELECT to_char(day, 'YYYY-MM-DD') AS day, hour, type, n::bigint AS n FROM stat_hours
      WHERE day >= $1::date - 1 AND type IN ('new_user', 'play_finish', 'tree_create', 'insta')`, [today.d])).rows;
    const byDay = {};
    for (const r of days) { (byDay[r.day] = byDay[r.day] || {})[r.type] = Number(r.n); }
    const dayList = Object.keys(byDay).sort();
    const yesterday = dayList.filter((d) => d < today.d).pop();
    // the day counters for players started on 1 Dec (launch night, 30 Nov, was before them): the chart starts at the first counted day
    const firstDay = dayList.find((d) => (byDay[d].new_user || 0) > 0) || dayList[0];
    const series = dayList.filter((d) => d >= firstDay).map((d) => Object.assign({ day: d }, ...SERIES.map((t) => ({ [t]: byDay[d][t] || 0 }))));
    // hour by hour, today and yesterday; "yesterday by now" is the fair comparison for a day that isn't over
    const hourly = { today: new Array(24).fill(0), yesterday: new Array(24).fill(0) };
    const sameTime = { today: {}, yesterday: {} };
    for (const r of hours) {
      const which = r.day === today.d ? 'today' : r.day === yesterday ? 'yesterday' : null;
      if (!which) { continue; }
      if (r.type === 'new_user') { hourly[which][r.hour] = Number(r.n); }
      if (r.hour <= today.h) { sameTime[which][r.type] = (sameTime[which][r.type] || 0) + Number(r.n); }
    }
    const p = pub() || {};
    const users = Number(p.users) || 0, insta = Number(p.insta) || 0;
    // new players per second [everyone, from Instagram & web]: the page counts up at this pace between refreshes
    const pc = pace() || [0, 0], ps = Number(pc[0]) || 0, pi = Math.min(ps, Number(pc[1]) || 0);
    return {
      players: { total: users, telegram: Math.max(0, users - insta), instagram: insta, trees: Number(p.trees) || 0, games: Number(p.games) || 0, perMinute: Math.round(ps * 60), rate: { total: ps, telegram: ps - pi, instagram: pi } },
      today: Object.assign({ day: today.d, hour: today.h }, byDay[today.d] || {}),
      yesterday: Object.assign({ day: yesterday || null }, (yesterday && byDay[yesterday]) || {}),
      launched: LAUNCHED, sameTime, hourly, series,
      totals: DAY_TYPES.reduce((o, t) => { o[t] = dayList.reduce((s, d) => s + (byDay[d][t] || 0), 0); return o; }, {})
    };
  }

  // ---- money and reach: small tables, every 5 minutes
  async function money() {
    const m = await manual();
    const rate = Number(m.rate) || DEFAULT_MANUAL.rate;
    const pay = (await q(`SELECT split_part(item, ':', 1) AS kind, count(*)::int AS orders, coalesce(sum(amount), 0)::bigint AS uzs
      FROM pay_orders WHERE status='ok' GROUP BY 1 ORDER BY 3 DESC`)).rows;
    const payTotals = (await q(`SELECT count(*) FILTER (WHERE status='ok')::int AS orders, count(DISTINCT user_id) FILTER (WHERE status='ok')::int AS buyers,
        coalesce(sum(amount) FILTER (WHERE status='ok'), 0)::bigint AS uzs,
        count(*) FILTER (WHERE status='wait')::int AS wait_n, coalesce(sum(amount) FILTER (WHERE status='wait'), 0)::bigint AS wait_uzs,
        count(DISTINCT user_id)::int AS tried
      FROM pay_orders`)).rows[0];
    const payDays = (await q(`SELECT to_char((coalesce(decided_at, created_at) AT TIME ZONE 'Asia/Tashkent')::date, 'YYYY-MM-DD') AS day,
        count(*)::int AS orders, coalesce(sum(amount), 0)::bigint AS uzs FROM pay_orders WHERE status='ok' GROUP BY 1 ORDER BY 1`)).rows;
    const stars = (await q('SELECT count(*)::int AS buyers, coalesce(sum(stars), 0)::int AS stars FROM card_premium')).rows[0];
    let deals = [];
    if (partners && partners.money) { deals = await partners.money().catch(() => []); }
    const partnerUzs = deals.reduce((s, d) => s + d.uzs, 0);
    const starUsd = Number(m.starUsd) || DEFAULT_MANUAL.starUsd;
    const toUzs = (x) => (x.uzs != null ? Number(x.uzs) : Number(x.usd || 0) * rate);
    const income = [
      { label: 'Card payments (Pro, tree styles, cards)', uzs: Number(payTotals.uzs), from: 'db' },
      { label: 'Partner channels (paid subscribers)', uzs: Math.round(partnerUzs), from: 'db' },
      { label: 'Telegram Stars', uzs: Math.round(stars.stars * starUsd * rate), from: 'db' },
      ...(m.income || []).map((x) => ({ label: x.label, uzs: Math.round(toUzs(x)), from: 'manual' }))
    ];
    const costs = (m.costs || []).map((x) => ({ label: x.label, uzs: Math.round(toUzs(x)) }));
    const revenue = income.reduce((s, x) => s + x.uzs, 0), cost = costs.reduce((s, x) => s + x.uzs, 0);
    const reach = (await q(`SELECT (SELECT count(*) FROM channels)::int AS channels, (SELECT count(*) FROM qb_groups)::int AS groups,
        (SELECT count(*) FROM ny_letters)::int AS letters`)).rows[0];
    return {
      rate, income, costs, revenue, cost, profit: revenue - cost,
      buyers: { orders: payTotals.orders, buyers: payTotals.buyers, tried: payTotals.tried, waitN: payTotals.wait_n, waitUzs: Number(payTotals.wait_uzs),
        avg: payTotals.orders ? Math.round(Number(payTotals.uzs) / payTotals.orders) : 0, stars: stars.stars, starBuyers: stars.buyers },
      byItem: pay.map((r) => ({ kind: ITEM[r.kind] || r.kind, orders: r.orders, uzs: Number(r.uzs) })),
      payDays: payDays.map((r) => ({ day: r.day, orders: r.orders, uzs: Number(r.uzs) })),
      deals: deals.map((d) => ({ title: d.title, deal: d.deal, joined: d.joined, limit: d.limit, price: d.price, uzs: Math.round(d.uzs), state: d.state })),
      reach
    };
  }

  // ---- what was sent: broadcasts (reads broadcast_sends, so the side connection) and the group/channel posts
  async function sent() {
    const list = (await side(`SELECT b.id, b.audience, b.texts, b.status, b.total, b.created_at, b.finished_at,
        (SELECT count(*) FROM broadcast_sends s WHERE s.broadcast_id=b.id AND s.ok)::int AS delivered,
        (SELECT count(*) FROM broadcast_sends s WHERE s.broadcast_id=b.id AND NOT s.ok)::int AS failed
      FROM broadcasts b WHERE b.total > 1 ORDER BY b.id DESC LIMIT 30`)).rows;
    const posts = (await q(`SELECT run, count(*) FILTER (WHERE ok)::int AS delivered, count(*)::int AS tried, min(at) AS started, max(at) AS last
      FROM gmsg_sends GROUP BY run ORDER BY run DESC LIMIT 10`)).rows;
    const first = (t) => { const v = (t && (t.en || t.uz || t.ru)) || ''; const line = String(v).replace(/<[^>]+>/g, '').split('\n').find((x) => x.trim()) || ''; return line.trim().slice(0, 110); };
    return {
      broadcasts: list.map((b) => ({ id: b.id, audience: AUDIENCE[b.audience] || String(b.audience).replace(/_/g, ' '), text: first(b.texts), status: b.status,
        total: b.total, delivered: b.delivered, failed: b.failed, at: b.created_at, done: b.finished_at })),
      posts: posts.map((r) => ({ run: r.run, delivered: r.delivered, tried: r.tried, at: r.started, last: r.last }))
    };
  }

  // ---- players per day, counted from the players table itself (by the users_day index), so the days add up to the
  // total. The day counters (stat_days) only started on 1 Dec, after launch night. Side connection, every 10 minutes.
  async function joined() {
    const rows = (await side(`SELECT to_char(d, 'YYYY-MM-DD') AS day, n FROM (SELECT ((created_at AT TIME ZONE 'Asia/Tashkent')::date) AS d, count(*)::int AS n
      FROM users GROUP BY 1) x WHERE d >= $1::date ORDER BY 1`, ['2026-11-28'])).rows;
    return rows.map((r) => ({ day: r.day, n: Number(r.n) }));
  }

  const cache = { live: { at: 0, v: null, p: null }, money: { at: 0, v: null, p: null }, sent: { at: 0, v: null, p: null }, joined: { at: 0, v: null, p: null } };
  const TTL = { live: 60000, money: 300000, sent: 600000, joined: 600000 };
  const FN = { live, money, sent, joined };
  function get(part) {
    const c = cache[part];
    if (c.v && now() - c.at < TTL[part]) { return Promise.resolve(c.v); }
    if (!c.p) {
      c.p = FN[part]().then((v) => { c.v = v; c.at = now(); return v; }, (e) => { console.warn('[investor]', part, e.message); c.at = now() - TTL[part] + 30000; return c.v; })
        .finally(() => { c.p = null; });
    }
    // an old copy now and a fresh one for the next visitor, rather than making this one wait
    return c.v ? Promise.resolve(c.v) : c.p;
  }
  async function data() {
    const [l, m, s, j] = await Promise.all([get('live'), get('money'), get('sent'), get('joined').catch(() => null)]);
    return { asOf: now(), live: j && j.length ? withJoined(l, j) : l, money: m, sent: s };
  }

  return { check, loadKey, newKey, data, loadViewers, setViewer, isViewer, _cache: cache };
}

// the day chart with real players per day: every day before today from the players table (launch night included, with
// no other counters for it: null, shown as a dash), today from the live counter
function withJoined(l, j) {
  const by = new Map(l.series.map((r) => [r.day, r]));
  const days = [...new Set(j.map((r) => r.day).concat(l.series.map((r) => r.day)))].sort();
  const series = days.map((d) => {
    const r = by.get(d) || Object.assign({ day: d }, ...SERIES.filter((t) => t !== 'new_user').map((t) => ({ [t]: null })));
    const real = j.find((x) => x.day === d);
    return Object.assign({}, r, { new_user: d < l.today.day && real ? real.n : Math.max(r.new_user || 0, real ? real.n : 0) });
  }).filter((r) => r.new_user > 0 || r.day >= l.today.day);
  return Object.assign({}, l, { series, seriesFrom: 'players' });
}

module.exports = { create, DEFAULT_MANUAL, withJoined };
