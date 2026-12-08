// One retake as a product, the 8 Dec prices, and the A/B price test.
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/pricing.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const Pay = require('../src/pay.js');
const Click = require('../src/click.js');

const A = 8000, B = 8001, ADMIN = 1; // even id → half A, odd id → half B
(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, retry_credits, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM events WHERE type='pay_open'");
  // what the live settings looked like before: styles 7 000, no retake price
  await db.q(`INSERT INTO settings (key, value) VALUES ('pay', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`,
    [JSON.stringify({ card: '5614', prices: { tree: 7000, card: 5000, pro: 10000 }, shop2: true, shop3: true })]);
  for (const id of [A, B]) { await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [id, 'U', 'uz']); }
  const out = [];
  const tg = { call: async (m, b) => { out.push({ m, b }); return m === 'createInvoiceLink' ? { ok: true, result: 'x' } : { ok: true, result: { message_id: 1 } }; } };
  const log = (u, type, tree, data) => db.q('INSERT INTO events (user_id, type, data) VALUES ($1,$2,$3)', [u && u.id, type, data || null]);
  const pay = Pay.create({ q: db.q, tg, adminIds: new Set([String(ADMIN)]), log, clickOn: () => true });
  await pay.start();
  const say = async (t) => { await pay.command({ text: t, chat: { id: ADMIN }, from: { id: ADMIN } }); return out.filter((c) => c.m === 'sendMessage').pop().b.text; };

  const s = await pay.state(A);
  assert.deepStrictEqual([s.prices.tree, s.prices.card, s.prices.pro, s.prices.retry], [5000, 5000, 10000, 4000], 'the 8 Dec prices, once');
  assert.strictEqual(s.stars.retry, 20);
  assert.strictEqual(s.retries, 0);

  // a retake bought, used, given back
  await pay.grant(A, 'retry', 'test#1');
  assert.strictEqual(await pay.retriesLeft(A), 1);
  assert(!(await pay.has(A, 'retry')), 'a retake is never "owned": it can be bought again');
  assert.strictEqual(await pay.useRetry(A), true);
  assert.strictEqual(await pay.useRetry(A), false, 'one purchase, one retake');
  await pay.giveBackRetry(A);
  assert.strictEqual(await pay.retriesLeft(A), 1, 'given back when the retake could not happen');
  await pay.grant(A, 'retry', 'test#2');
  assert.strictEqual(await pay.retriesLeft(A), 2);

  // the test: off → both halves see A; on → odd ids see B
  assert.strictEqual(pay.priceFor(B, 'pro'), 10000);
  assert(/off/.test(await say('/pay test')));
  assert(/B \(odd ids\): retry 4 000 so'm · tree 5 000 so'm · card 5 000 so'm · pro 15 000 so'm/.test(await say('/pay test on')));
  assert.strictEqual(pay.priceFor(A, 'pro'), 10000);
  assert.strictEqual(pay.priceFor(B, 'pro'), 15000);
  assert.strictEqual((await pay.state(B)).prices.pro, 15000, 'the app shows B its prices');
  assert.strictEqual((await pay.state(B)).stars.pro, 70);
  await say('/pay test b retry 3000');
  assert.strictEqual(pay.priceFor(B, 'retry'), 3000);
  assert.strictEqual(pay.priceFor(A, 'retry'), 4000);

  // what B is charged is B's price, everywhere
  const click = Click.create({ q: db.q, pay, tg, env: { CLICK_SERVICE_ID: '1', CLICK_MERCHANT_ID: '2', CLICK_SECRET: 's' } });
  assert.strictEqual((await click.link(B, 'pro')).amount, 15000);
  assert.strictEqual((await click.link(A, 'pro')).amount, 10000);
  await pay.starsLink(B, 'retry');
  assert.deepStrictEqual(out.filter((c) => c.m === 'createInvoiceLink').pop().b.prices.map((x) => x.amount), [20]);

  // the report counts each half
  await log({ id: A }, 'pay_open'); await log({ id: B }, 'pay_open');
  await db.q("INSERT INTO pay_orders (user_id, item, amount, status) VALUES ($1,'pro',10000,'ok'), ($2,'pro',15000,'ok')", [A, B]);
  const rep = await say('/pay test');
  assert(/opened the shop 1 · paid 1 \(100.00%\) · 10 000 so'm/.test(rep), rep);
  assert(/opened the shop 1 · paid 1 \(100.00%\) · 15 000 so'm/.test(rep), rep);
  assert(/off/.test(await say('/pay test off')));
  assert.strictEqual(pay.priceFor(B, 'pro'), 10000, 'off: everyone back to A');
  console.log('✓ pricing: 8 Dec prices, one retake bought/used/given back, A/B halves priced and reported');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
