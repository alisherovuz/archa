// Who is in the analytics slice (PostHog, public/ph.js), and the id PostHog knows them by.
//
// settings 'ph' (JSON), read every minute, so the slice can grow, shrink or stop without a deploy:
//   { "key": "phc_...", "host": "https://eu.i.posthog.com", "every": 500, "force": [123], "on": true }
// - every: 1 in this many people is in the slice. The pick is fixed per person (a hash of their id), and a bigger
//   number that is a multiple of the old one keeps a subset of the same people (500 → 3000 keeps 1 in 6 of them).
// - force: ids that are always in (to test on your own phone).
// - No setting, "on": false or no key: nobody is tracked and /api/me says nothing.
// PostHog never sees a Telegram id: it gets a keyed hash that can't be turned back into one.
'use strict';
const crypto = require('crypto');

function create(opts) {
  const q = opts.q, log = opts.log || console;
  const SECRET = 'archa-ph|' + (opts.secret || 'dev');
  let cfg = null;

  function hash(id) { return crypto.createHmac('sha256', SECRET).update(String(id)).digest(); }

  async function refresh() {
    try {
      const r = (await q("SELECT value FROM settings WHERE key='ph'")).rows[0];
      const v = r ? JSON.parse(r.value) : null;
      cfg = v && v.on !== false && /^phc_[A-Za-z0-9]{20,80}$/.test(String(v.key || '')) ? {
        key: v.key,
        host: /^https:\/\/(eu|us)\.i\.posthog\.com$/.test(v.host || '') ? v.host : 'https://eu.i.posthog.com',
        every: Math.max(1, Math.floor(Number(v.every) || 1000)),
        force: new Set((Array.isArray(v.force) ? v.force : []).map(Number))
      } : null;
    } catch (e) { log.warn('[ph] settings:', e.message); }
  }

  /** What /api/me hands this person: { key, host, id } when they are in the slice, otherwise null. */
  function forUser(id) {
    if (!cfg || !id) { return null; }
    const h = hash(id);
    if (!cfg.force.has(Number(id)) && h.readUIntBE(0, 6) % cfg.every !== 0) { return null; }
    return { key: cfg.key, host: cfg.host, id: 'a' + h.subarray(6, 18).toString('base64url') };
  }

  function start() {
    refresh();
    const t = setInterval(refresh, 60000);
    if (t.unref) { t.unref(); }
  }

  return { start, refresh, forUser, idOf: (id) => 'a' + hash(id).subarray(6, 18).toString('base64url'), on: () => !!cfg };
}

module.exports = { create };
