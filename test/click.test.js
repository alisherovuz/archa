// Click SHOP-API: a payment link, then Click's signed Prepare and Complete grant the item with no receipt.
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/click.test.js
'use strict';
const assert = require('assert');
const crypto = require('crypto');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const Pay = require('../src/pay.js');
const Click = require('../src/click.js');

const U = 7101, SECRET = 'test-secret', SERVICE = '111', MERCHANT = '222';
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
function signed(b) {
  const s = md5(String(b.click_trans_id) + b.service_id + SECRET + b.merchant_trans_id + (b.action === 1 ? String(b.merchant_prepare_id) : '') + b.amount + b.action + b.sign_time);
  return Object.assign({}, b, { sign_string: s });
}

(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM settings WHERE key='pay'");
  await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [U, 'U', 'uz']);
  const msgs = [];
  const tg = { call: async (m, b) => { msgs.push(b); return { ok: true, result: { message_id: 1 } }; }, sendPhotoTo: async () => ({ ok: true }) };
  const env = {};
  let click = null;
  const pay = Pay.create({ q: db.q, tg, appUrl: 'https://www.archa.site', clickOn: () => click.on() });
  await pay.start();
  click = Click.create({ q: db.q, pay, tg, appUrl: 'https://www.archa.site', env });

  assert.strictEqual((await pay.state(U)).click, false, 'off without the keys');
  await assert.rejects(click.link(U, 'tree'), /click is off/);
  Object.assign(env, { CLICK_SERVICE_ID: SERVICE, CLICK_MERCHANT_ID: MERCHANT, CLICK_SECRET: SECRET });
  assert.strictEqual((await pay.state(U)).click, true);

  const price = pay.priceOf('tree');
  const l = await click.link(U, 'tree', 'https://t.me/archa_ai?start=paid');
  assert(l.url.startsWith(`https://my.click.uz/services/pay?service_id=${SERVICE}&merchant_id=${MERCHANT}&amount=${price}.00&transaction_param=${l.order}`), l.url);
  assert.strictEqual((await click.link(U, 'tree')).order, l.order, 'tapping Pay again reuses the open order');
  await assert.rejects(click.link(U, 'nonsense'), /bad item/);

  const base = { click_trans_id: 9001, service_id: SERVICE, click_paydoc_id: 5, merchant_trans_id: String(l.order), amount: price.toFixed(2), sign_time: '2026-12-08 15:00:00', error: 0 };
  // bad signature, wrong amount, unknown order
  assert.strictEqual((await click.callback(Object.assign(signed(Object.assign({}, base, { action: 0 })), { sign_string: 'x'.repeat(32) }))).error, -1);
  assert.strictEqual((await click.callback(signed(Object.assign({}, base, { action: 0, amount: '1.00' })))).error, -2);
  assert.strictEqual((await click.callback(signed(Object.assign({}, base, { action: 0, merchant_trans_id: '99999' })))).error, -5);
  assert.strictEqual((await click.callback(signed(Object.assign({}, base, { action: 7 })))).error, -3);

  const p = await click.callback(signed(Object.assign({}, base, { action: 0 })));
  assert.strictEqual(p.error, 0); assert.strictEqual(p.merchant_prepare_id, l.order);
  assert(!(await pay.has(U, 'tree')), 'nothing granted at Prepare');
  const c = await click.callback(signed(Object.assign({}, base, { action: 1, merchant_prepare_id: l.order })));
  assert.strictEqual(c.error, 0); assert.strictEqual(c.merchant_confirm_id, l.order);
  assert(await pay.has(U, 'tree'), 'granted at Complete');
  await new Promise((r) => setTimeout(r, 20));
  assert(msgs.some((m) => m.chat_id === U && /archa/i.test(JSON.stringify(m))), 'they got the bot message');
  const again = await click.callback(signed(Object.assign({}, base, { action: 1, merchant_prepare_id: l.order })));
  assert.strictEqual(again.error, -4, 'a second Complete: already paid');
  const row = (await db.q('SELECT status, amount FROM pay_orders WHERE id=$1', [l.order])).rows[0];
  assert.strictEqual(row.status, 'ok'); assert.strictEqual(row.amount, price);
  await assert.rejects(click.link(U, 'tree'), /already yours/);

  // a failed payment: Click's Complete carries an error, the order closes, nothing granted
  const l2 = await click.link(U, 'card');
  const b2 = Object.assign({}, base, { click_trans_id: 9002, merchant_trans_id: String(l2.order), amount: pay.priceOf('card').toFixed(2) });
  assert.strictEqual((await click.callback(signed(Object.assign({}, b2, { action: 0 })))).error, 0);
  assert.strictEqual((await click.callback(signed(Object.assign({}, b2, { action: 1, merchant_prepare_id: l2.order, error: -5017 })))).error, -9);
  assert(!(await pay.has(U, 'card')));
  assert.strictEqual((await click.callback(signed(Object.assign({}, b2, { action: 0 })))).error, -9, 'a cancelled order stays cancelled');

  assert.deepStrictEqual(Click.parseBody(Buffer.from('a=1&b=x%20y'), 'application/x-www-form-urlencoded'), { a: '1', b: 'x y' });
  console.log('✓ Click: link, signed Prepare/Complete, wrong sign/amount/order refused, paid once, failed payments cancel');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
