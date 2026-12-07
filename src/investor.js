// The investor page (/investor#<key>): Archa's story and numbers on one read-only page.
//
// Nothing here changes anything. The page asks /api/investor with the key from the link; without the right key it
// gets 404. The key lives in settings ('investor_key'): an admin gets the link with /investor in the bot's private chat
// and makes a new one (the old link stops working) with /investor new. Viewers added with /investor add <id> can get
// the link too, and nothing else.
//
// It must never slow the game down, so it only reads what is cheap:
//  · players, trees and games from the landing page's own count (already in memory)
//  · today's counters (stat_days), never the big tables
//  · small tables: pay_orders, card_premium, broadcasts, the partner report
// The live part is cached for 60 s, money for 5 minutes, broadcasts for 10 minutes (those read broadcast_sends, so
// through the side connection). Everyone who opens the page shares one copy.
//
// Deal prices are never sent to the page: friends got cheaper deals, and new partners pay the public prices below.
//
// Numbers the database doesn't know live in settings ('investor_manual', JSON) and can be changed without a deploy:
//   rate, income (Telegram's ad revenue share, deals agreed outside the gate), pipelineUsd (deals agreed, money on the
//   way), adsSince (the day the ad services started), showcase (channels shown with their growth), prices
'use strict';
const crypto = require('crypto');

const DEFAULT_MANUAL = {
  rate: 12025, // so'm per US dollar
  starUsd: 0.013, // what a developer gets for one Telegram Star
  income: [
    { label: 'Telegram ad revenue share', usd: 90, group: 'telegram' },
    { label: 'Partner deals agreed outside the gate', uzs: 200000, group: 'ads' }
  ],
  pipelineUsd: 1000,
  adsSince: '2026-12-04',
  // the three channels shown: a fixed growth (from → to), or the paid partner whose title matches, with its real joins
  // (+ add: subscribers already agreed and being sent now)
  showcase: [
    { name: 'EduGrants', logo: '/investor/edugrants.jpg', from: 40000, to: 280000 },
    { name: 'IELTS', match: '\\bielts\\b', logo: '/investor/ielts.jpg', add: 10000 },
    { name: 'SAT', match: '\\bsat\\b', logo: '/investor/sat.jpg', add: 10000 }
  ],
  team: [{ name: 'Gulasal Saidjonova', role: 'Co-founder', photo: '/investor/gulasal.jpg', about: '', projects: [] }],
  // the public prices (the @archa_ads post)
  prices: { joinPer1000: 300000, joinMin: 5000, msgSegment: 5000000, msgAll: 10000000 }
};
const AUDIENCE = {
  all: 'Everyone', owners: 'Tree owners', no_tree: 'Players without their own tree', quiet: 'Players away for a day',
  stuck: 'Owners with few friends yet', circle: 'Owners with 3+ friends (group game invite)'
};

