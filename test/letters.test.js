// New Year letters against a real Postgres (the app's own schema) and a pretend Telegram:
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/letters.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create } = require('../src/letters.js');

const NY = Date.parse('2026-12-31T19:00:00Z'), ADMIN = 1, OWNER = 8001, FRIEND = 8002, FRIEND2 = 8003, BLOCKED = 8004;
function world() {
  const w = { t: Date.parse('2026-12-04T12:00:00Z'), calls: [], nextMsg: 100, logs: [] };
  const reply = (method, body) => { w.calls.push({ method, body }); if (body.chat_id === BLOCKED && method === 'sendMessage') { return { ok: false, error_code: 403 }; } return { ok: true, result: { message_id: ++w.nextMsg } }; };
  w.tg = { call: async (m, b) => reply(m, b) };
  w.L = create({ q: db.q, tg: w.tg, botName: () => 'archa_ai', appUrl: 'https://archa.site', adminIds: new Set([String(ADMIN)]), now: () => w.t, nyAt: NY, log: (u, type) => w.logs.push(type) });
  w.dm = (id) => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === id);
  w.last = (id) => w.dm(id).pop();
  w.text = (from, text, name = 'U' + from) => w.L.onText({ chat: { id: from }, from: { id: from, first_name: name }, text });
  w.tap = (from, data, mid = 55) => w.L.onCallback({ id: 'x', data, from: { id: from }, message: { message_id: mid, chat: { id: from } } });
  return w;
}

