// 💵 Monetag ads on the website (archa.site), never inside Telegram: the mini app has its own rules and its own
// networks (src/ads.js, /ads). Everything is set from the bot with /webads, so nothing needs a deploy.
//
// Monetag gives one piece of code per ad zone (In-Page Push, Vignette, OnClick...). The admin pastes that code after
// /webads <format>; the server keeps only the script address (and the zone number when the code carries one) and the
// website adds the script at a calm moment (public/webads.js):
//   result: a friend has just seen their score on someone's tree
//   tree:   an owner comes back to their own tree (never right after making it: that's when they share it)
//   open:   as soon as the website opens (the most money, and the most risk to new trees)
//
// share: the % of website visitors who get ads. The others are the comparison group: the bot shows, for both groups,
// how many went on to make their own tree and how many finished a friend's quiz, so we see what the ads cost us.
//
// settings 'webads' (JSON): { on, share, verify, tags: { <format>: { src, zone, at } } }
'use strict';

const FORMATS = ['inpage', 'vignette', 'interstitial', 'onclick'];
const PLACES = ['result', 'tree', 'open'];
const DEF = { on: false, share: 50, verify: '', tags: {} };

/** The script address in a piece of Monetag code (or a bare https link). Null when there isn't one we trust. */
function parseTag(text) {
  const s = String(text || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
  const okUrl = (u) => /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[A-Za-z0-9._~/-]*)?(\?[A-Za-z0-9=&._-]*)?$/i.test(u) && u.length <= 300;
  // <script src="https://host/tag.min.js" data-zone="123456" ...>
  const src = /src\s*=\s*["'](https:\/\/[^"']+)["']/i.exec(s);
  if (src && okUrl(src[1])) {
    const z = /data-zone\s*=\s*["']?(\d{3,12})/i.exec(s);
    return { src: src[1], zone: z ? z[1] : '' };
  }
  // (function(d,z,s){s.src='https://'+d+'/401/'+z; ...})('host.net', 123456, document.createElement('script'))
  const call = /\(\s*['"]([a-z0-9.-]+\.[a-z]{2,})['"]\s*,\s*['"]?(\d{3,12})['"]?\s*,/i.exec(s);
  if (call) {
    const p = /['"]\/(\d{1,5})\/['"]/.exec(s);
    const u = 'https://' + call[1] + (p ? '/' + p[1] + '/' : '/') + call[2];
    if (okUrl(u)) { return { src: u, zone: '' }; }
  }
  // a bare link
  const bare = /^(https:\/\/\S+)$/.exec(s);
  if (bare && okUrl(bare[1])) { return { src: bare[1], zone: '' }; }
  return null;
}

function clean(v) {
  v = v && typeof v === 'object' ? v : {};
  const tags = {};
  for (const f of FORMATS) {
    const t = v.tags && v.tags[f];
    if (!t || !t.src) { continue; }
    const p = parseTag(t.src);
    if (!p) { continue; }
    tags[f] = { src: p.src, zone: /^\d{3,12}$/.test(String(t.zone || '')) ? String(t.zone) : p.zone,
      at: PLACES.includes(t.at) ? t.at : 'result' };
  }
  return {
    on: !!v.on,
    share: Math.max(0, Math.min(100, Math.round(Number(v.share ?? DEF.share)))),
    verify: /^[A-Za-z0-9_-]{4,100}$/.test(String(v.verify || '')) ? String(v.verify) : '',
    tags
  };
}

function create(opts) {
  const q = opts.q, log = opts.log || console;
  const onMeta = opts.onMeta || function () {}; // the home page carries the site-check meta: rebuilt when it changes
  let cfg = clean(DEF);

  async function refresh() {
    try {
      const r = (await q("SELECT value FROM settings WHERE key='webads'")).rows[0];
      const was = cfg.verify;
      cfg = clean(r ? JSON.parse(r.value) : DEF);
      if (cfg.verify !== was) { onMeta(); }
    } catch (e) { log.warn('[webads] settings:', e.message); }
  }
  async function save(next) {
    const was = cfg.verify;
    cfg = clean(next);
    if (cfg.verify !== was) { onMeta(); }
    await q("INSERT INTO settings (key, value) VALUES ('webads', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(cfg)]);
  }

  /** What /api/me hands a website visitor. Nothing for Telegram, nothing while ads are off. */
  function forWeb(web) {
    if (!web || !cfg.on || !Object.keys(cfg.tags).length) { return undefined; }
    return { share: cfg.share, tags: Object.entries(cfg.tags).map(([f, t]) => ({ f, src: t.src, zone: t.zone || null, at: t.at })) };
  }
  /** Monetag checks the site with a meta tag on the home page (archa.site/). */
  function meta() { return cfg.verify ? `<meta name="monetag" content="${cfg.verify}">` : ''; }

  // ── /webads in the bot (admins) ───────────────────────────────────────────────
  const HELP = [
    '💵 <b>Monetag on the website</b> (archa.site only, never in Telegram)',
    '/webads · status and today\'s numbers',
    '/webads verify abc123 · the code from Monetag\'s meta tag (to confirm the site)',
    '/webads inpage <i>paste the code</i> · In-Page Push zone',
    '/webads vignette <i>paste the code</i> · Vignette Banner zone',
    '/webads interstitial <i>paste the code</i> · Interstitial zone',
    '/webads onclick <i>paste the code</i> · OnClick (popunder) zone',
    '/webads vignette - · remove that zone',
    '/webads vignette at result|tree|open · when it loads',
    '   result = a friend just saw their score · tree = an owner came back to their tree · open = right away',
    '/webads share 50 · % of website visitors who get ads (the rest are the comparison group)',
    '/webads on · /webads off'
  ].join('\n');

  async function report(s) {
    s = s || {};
    const n = (k) => Number(s[k] || 0);
    const f = (k) => n(k).toLocaleString('en-US');
    const pct = (a, b) => (n(b) ? (n(a) / n(b) * 100).toFixed(1) + '%' : '—');
    const tags = Object.entries(cfg.tags);
    return [
      `💵 Website ads are <b>${cfg.on ? 'ON' : 'OFF'}</b>${cfg.on && !tags.length ? ' (but no zone is set yet)' : ''} · ${cfg.share}% of visitors`,
      `Site check meta: ${cfg.verify ? 'set ✅' : '—'}`,
      tags.length ? tags.map(([k, t]) => `• ${k}: ${t.zone || t.src.replace(/^https:\/\//, '').slice(0, 40)} · at ${t.at}`).join('\n') : '• no zones yet',
      '',
      '<b>Today, website visitors</b> (with ads · without)',
      `New visitors: ${f('wa_v1')} · ${f('wa_v0')}`,
      `Made their own tree: ${pct('wa_m1', 'wa_v1')} · ${pct('wa_m0', 'wa_v0')}`,
      `Finished a friend's quiz: ${pct('wa_f1', 'wa_v1')} · ${pct('wa_f0', 'wa_v0')}`,
      `Ad scripts loaded: ${f('wa_load')} · failed: ${f('wa_fail')}`,
      '',
      'If "made their own tree" is clearly lower with ads, the ads cost us growth: try a calmer place or a lower share.',
      'Money is counted by Monetag: publishers.monetag.com'
    ].join('\n');
  }

  async function command(msg, say, statsToday) {
    const m = /^\/webads(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(msg.text || '');
    if (!m) { return false; }
    const rest = (m[1] || '').trim();
    const k = (rest.split(/\s+/)[0] || '').toLowerCase();
    const arg = rest.slice(k.length).trim();
    const next = JSON.parse(JSON.stringify(cfg));
    if (!k) { await say(await report(await statsToday())); return true; }
    if (k === 'help') { await say(HELP); return true; }
    if (k === 'on' || k === 'off') { next.on = k === 'on'; }
    else if (k === 'share' && /^\d{1,3}$/.test(arg)) { next.share = Number(arg); }
    else if (k === 'verify' && arg) {
      // the whole meta tag or just its content
      const c = /content\s*=\s*["']([^"']+)["']/i.exec(arg);
      next.verify = arg === '-' ? '' : (c ? c[1] : arg);
      if (next.verify && !clean(next).verify) { await say('That code doesn\'t look right, so it wasn\'t saved.\n\n' + HELP); return true; }
    } else if (FORMATS.includes(k) && arg) {
      const at = /^at\s+(\w+)$/i.exec(arg);
      if (arg === '-') { delete next.tags[k]; }
      else if (at) {
        if (!next.tags[k]) { await say(`There is no ${k} zone yet: paste its code first.`); return true; }
        if (!PLACES.includes(at[1].toLowerCase())) { await say(HELP); return true; }
        next.tags[k].at = at[1].toLowerCase();
      } else {
        const p = parseTag(arg);
        if (!p) { await say('I couldn\'t find the script address in that code, so nothing was saved. Paste the whole code Monetag gives for the zone.'); return true; }
        next.tags[k] = { src: p.src, zone: p.zone, at: (next.tags[k] && next.tags[k].at) || 'result' };
      }
    } else { await say(HELP); return true; }
    await save(next);
    await say('Saved. The website picks it up within a minute.\n\n' + await report(await statsToday()));
    return true;
  }

  function start() {
    refresh();
    const t = setInterval(refresh, 60000);
    if (t.unref) { t.unref(); }
  }

  return { start, refresh, forWeb, meta, command, get: () => cfg };
}

const COUNTERS = ['wa_v0', 'wa_v1', 'wa_m0', 'wa_m1', 'wa_f0', 'wa_f1', 'wa_load', 'wa_fail'];
module.exports = { create, parseTag, clean, COUNTERS, FORMATS };
