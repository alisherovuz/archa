// Telegram Stars for shop items: exact amount, right person, open order, one grant per charge.
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/stars.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const Pay = require('../src/pay.js');

const U = 7301, OTHER = 7302, ADMIN = 1;
(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM settings WHERE key='pay'");
  for (const id of [U, OTHER]) { await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [id, 'U', 'uz']); }
  const calls = [];
  const tg = { call: async (m, b) => { calls.push({ m, b }); return m === 'createInvoiceLink' ? { ok: true, result: 'https://t.me/$inv' } : { ok: true, result: { message_id: 1 } }; } };
  const pay = Pay.create({ q: db.q, tg, adminIds: new Set([String(ADMIN)]) });
  await pay.start();
  const say = async (text) => { await pay.command({ text, chat: { id: ADMIN }, from: { id: ADMIN } }); return calls.filter((c) => c.m === 'sendMessage').pop().b.text; };

  const s0 = await pay.state(U);
  assert.deepStrictEqual(s0.stars, { tree: 25, card: 25, pro: 45, retry: 20 }, 'default prices');
  assert.strictEqual((await pay.state(-5)).stars, null, 'website visitors: no Stars');

  const l = await pay.starsLink(U, 'tree:olov');
  const inv = calls.filter((c) => c.m === 'createInvoiceLink').pop().b;
  assert.strictEqual(inv.currency, 'XTR');
  assert.deepStrictEqual(inv.prices.map((p) => p.amount), [25], 'the server sets the amount');
  assert.strictEqual(inv.payload, 'shop:' + l.order);
  assert.strictEqual((await pay.starsLink(U, 'tree:olov')).order, l.order, 'one open order per item');
  await assert.rejects(pay.starsLink(U, 'nonsense'), /bad item/);
  await assert.rejects(pay.starsLink(-5, 'tree'), /off/);

  const pq = (o) => Object.assign({ invoice_payload: 'shop:' + l.order, currency: 'XTR', total_amount: 25, from: { id: U } }, o);
  assert.strictEqual(await pay.starsCheck(pq()), true);
  assert.strictEqual(await pay.starsCheck(pq({ total_amount: 24 })), false, 'one Star short: refused');
  assert.strictEqual(await pay.starsCheck(pq({ total_amount: 26 })), false, 'one Star more: refused too');
  assert.strictEqual(await pay.starsCheck(pq({ from: { id: OTHER } })), false, 'someone else: refused');
  assert.strictEqual(await pay.starsCheck(pq({ currency: 'USD' })), false);
  assert.strictEqual(await pay.starsCheck(pq({ invoice_payload: 'shop:99999' })), false);

  const paid = (o) => ({ from: { id: U }, chat: { id: U }, successful_payment: Object.assign({ invoice_payload: 'shop:' + l.order, currency: 'XTR', total_amount: 25, telegram_payment_charge_id: 'ch1' }, o) });
  assert.strictEqual(await pay.starsPaid(paid({ total_amount: 10, telegram_payment_charge_id: 'bad' })), true);
  assert(!(await pay.has(U, 'tree:olov')), 'a wrong amount grants nothing');
  assert(calls.some((c) => c.m === 'sendMessage' && /matched no open order/.test(c.b.text)), 'and the admin is told');
  await pay.starsPaid(paid());
  assert(await pay.has(U, 'tree:olov'), 'the exact amount grants it');
  const row = (await db.q('SELECT status, amount, stars, hash FROM pay_orders WHERE id=$1', [l.order])).rows[0];
  assert.deepStrictEqual([row.status, row.amount, row.stars, row.hash], ['ok', 0, 25, 'stars:ch1'], "0 so'm, 25 Stars");
  const before = calls.length;
  await pay.starsPaid(paid());
  assert(!calls.slice(before).some((c) => /matched no open order/.test(JSON.stringify(c.b))), 'the same charge again: quiet, granted once');
  assert.strictEqual(await pay.starsCheck(pq()), false, 'a paid order can\'t be paid again');
  await assert.rejects(pay.starsLink(U, 'tree:olov'), /already yours/);

  assert(/Style 50 ⭐/.test(await say('/pay stars tree 50')));
  assert.strictEqual((await pay.state(U)).stars.tree, 50);
  assert(/off/.test(await say('/pay stars off')));
  assert.strictEqual((await pay.state(U)).stars, null);
  await assert.rejects(pay.starsLink(U, 'card'), /off/);
  assert(/Paid so far: 1 orders, 25 ⭐/.test(await say('/pay stars on')));
  console.log('✓ Stars: server price, exact amount, right person, one grant per charge, admin prices and on/off');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