function create(opts) {
  const q = opts.q, side = opts.sideQuery || opts.q;
  const pub = opts.pub || (() => null), pace = opts.pace || (() => [0, 0]);
  const partners = opts.partners || null;
  const now = opts.now || (() => Date.now());

  // ---- the link's key and the people who may get it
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
    return Object.assign({}, DEFAULT_MANUAL, m, { prices: Object.assign({}, DEFAULT_MANUAL.prices, m.prices || {}) });
  }

  // ---- the live part
  async function live() {
    const t = (await q(`SELECT type, n::bigint AS n FROM stat_days WHERE day = (now() AT TIME ZONE 'Asia/Tashkent')::date
      AND type IN ('new_user', 'tree_create', 'play_finish', 'insta')`)).rows;
    const today = {}; for (const r of t) { today[r.type] = Number(r.n); }
    const p = pub() || {};
    const users = Number(p.users) || 0, insta = Number(p.insta) || 0;
    // new players per second [everyone, from Instagram & web]: the page counts up at this pace between refreshes
    const pc = pace() || [0, 0], ps = Number(pc[0]) || 0, pi = Math.min(ps, Number(pc[1]) || 0);
    return {
      players: { total: users, telegram: Math.max(0, users - insta), instagram: insta, trees: Number(p.trees) || 0, games: Number(p.games) || 0,
        perMinute: Math.round(ps * 60), rate: { total: ps, telegram: ps - pi, instagram: pi } },
      today
    };
  }

  // ---- money, prices and the channels that grew with Archa
  async function money() {
    const m = await manual();
    const rate = Number(m.rate) || DEFAULT_MANUAL.rate, starUsd = Number(m.starUsd) || DEFAULT_MANUAL.starUsd;
    const toUzs = (x) => Math.round(x.uzs != null ? Number(x.uzs) : Number(x.usd || 0) * rate);
    const pay = (await q(`SELECT count(*)::int AS orders, count(DISTINCT user_id)::int AS buyers, coalesce(sum(amount), 0)::bigint AS uzs
      FROM pay_orders WHERE status='ok'`)).rows[0];
    const stars = (await q('SELECT coalesce(sum(stars), 0)::int AS stars FROM card_premium')).rows[0];
    let deals = [];
    if (partners && partners.money) { deals = await partners.money().catch(() => []); }
    const manualIn = (m.income || []).map((x) => ({ label: x.label, uzs: toUzs(x), group: x.group || 'ads' }));
    const sumG = (g) => manualIn.filter((x) => x.group === g).reduce((s, x) => s + x.uzs, 0);
    const groups = [
      { key: 'ads', label: 'Ad services', note: 'partner channels and messages from the bot', uzs: Math.round(deals.reduce((s, d) => s + d.uzs, 0)) + sumG('ads') },
      { key: 'shop', label: 'In-app purchases', note: `${pay.orders.toLocaleString('en-US')} orders from ${pay.buyers.toLocaleString('en-US')} players`, uzs: Number(pay.uzs) },
      { key: 'telegram', label: 'Telegram', note: 'ad revenue share and Stars', uzs: Math.round(stars.stars * starUsd * rate) + sumG('telegram') }
    ];
    for (const x of manualIn) { if (!['ads', 'telegram'].includes(x.group)) { groups.push({ key: x.group, label: x.label, uzs: x.uzs }); } }
    const revenue = groups.reduce((s, g) => s + g.uzs, 0);
    const since = Date.parse(m.adsSince + 'T00:00:00+05:00');
    // the channels: each showcase entry is either a fixed growth or the biggest paid partner whose title matches
    const byTitle = new Map();
    for (const d of deals) { byTitle.set(d.title, (byTitle.get(d.title) || 0) + d.joined); }
    const channels = (m.showcase || []).slice(0, 3).map((c) => {
      if (c.from) { return { name: c.name, logo: c.logo || null, from: c.from, to: c.to, joined: null }; }
      const re = new RegExp(c.match || '^$', 'i');
      const best = [...byTitle].filter(([t]) => re.test(t)).sort((x, y) => y[1] - x[1])[0];
      return { name: best ? best[0] : c.name, logo: c.logo || null, from: null, to: null, joined: (best ? best[1] : 0) + (Number(c.add) || 0) };
    });
    const ads = groups.find((g) => g.key === 'ads').uzs, pipeline = Math.round(Number(m.pipelineUsd || 0) * rate);
    return {
      rate, revenue, groups, pipeline, adsDeals: ads + pipeline,
      adsDays: Number.isFinite(since) ? Math.max(1, Math.floor((now() - since) / 864e5)) : null,
      prices: m.prices, channels,
      team: (m.team || []).map((t) => ({ name: t.name, role: t.role || '', photo: t.photo || null, about: t.about || '', projects: (t.projects || []).slice(0, 4) }))
    };
  }

  // ---- what the bot sent
  async function sent() {
    const list = (await side(`SELECT b.id, b.audience, b.status, b.created_at,
        (SELECT count(*) FROM broadcast_sends s WHERE s.broadcast_id=b.id AND s.ok)::int AS delivered
      FROM broadcasts b WHERE b.total > 1 ORDER BY b.id DESC LIMIT 6`)).rows;
    return list.map((b) => ({ audience: AUDIENCE[b.audience] || String(b.audience).replace(/_/g, ' '), status: b.status, delivered: b.delivered, at: b.created_at }));
  }

  const cache = { live: { at: 0, v: null, p: null }, money: { at: 0, v: null, p: null }, sent: { at: 0, v: null, p: null } };
  const TTL = { live: 60000, money: 300000, sent: 600000 };
  const FN = { live, money, sent };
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
    const [l, m, s] = await Promise.all([get('live'), get('money'), get('sent')]);
    return { asOf: now(), live: l, money: m, sent: s };
  }

  return { check, loadKey, newKey, loadViewers, setViewer, isViewer, data, _cache: cache };
}

module.exports = { create, DEFAULT_MANUAL };
