// Reward ads (AdsGram): one ad watched to the end opens a tree style for 24 hours.
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/adreward.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create } = require('../src/pay.js');
const Shop = require('../public/catalog.js');

const ADMIN = 1, IN = 7005, OUT = 7055, WEB = -5; // 7005 % 100 = 5 (inside a 10% share), 7055 % 100 = 55 (outside)

(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, tree_skins, ad_unlocks, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM events WHERE type LIKE 'ad_%'");
  await db.q("DELETE FROM settings WHERE key='pay'");
  for (const id of [IN, OUT, WEB]) { await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [id, 'U', 'uz']); }
  const out = [];
  const tg = { call: async (m, b) => { out.push(b); return { ok: true, result: { message_id: 1 } }; }, sendPhotoTo: async () => ({ ok: true, result: { message_id: 1 } }) };
  const log = (u, type, tree, data) => db.q('INSERT INTO events (user_id, type, data) VALUES ($1,$2,$3)', [u && u.id, type, data || null]);
  const pay = create({ q: db.q, tg, adminIds: new Set([String(ADMIN)]), log });
  await pay.start();
  const cmd = async (text) => { await pay.command({ text, chat: { id: ADMIN }, from: { id: ADMIN } }); return out.pop().text; };
  const style = Shop.TREES.findIndex((x, i) => i > 0 && x.tier >= 1), item = 'tree:' + Shop.TREES[style].id;

  assert.strictEqual((await pay.state(IN)).ads, null, 'off until a block is set');
  await assert.rejects(pay.adReward(IN, item), /ads are off/);
  assert(/Off/.test(await cmd('/pay ads')));
  assert(/is a number/.test(await cmd('/pay ads reward abc')));
  assert(/On · block <code>4321<\/code> · shown to 10%/.test(await cmd('/pay ads reward 4321')));

  assert.deepStrictEqual((await pay.state(IN)).ads, { reward: '4321' }, 'a player inside the share sees it');
  assert.strictEqual((await pay.state(OUT)).ads, null, 'outside the share: nothing changes for them');
  assert.strictEqual((await pay.state(WEB)).ads, null, 'website visitors: no AdsGram');

  assert(!(await pay.state(IN)).owned.trees.includes(Shop.TREES[style].id));
  await assert.rejects(pay.adReward(IN, 'card:gold'), /bad item/);
  await assert.rejects(pay.adReward(IN, 'pro'), /bad item/);
  await pay.adReward(IN, item);
  assert((await pay.state(IN)).owned.trees.includes(Shop.TREES[style].id), 'the style is open');
  await pay.setSkin(IN, style);
  assert.strictEqual(pay.skinOf(IN), style, 'and shows on their tree');

  await db.q("UPDATE ad_unlocks SET until = now() - interval '1 minute' WHERE user_id=$1", [IN]);
  await pay.setSkin(IN, 0); await db.q('UPDATE ad_unlocks SET until = now() + interval \'1 hour\' WHERE user_id=$1', [IN]);
  await pay.setSkin(IN, style);
  await db.q("UPDATE ad_unlocks SET until = now() - interval '1 minute' WHERE user_id=$1", [IN]);
  const p2 = create({ q: db.q, tg, adminIds: new Set([String(ADMIN)]) }); await p2.start();
  assert.strictEqual(p2.skinOf(IN), 0, 'after 24 hours the tree is the classic green again (also after a restart)');
  assert(!(await p2.state(IN)).owned.trees.includes(Shop.TREES[style].id), 'and the style is locked again');

  await db.q('INSERT INTO pay_owned (user_id, item, via) VALUES ($1, $2, $3)', [IN, 'tree', 'card#1']);
  await pay.setSkin(IN, style);
  await db.q("UPDATE ad_unlocks SET until = now() + interval '1 minute' WHERE user_id=$1", [IN]);
  await pay.setSkin(IN, style);
  assert.strictEqual(pay.skinOf(IN), style, 'bought styles never expire');

  await db.q('DELETE FROM ad_unlocks');
  const others = Shop.TREES.map((x, i) => i).filter((i) => i > 0 && Shop.TREES[i].tier);
  for (let k = 0; k < 3; k++) { await pay.adReward(IN, 'tree:' + Shop.TREES[others[k]].id); }
  await assert.rejects(pay.adReward(IN, 'tree:' + Shop.TREES[others[3]].id), /too many/);
  for (const [type, data] of [['ad_show'], ['ad_show'], ['ad_open'], ['ad_skip', { why: 'no ads' }], ['ad_verified']]) { await log({ id: IN }, type, null, data); }
  await new Promise((r) => setTimeout(r, 50));
  const rep = await cmd('/pay ads');
  assert(/The reward: the locked tree style they tapped, on their tree for 24 hours/.test(rep), rep);
  assert(/Saw the button: 2 \(2\) · 1 people/.test(rep), rep);
  assert(/Tapped it: 1 \(1\) · 50% of views/.test(rep), rep);
  assert(/Watched to the end, style opened: \d+ \(\d+\) · 1 people/.test(rep), rep);
  assert(/Closed early or no ad to show: 1 · no ads 1/.test(rep), rep);
  assert(/Hit the 3-a-day limit: 1/.test(rep), rep);
  assert(/AdsGram's own count of finished ads: 1/.test(rep), rep);
  assert(/Styles opened: .+ 1/.test(rep), rep);
  console.log(rep.replace(/<[^>]+>/g, ''));
  assert(/Off/.test(await cmd('/pay ads off')));
  console.log('✓ reward ads: off by default, 10% of Telegram players, a style for 24 h, 3 a day, bought styles untouched');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
