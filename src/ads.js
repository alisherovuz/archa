// 📺 Ad networks inside the mini app: AdsGram and Monetag (both made for Telegram mini apps, both pay on their own).
//
// Where ads show (public/ads.js):
// - Rewarded: on the retake lock, "watch a short video → a free retake". The person chooses it.
// - Full screen: at most once a day, when an owner opens their tree again (never the first open of the day, never while
//   making or sharing a tree, never in a friend's quiz: those are what bring new people in).
// Each place asks AdsGram first and Monetag if AdsGram has nothing.
//
// settings 'ads' (JSON), read every minute, changed with /ads in the bot, so nothing needs a deploy:
//   { on, adsgram: { rewarded, inter }, monetag: { zone }, share, perDay }
//   share: % of people who can get the daily full-screen ad (the rewarded one is offered to everyone)
'use strict';
const crypto = require('crypto');

const DEF = { on: false, adsgram: { rewarded: '', inter: '' }, monetag: { zone: '' }, share: 20, perDay: 1 };
const AD_RETRY_PER_DAY = 5; // free retakes for an ad, per person per day (the ad is watched on the phone, so keep it modest)

function create(opts) {
  const q = opts.q, log = opts.log || console;
  let cfg = { ...DEF };
  const retries = new Map(); // userId → { day, n }

  function clean(v) {
    v = v && typeof v === 'object' ? v : {};
    const id = (x) => /^[A-Za-z0-9_-]{1,64}$/.test(String(x || '')) ? String(x) : '';
    return {
      on: !!v.on,
      adsgram: { rewarded: id(v.adsgram && v.adsgram.rewarded), inter: id(v.adsgram && v.adsgram.inter) },
      monetag: { zone: /^\d{3,12}$/.test(String(v.monetag && v.monetag.zone || '')) ? String(v.monetag.zone) : '' },
      share: Math.max(0, Math.min(100, Math.round(Number(v.share ?? DEF.share)))),
      perDay: Math.max(0, Math.min(3, Math.round(Number(v.perDay ?? DEF.perDay))))
    };
  }
  async function refresh() {
    try {
      const r = (await q("SELECT value FROM settings WHERE key='ads'")).rows[0];
      cfg = clean(r ? JSON.parse(r.value) : DEF);
    } catch (e) { log.warn('[ads] settings:', e.message); }
  }
  async function save(next) {
    cfg = clean(next);
    await q("INSERT INTO settings (key, value) VALUES ('ads', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(cfg)]);
  }
  const anyNet = () => !!(cfg.adsgram.rewarded || cfg.adsgram.inter || cfg.monetag.zone);
  function bucket(id) { return crypto.createHash('sha256').update('ads|' + id).digest().readUInt16BE(0) % 100; }

  /** What /api/me hands the app: the networks to load and where ads may show. Null when ads are off. */
  function forUser(id, web) {
    if (!cfg.on || !anyNet() || !id || web) { return undefined; }
    const inter = cfg.perDay > 0 && (cfg.adsgram.inter || cfg.monetag.zone) && bucket(id) < cfg.share;
    return {
      ag: { r: cfg.adsgram.rewarded || null, i: inter ? cfg.adsgram.inter || null : null },
      mt: cfg.monetag.zone || null,
      rewarded: !!(cfg.adsgram.rewarded || cfg.monetag.zone),
      inter: inter ? cfg.perDay : 0
    };
  }

  /** May this person take a free retake for an ad right now? Counts it when yes. */
  function takeRetry(userId) {
    if (!cfg.on || !(cfg.adsgram.rewarded || cfg.monetag.zone)) { return false; }
    const day = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
    const r = retries.get(userId);
    const n = r && r.day === day ? r.n : 0;
    if (n >= AD_RETRY_PER_DAY) { return false; }
    retries.set(userId, { day, n: n + 1 });
    if (retries.size > 200000) { for (const [k, v] of retries) { if (v.day !== day) { retries.delete(k); } } }
    return true;
  }

  // ── /ads in the bot (admins) ────────────────────────────────────────────────
  const HELP = [
    '📺 <b>Ads in the mini app</b>',
    '/ads · status and today\'s numbers',
    '/ads adsgram rewarded 12345 · AdsGram rewarded block ID',
    '/ads adsgram inter int-12345 · AdsGram interstitial block ID',
    '/ads monetag 1234567 · Monetag zone ID (backup for both)',
    '/ads share 20 · % of people who can get the daily full-screen ad',
    '/ads perday 1 · full-screen ads per person per day (0 to 3)',
    '/ads on · /ads off'
  ].join('\n');

  async function report(statsToday) {
    const s = statsToday || {};
    const n = (k) => Number(s[k] || 0).toLocaleString('en-US');
    return [
      `📺 Ads are <b>${cfg.on ? 'ON' : 'OFF'}</b>${cfg.on && !anyNet() ? ' (but no network is set yet)' : ''}`,
      `AdsGram rewarded: ${cfg.adsgram.rewarded || '—'} · interstitial: ${cfg.adsgram.inter || '—'}`,
      `Monetag zone: ${cfg.monetag.zone || '—'}`,
      `Full-screen: ${cfg.perDay}/day for ${cfg.share}% of people`,
      '',
      '<b>Today</b>',
      `Rewarded: ${n('ad_r_show')} shown · ${n('ad_r_done')} watched to the end · ${n('ad_retry')} free retakes`,
      `Full-screen: ${n('ad_i_show')} shown`,
      `Nothing to show: ${n('ad_none')} · errors: ${n('ad_fail')}`,
      '',
      'Money is counted by the networks: partner.adsgram.ai and monetag.com.'
    ].join('\n');
  }

  async function command(msg, say, statsToday) {
    const m = /^\/ads(?:@\w+)?(?:\s+(.*))?$/s.exec(msg.text || '');
    if (!m) { return false; }
    const a = (m[1] || '').trim().split(/\s+/).filter(Boolean);
    const next = JSON.parse(JSON.stringify(cfg));
    const k = (a[0] || '').toLowerCase();
    if (!k) { await say(await report(await statsToday())); return true; }
    if (k === 'help') { await say(HELP); return true; }
    if (k === 'on' || k === 'off') { next.on = k === 'on'; }
    else if (k === 'adsgram' && /^(rewarded|inter)$/i.test(a[1] || '') && a[2]) { next.adsgram[a[1].toLowerCase()] = a[2] === '-' ? '' : a[2]; }
    else if (k === 'monetag' && a[1]) { next.monetag.zone = a[1] === '-' ? '' : a[1]; }
    else if (k === 'share' && /^\d{1,3}$/.test(a[1] || '')) { next.share = Number(a[1]); }
    else if (k === 'perday' && /^\d$/.test(a[1] || '')) { next.perDay = Number(a[1]); }
    else { await say(HELP); return true; }
    // an ID that doesn't look like one is refused instead of silently dropped
    const c = clean(next);
    if ((k === 'adsgram' && a[2] !== '-' && !c.adsgram[a[1].toLowerCase()]) || (k === 'monetag' && a[1] !== '-' && !c.monetag.zone)) {
      await say('That ID doesn\'t look right, so it wasn\'t saved.\n\n' + HELP); return true;
    }
    await save(next);
    await say('Saved. The app picks it up within a minute.\n\n' + await report(await statsToday()));
    return true;
  }

  function start() {
    refresh();
    const t = setInterval(refresh, 60000);
    if (t.unref) { t.unref(); }
  }

  return { start, refresh, forUser, takeRetry, command, get: () => cfg };
}

module.exports = { create, AD_RETRY_PER_DAY };
