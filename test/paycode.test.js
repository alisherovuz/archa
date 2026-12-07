// Paid to the admin's phone number in Click: the bot asks for the 3-digit code and the answer comes back under the receipt.
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/paycode.test.js
// Skipped when there is no DATABASE_URL.
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create } = require('../src/pay.js');

const ADMIN = 1, BUYER = 7001, STRANGER = 7002, WEB = -55;
const IMG = 'data:image/jpeg;base64,' + Buffer.alloc(5000, 7).toString('base64');

(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM settings WHERE key='pay'");
  for (const [id, lang] of [[BUYER, 'uz'], [STRANGER, 'ru'], [WEB, 'en']]) { await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [id, 'U' + id, lang]); }
  const calls = []; let mid = 100;
  const tg = {
    call: async (method, body) => { calls.push({ method, body }); return { ok: true, result: { message_id: ++mid } }; },
    sendPhotoTo: async (chat, photo, opts) => { calls.push({ method: 'sendPhoto', body: Object.assign({ chat_id: chat }, opts) }); return { ok: true, result: { message_id: ++mid, photo: [{ file_id: 'P' + mid }] } }; }
  };
  const pay = create({ q: db.q, tg, adminIds: new Set([String(ADMIN)]), appUrl: 'https://archa.site' });
  await pay.start();
  const dm = (id) => calls.filter((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(id));
  const tap = (data, from = ADMIN) => pay.onCallback({ id: 'cb', data, from: { id: from, first_name: 'Nurbek' } });
  const say = (id, text) => pay.onText({ text, chat: { id, type: 'private' }, from: { id } });
  await pay.command({ text: '/pay card 5614 6821 1591 4998 TEST NAME', chat: { id: ADMIN }, from: { id: ADMIN } });

  const r = await pay.receipt({ id: BUYER, name: 'B', lang: 'uz' }, { item: 'tree', img: IMG });
  const kb = calls.filter((c) => c.method === 'sendPhoto').pop().body.reply_markup.inline_keyboard;
  assert.strictEqual(kb[1][0].callback_data, 'po:k:' + r.id, 'the receipt has a 🔑 button');

  const n0 = dm(BUYER).length;
  await tap('po:k:' + r.id, STRANGER);
  assert.strictEqual(dm(BUYER).length, n0, 'only an admin can ask');
  await tap('po:k:' + r.id);
  assert(/3 xonali maxfiy kod/.test(dm(BUYER).pop().body.text), 'asked in their language');
  assert(/Asked for the Click code/.test(dm(ADMIN).pop().body.text), 'a note under the receipt');

  assert.strictEqual(await say(BUYER, '930777877'), true, 'a phone number instead of the code is caught');
  assert(/3 xonali/.test(dm(BUYER).pop().body.text), 'and they are asked again');
  assert(/not a 3-digit code/.test(dm(ADMIN).pop().body.text), 'the admin sees what they wrote');
  assert.strictEqual(await say(BUYER, '4 7 1'), true);
  assert(/Click code for #\d+: <code>471<\/code>/.test(dm(ADMIN).pop().body.text));
  assert(/Kod qabul qilindi/.test(dm(BUYER).pop().body.text));
  assert.strictEqual(await say(BUYER, 'salom'), false, 'once answered, ordinary messages go on as before');
  assert.strictEqual(await say(BUYER, '555'), true, '3 digits after a receipt still reach the admin unasked');
  assert(/<code>555<\/code>/.test(dm(ADMIN).pop().body.text));
  assert.strictEqual(await say(STRANGER, '777'), false, 'someone with no receipt: left alone');

  const w = await pay.receipt({ id: WEB, name: 'W', lang: 'en' }, { item: 'tree', img: IMG });
  await tap('po:k:' + w.id);
  assert(/website visitor/.test(calls.filter((c) => c.method === 'answerCallbackQuery').pop().body.text), 'website visitors cannot be asked');

  await pay.command({ text: '/pay code ' + r.id, chat: { id: ADMIN }, from: { id: ADMIN, first_name: 'Nurbek' } });
  assert(/Asked/.test(dm(ADMIN).pop().body.text), '/pay code <id> asks too');
  console.log('✓ paid to a phone number: 🔑 asks for the Click code, the answer comes back under the receipt');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