(async () => {
  await db.migrate();
  await db.q('TRUNCATE ny_letters, ny_drafts RESTART IDENTITY');
  await db.q("DELETE FROM settings WHERE key='ny_push'");
  await db.q('DELETE FROM users WHERE id = ANY($1)', [[ADMIN, OWNER, FRIEND, FRIEND2, BLOCKED]]);
  for (const [id, n, l] of [[ADMIN, 'Nurbek', 'uz'], [OWNER, 'Malika', 'uz'], [FRIEND, 'Aziz', 'ru'], [FRIEND2, 'Sam', 'en'], [BLOCKED, 'Gone', 'uz']]) {
    await db.q('INSERT INTO users (id, first_name, lang, can_notify) VALUES ($1,$2,$3,TRUE)', [id, n, l]);
  }
  let n = 0; const ok = (s) => { n++; console.log('✓', s); };
  let w = world(); await w.L.start();

  assert.deepStrictEqual(w.L.button('uz'), { text: '💌 Yangi yil maktublari', callback_data: 'nl:box' });
  await w.tap(OWNER, 'nl:box');
  let m = w.last(OWNER);
  assert(/Qutingda: <b>0<\/b>/.test(m.body.text) && /27 kun 7 soat/.test(m.body.text), m.body.text);
  assert(/letters=1/.test(m.body.reply_markup.inline_keyboard[0][0].web_app.url), 'opens the box in the app');
  assert(/start%3Dny8001/.test(m.body.reply_markup.inline_keyboard[1][0].url), 'and shares the link');
  ok('the 4th /start button shows your box: 0 letters, 27 days 7 hours to go, a button into the app and one to share');

  // a friend opens the link and writes (in Russian)
  await w.L.startWrite(FRIEND, { id: FRIEND }, OWNER, 'ru');
  assert(/Напиши новогоднее письмо: <b>Malika<\/b>/.test(w.last(FRIEND).body.text));
  assert(await w.text(FRIEND, 'С Новым годом, Малика! <3 ты лучшая', 'Aziz'));
  assert(/Письмо в коробке: <b>Malika<\/b>/.test(w.last(FRIEND).body.text));
  assert.strictEqual(w.last(FRIEND).body.reply_markup.inline_keyboard[0][0].callback_data, 'nl:box', 'and wants a box of their own');
  m = w.last(OWNER);
  assert(/Qutingga yangi maktub tushdi! Endi <b>1<\/b>/.test(m.body.text), 'the owner hears about the first letter, not what it says');
  assert(!/Новым/.test(m.body.text));
  // the next message from the friend is a normal message again
  assert.strictEqual(await w.text(FRIEND, 'hello'), false);
  ok('a friend writes through the link; the owner learns a letter arrived, nothing more');

  // limits: 3 letters per friend per box, 500 characters, commands pass through
  for (let i = 0; i < 2; i++) { await w.L.startWrite(FRIEND, { id: FRIEND }, OWNER, 'ru'); await w.text(FRIEND, 'ещё ' + i, 'Aziz'); }
  await w.L.startWrite(FRIEND, { id: FRIEND }, OWNER, 'ru');
  await w.text(FRIEND, 'четвёртое', 'Aziz');
  assert(/достаточно/.test(w.last(FRIEND).body.text));
  await w.L.startWrite(FRIEND2, { id: FRIEND2 }, OWNER, 'en');
  assert.strictEqual(await w.text(FRIEND2, '/start'), false, 'a command is not a letter');
  await w.text(FRIEND2, 'x'.repeat(501), 'Sam');
  assert(/too long/.test(w.last(FRIEND2).body.text));
  await w.text(FRIEND2, 'happy new year Malika 🎉', 'Sam');
  assert.strictEqual((await db.q('SELECT count(*)::int AS n FROM ny_letters WHERE to_id=$1', [OWNER])).rows[0].n, 4);
  ok('at most 3 letters from one friend, 500 characters, commands are never swallowed');

  // the owner writes to herself; a letter draft survives a restart
  await w.tap(OWNER, 'nl:self');
  const w2 = world(); await w2.L.start();
  await w2.text(OWNER, 'Dear me: you made it ✨', 'Malika');
  assert(/1-yanvarda ochasan/.test(w2.last(OWNER).body.text));
  ok('a letter to yourself, and a draft started before a deploy is still taken after it');

  // locked before New Year, even if someone taps an old open button
  await w.tap(OWNER, 'nl:o:0');
  assert(/Qutingda: <b>5<\/b>/.test(w.last(OWNER).body.text) && !w.calls.some((c) => c.method === 'editMessageText'));
  await w.L.tick();
  assert(!w.dm(OWNER).some((c) => /muborak/.test(c.body.text)), 'no midnight message before midnight');
  ok('nobody can open a box before New Year');

  // New Year: everyone with letters hears it once, blocked people are skipped
  await db.q('INSERT INTO ny_letters (to_id, from_id, from_name, text) VALUES ($1,$2,$3,$4)', [BLOCKED, FRIEND, 'Aziz', 'hi']);
  w.t = NY + 1000;
  await w.L.tick(); await w.L.tick();
  const told = w.dm(OWNER).filter((c) => /Yangi yil muborak/.test(c.body.text));
  assert.strictEqual(told.length, 1);
  assert(/<b>5<\/b> ta maktub/.test(told[0].body.text) && told[0].body.reply_markup.inline_keyboard[0][0].callback_data === 'nl:o:0');
  const ps = JSON.parse((await db.q("SELECT value FROM settings WHERE key='ny_push'")).rows[0].value);
  assert(ps.done && ps.sent === 1 && ps.fail === 1, JSON.stringify(ps));
  ok('at midnight every box owner hears "your box is open" once; the run is saved and finishes');

  // opening: one by one in the same message, names shown, own letter marked
  await w.tap(OWNER, 'nl:o:0', 77);
  let e = w.calls.filter((c) => c.method === 'editMessageText').pop();
  assert(e.body.message_id === 77 && /💌 <b>1\/5<\/b>/.test(e.body.text) && /С Новым годом, Малика! &lt;3/.test(e.body.text) && /<i>Aziz<\/i>/.test(e.body.text), e.body.text);
  await w.tap(OWNER, 'nl:o:4', 77);
  e = w.calls.filter((c) => c.method === 'editMessageText').pop();
  assert(/Dear me/.test(e.body.text) && /o'zingdan/.test(e.body.text));
  await w.tap(OWNER, 'nl:o:5', 77);
  e = w.calls.filter((c) => c.method === 'editMessageText').pop();
  assert(/Hammasi shu/.test(e.body.text));
  assert((await db.q('SELECT count(*)::int AS n FROM ny_letters WHERE to_id=$1 AND opened_at IS NOT NULL', [OWNER])).rows[0].n === 5);
  ok('letters open one by one in one message, with names (escaped), your own marked, then "that\'s all"');

  // after New Year a new letter is readable right away
  await w.L.startWrite(FRIEND2, { id: FRIEND2 }, OWNER, 'en');
  await w.text(FRIEND2, 'late but happy', 'Sam');
  ok('writing still works after midnight');

  // admin
  await w.L.command({ text: '/letters', chat: { id: ADMIN }, from: { id: ADMIN, first_name: 'Nurbek' } });
  assert(/7 letters in 2 boxes, from 3 people \(1 to themselves\)/.test(w.last(ADMIN).body.text), w.last(ADMIN).body.text);
  const w3 = world(); await w3.L.start();
  await w3.L.command({ text: '/letters test', chat: { id: ADMIN }, from: { id: ADMIN, first_name: 'Nurbek' } });
  await w3.tap(ADMIN, 'nl:o:0', 90);
  assert(/Test letter/.test(w3.calls.filter((c) => c.method === 'editMessageText').pop().body.text), 'an admin can try opening before New Year');
  ok('/letters shows the numbers; /letters test lets the admin open a box before New Year');

  console.log(`\n${n} passed`);
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
