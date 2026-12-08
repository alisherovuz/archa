// Payme Merchant API: a checkout link, then Payme's JSON-RPC calls grant the item with no receipt.
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/payme.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const Pay = require('../src/pay.js');
const Payme = require('../src/payme.js');

const U = 7201, KEY = 'test-key', MERCHANT = 'abc123';
const AUTH = 'Basic ' + Buffer.from('Paycom:' + KEY).toString('base64');

(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, payme_tx, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM settings WHERE key='pay'");
  await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [U, 'U', 'uz']);
  const msgs = [];
  const tg = { call: async (m, b) => { msgs.push(b); return { ok: true, result: { message_id: 1 } }; }, sendPhotoTo: async () => ({ ok: true }) };
  const env = {}; let clock = 1_800_000_000_000;
  let payme = null;
  const pay = Pay.create({ q: db.q, tg, appUrl: 'https://www.archa.site', paymeOn: () => payme.on() });
  await pay.start();
  payme = Payme.create({ q: db.q, pay, env, now: () => clock });
  const call = (method, params, auth = AUTH) => payme.rpc({ jsonrpc: '2.0', id: 7, method, params }, auth);

  assert.strictEqual((await pay.state(U)).payme, false, 'off without the keys');
  assert.strictEqual((await call('CheckPerformTransaction', {})).error.code, -32504);
  Object.assign(env, { PAYME_MERCHANT_ID: MERCHANT, PAYME_KEY: KEY });
  assert.strictEqual((await pay.state(U)).payme, true);

  const price = pay.priceOf('tree');
  const l = await payme.link(U, 'tree', 'https://t.me/archa_ai?start=paid');
  const decoded = Buffer.from(l.url.split('/').pop(), 'base64').toString();
  assert.strictEqual(decoded, `m=${MERCHANT};ac.order_id=${l.order};a=${price * 100};c=https://t.me/archa_ai?start=paid`);
  assert.strictEqual((await payme.link(U, 'tree')).order, l.order, 'tapping Pay again reuses the open order');

  const acc = { order_id: String(l.order) };
  // auth, method, amount, order
  assert.strictEqual((await call('CheckPerformTransaction', { amount: price * 100, account: acc }, 'Basic ' + Buffer.from('Paycom:wrong').toString('base64'))).error.code, -32504);
  assert.strictEqual((await call('Nope', {})).error.code, -32601);
  assert.strictEqual((await call('CheckPerformTransaction', { amount: 100, account: acc })).error.code, -31001);
  assert.strictEqual((await call('CheckPerformTransaction', { amount: price * 100, account: { order_id: '99999' } })).error.code, -31050);
  assert.deepStrictEqual((await call('CheckPerformTransaction', { amount: price * 100, account: acc })).result, { allow: true });

  // create (twice: same answer), a second payment for the same order is refused, perform (twice: same answer)
  const c1 = (await call('CreateTransaction', { id: 'tx1', time: clock, amount: price * 100, account: acc })).result;
  assert.strictEqual(c1.state, 1); assert.strictEqual(c1.transaction, String(l.order));
  assert.deepStrictEqual((await call('CreateTransaction', { id: 'tx1', time: clock, amount: price * 100, account: acc })).result, c1);
  assert.strictEqual((await call('CreateTransaction', { id: 'tx2', time: clock, amount: price * 100, account: acc })).error.code, -31051);
  assert(!(await pay.has(U, 'tree')), 'nothing granted at Create');
  clock += 5000;
  const pf = (await call('PerformTransaction', { id: 'tx1' })).result;
  assert.strictEqual(pf.state, 2); assert.strictEqual(pf.perform_time, clock);
  assert(await pay.has(U, 'tree'), 'granted at Perform');
  assert.deepStrictEqual((await call('PerformTransaction', { id: 'tx1' })).result, pf, 'Perform again: same answer');
  await new Promise((r) => setTimeout(r, 20));
  assert(msgs.some((m) => m.chat_id === U), 'they got the bot message');
  const ck = (await call('CheckTransaction', { id: 'tx1' })).result;
  assert.strictEqual(ck.state, 2); assert.strictEqual(ck.reason, null);
  assert.strictEqual((await call('CheckTransaction', { id: 'nope' })).error.code, -31003);
  const st = (await call('GetStatement', { from: clock - 100000, to: clock + 100000 })).result.transactions;
  assert.strictEqual(st.length, 1); assert.strictEqual(st[0].account.order_id, String(l.order));
  assert.strictEqual((await db.q('SELECT status FROM pay_orders WHERE id=$1', [l.order])).rows[0].status, 'ok');

  // refund after paying: the item is taken back
  const cx = (await call('CancelTransaction', { id: 'tx1', reason: 5 })).result;
  assert.strictEqual(cx.state, -2);
  assert(!(await pay.has(U, 'tree')), 'refund takes the item back');
  assert.strictEqual((await call('CancelTransaction', { id: 'tx1', reason: 5 })).result.state, -2, 'cancel again: same answer');

  // a created transaction that times out (12 h) can't be performed
  const l2 = await payme.link(U, 'card');
  const a2 = { order_id: String(l2.order) }, amt2 = pay.priceOf('card') * 100;
  await call('CreateTransaction', { id: 'tx3', time: clock, amount: amt2, account: a2 });
  clock += Payme.TIMEOUT + 1;
  assert.strictEqual((await call('PerformTransaction', { id: 'tx3' })).error.code, -31008);
  assert.strictEqual((await call('CheckTransaction', { id: 'tx3' })).result.state, -1);
  assert.strictEqual((await call('CheckTransaction', { id: 'tx3' })).result.reason, 4);
  assert(!(await pay.has(U, 'card')));

  // cancel before paying
  const l3 = await payme.link(U, 'pro');
  const a3 = { order_id: String(l3.order) }, amt3 = pay.priceOf('pro') * 100;
  await call('CreateTransaction', { id: 'tx4', time: clock, amount: amt3, account: a3 });
  assert.strictEqual((await call('CancelTransaction', { id: 'tx4', reason: 3 })).result.state, -1);
  assert.strictEqual((await call('PerformTransaction', { id: 'tx4' })).error.code, -31008);
  console.log('✓ Payme: link, auth, Check/Create/Perform/Cancel/CheckTransaction/GetStatement, once only, timeout, refund');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
