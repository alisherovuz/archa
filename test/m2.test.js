// The two million against a pretend database and a pretend Telegram: node test/m2.test.js
'use strict';
const assert = require('assert');
const { create } = require('../src/milestone.js');

function world(start) {
  const w = { t: Date.parse('2026-12-04T05:00:00Z'), count: start, settings: new Map(), users: [], calls: [], effectOk: true };
  w.join = (id, name, lang) => { w.count++; w.users.push({ id, first_name: name || 'P' + id, username: null, lang: lang || 'uz', created_at: new Date(w.t).toISOString() }); w.m.hit(id); };
  w.q = async (sql, p) => {
    const s = sql.replace(/\s+/g, ' ');
    if (/SELECT key, value FROM settings/.test(s)) { return { rows: [...w.settings].map(([key, value]) => ({ key, value })) }; }
    if (/INSERT INTO settings/.test(s)) { w.settings.set(/'(m2_\w+)'/.exec(s)[1], p[0]); return { rows: [] }; }
    if (/OFFSET \$1/.test(s)) { const sorted = w.users.slice().reverse(); return { rows: sorted[p[0]] ? [sorted[p[0]]] : [] }; }
    if (/FROM users WHERE id=\$1/.test(s)) { return { rows: w.users.filter((u) => u.id === p[0]) }; }
    throw new Error('unexpected query: ' + s);
  };
  w.tg = { call: async (method, body) => { w.calls.push({ method, body }); if (body.message_effect_id && !w.effectOk) { return { ok: false, description: 'Bad Request: EFFECT_ID_INVALID' }; } return { ok: true }; } };
  w.m = create({ q: w.q, tg: w.tg, admins: new Set(['900']), live: () => w.count, pace: () => 8.5, appUrl: () => 'https://app.test', now: () => w.t, n: 2000000 });
  w.flush = () => new Promise((r) => setTimeout(r, 5));
  return w;
}
const tests = []; const test = (n, f) => tests.push([n, f]);

test('far from the number the app is told nothing; closer it gets the count and the pace', async () => {
  const w = world(1500000);
  assert.strictEqual(w.m.pub(), undefined); assert.strictEqual(w.m.near(), false);
  w.count = 1950000;
  assert.deepStrictEqual(w.m.pub(), { n: 2000000, near: 10000, u: 1950000, r: 8.5, at: undefined }); assert.strictEqual(w.m.near(), false);
  w.count = 1990000; assert.strictEqual(w.m.near(), true);
});

test('the arrival that makes it 2,000,000 is the player: crown, a message with confetti, the admins are told, and it is kept', async () => {
  const w = world(1999997);
  w.join(11); w.join(12); assert.strictEqual(w.m._state.at, 0);
  w.t += 1000; w.join(13, 'Madina', 'ru'); await w.flush();
  w.t += 1000; w.join(14); await w.flush();
  assert.strictEqual(w.m._state.who, 13); assert.strictEqual(w.m._state.at, w.t - 1000);
  assert.strictEqual(w.settings.get('m2_who'), '13'); assert.strictEqual(w.settings.get('m2_at'), String(w.t - 1000));
  const admin = w.calls.find((c) => c.body.chat_id === 900); assert(/2,000,000 players! Reached at 10:00 Tashkent/.test(admin.body.text) && /Madina · Telegram, id 13/.test(admin.body.text), admin.body.text);
  const dm = w.calls.filter((c) => c.body.chat_id === 13); assert.strictEqual(dm.length, 1, 'one message, not two');
  assert(/2 000 000-м игроком/.test(dm[0].body.text) && dm[0].body.message_effect_id && dm[0].body.reply_markup.inline_keyboard[0][0].web_app.url === 'https://app.test/');
  assert(w.m.isWho(13) && !w.m.isWho(14));
  // who gets the show: everyone who was here before the moment, not people who joined after it
  assert.deepStrictEqual(w.m.forMe(13, w.users[2].created_at), { n: 2000000, near: 10000, u: undefined, r: undefined, at: w.t - 1000, who: true, in: true });
  assert.strictEqual(w.m.forMe(11, w.users[0].created_at).in, true); assert.strictEqual(w.m.forMe(11, w.users[0].created_at).who, undefined);
  w.t += 60000; assert.strictEqual(w.m.forMe(99, new Date(w.t).toISOString()).in, false);
  // after a restart it is still known, and two days later it is over
  const again = create({ q: w.q, tg: w.tg, admins: new Set(), live: () => w.count, pace: () => 1, appUrl: () => '', now: () => w.t });
  await again.load(); assert(again.isWho(13) && again.pub().at === w.m._state.at);
  w.t += 49 * 3600000; assert.strictEqual(again.pub(), undefined);
});

test('if Telegram refuses the confetti the message still goes, plainly', async () => {
  const w = world(1999999); w.effectOk = false;
  w.join(21); await w.flush();
  const dm = w.calls.filter((c) => c.body.chat_id === 21);
  assert.strictEqual(dm.length, 2); assert(dm[0].body.message_effect_id && !dm[1].body.message_effect_id);
});

test('a recount that jumps over the number finds the player by the time people joined; a website player is not messaged', async () => {
  const w = world(1999990);
  // ten people joined that this server did not see one by one (say, across a restart), then three more
  for (let i = 1; i <= 13; i++) { w.t += 1000; w.users.push({ id: i === 10 ? -77 : i, first_name: 'P' + i, username: null, lang: 'uz', created_at: new Date(w.t).toISOString() }); }
  const tenth = w.t - 3000; w.count = 2000003; w.t += 30000;
  w.m.check(); await w.flush();
  assert.strictEqual(w.m._state.who, -77); assert.strictEqual(w.m._state.at, tenth, 'the moment is their arrival, not the recount');
  assert(!w.calls.some((c) => c.body.chat_id === -77), 'no Telegram chat to message');
  assert(/on the website/.test(w.calls.find((c) => c.body.chat_id === 900).body.text));
  w.m.check(); w.m.hit(5); await w.flush(); assert.strictEqual(w.calls.filter((c) => c.body.chat_id === 900).length, 1, 'only once');
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok  ' + name); } catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.stack || e).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(failed ? `\n${failed} of ${tests.length} failed` : `\nall ${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
