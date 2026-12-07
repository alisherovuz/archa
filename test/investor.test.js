// The investor page's numbers, against a real Postgres (the app's schema):
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/investor.test.js
// With INVESTOR_DUMP=/path.json it also writes the answer there (to look at the page with test numbers).
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const Investor = require('../src/investor.js');
const Partners = require('../src/partners.js');

const DAYS = { // day: [new players, trees, games, instagram stories, shares]
  '2026-11-29': [0, 0, 0, 0, 15], '2026-12-01': [328820, 133847, 494190, 128402, 213449], '2026-12-02': [524661, 213220, 863460, 192009, 222593],
  '2026-12-03': [570836, 266978, 1028245, 176656, 387656], '2026-12-04': [445042, 239839, 863944, 111670, 403840],
  '2026-12-05': [352505, 194988, 683596, 74579, 434254], '2026-12-06': [283776, 144930, 552279, 53313, 331146]
};

(async () => {
  await db.migrate();
  await db.q('TRUNCATE users CASCADE');
  await db.q(`TRUNCATE stat_days, stat_hours, pay_orders, card_premium, broadcasts, broadcast_sends, gmsg_sends, channel_joins, channels, qb_groups, ny_letters RESTART IDENTITY CASCADE`);
  await db.q("DELETE FROM settings WHERE key IN ('investor_key', 'investor_manual', 'partners')");
  const today = (await db.q("SELECT to_char((now() AT TIME ZONE 'Asia/Tashkent')::date, 'YYYY-MM-DD') AS d, extract(hour FROM now() AT TIME ZONE 'Asia/Tashkent')::int AS h")).rows[0];
  DAYS[today.d] = [123456, 50000, 200000, 20000, 90000];
  for (const [d, v] of Object.entries(DAYS)) {
    ['new_user', 'tree_create', 'play_finish', 'insta', 'share'].forEach((t, i) => v[i] && db.q('INSERT INTO stat_days (day, type, n) VALUES ($1, $2, $3)', [d, t, v[i]]));
  }
  await new Promise((r) => setTimeout(r, 300));
  for (let h = 0; h < 24; h++) {
    const curve = [3, 2, 1, 1, 1, 1, 2, 5, 9, 13, 16, 16, 18, 14, 16, 17, 17, 18, 20, 21, 22, 21, 17, 14][h] * 1000;
    await db.q("INSERT INTO stat_hours (day, hour, type, n) VALUES ((now() AT TIME ZONE 'Asia/Tashkent')::date - 1, $1, 'new_user', $2)", [h, curve]);
    if (h <= today.h) { await db.q("INSERT INTO stat_hours (day, hour, type, n) VALUES ((now() AT TIME ZONE 'Asia/Tashkent')::date, $1, 'new_user', $2)", [h, Math.round(curve * 1.07)]); }
  }
  // payments: 353 approved (3,308,000 so'm), 10 waiting, some rejected
  const items = [['pro', 2855000, 190], ['tree', 340000, 120], ['card', 113000, 43]];
  for (const [item, sum, n] of items) {
    for (let i = 0; i < n; i++) { await db.q(`INSERT INTO pay_orders (user_id, item, amount, status, decided_at) VALUES ($1, $2, $3, 'ok', now() - ($4 || ' hours')::interval)`, [1000 + i, item + ':x', Math.round(sum / n), (i * 7) % 140]); }
  }
  for (let i = 0; i < 10; i++) { await db.q(`INSERT INTO pay_orders (user_id, item, amount, status) VALUES ($1, 'pro', 11000, 'wait')`, [5000 + i]); }
  for (let i = 0; i < 20; i++) { await db.q(`INSERT INTO pay_orders (user_id, item, amount, status) VALUES ($1, 'pro', 15000, 'no')`, [6000 + i]); }
  await db.q("INSERT INTO card_premium (user_id, stars) SELECT g, 30 FROM generate_series(1, 19) g");
  // broadcasts
  const b = (await db.q(`INSERT INTO broadcasts (admin_id, audience, texts, status, total, created_at, finished_at) VALUES
    (1, 'no_tree', '{"uz": "🎄 Archang hali yo\\u2019q!\\nDo\\u2019stlaring seni kutyapti", "en": "🎄 You don''t have a tree yet!"}', 'done', 1200, now() - interval '2 days', now() - interval '1 day'),
    (1, 'stuck', '{"uz": "Do''stlaringga archangni yubor"}', 'sending', 900, now() - interval '3 hours', NULL) RETURNING id`)).rows;
  await db.q('INSERT INTO broadcast_sends (broadcast_id, user_id, ok) SELECT $1, g, g % 9 <> 0 FROM generate_series(1, 1200) g', [b[0].id]);
  await db.q('INSERT INTO broadcast_sends (broadcast_id, user_id, ok) SELECT $1, g, g % 12 <> 0 FROM generate_series(1, 400) g', [b[1].id]);
  await db.q("INSERT INTO gmsg_sends (run, chat_id, ok, at) SELECT 2, -g, g % 5 <> 0, now() - interval '2 hours' FROM generate_series(1, 300) g");
  await db.q("INSERT INTO channels (chat_id, title) SELECT -1000000 - g, 'c' FROM generate_series(1, 40) g");
  await db.q("INSERT INTO qb_groups (chat_id, title) SELECT -2000000 - g, 'g' FROM generate_series(1, 25) g");
  await db.q("INSERT INTO ny_letters (to_id, from_id, from_name, text) SELECT g, g + 1, 'A', 'hi' FROM generate_series(1, 30) g");
  // partners: one done deal (with the 130 typo), one running
  const list = [
    { id: -100111, chat: '@satvalley', title: 'SAT VALLEY', price: 130000, limit: 10000, on: true, started: '2026-12-02T00:00:00Z', from: '2026-12-04T00:00:00Z',
      deals: [{ from: '2026-12-02T00:00:00Z', to: '2026-12-04T00:00:00Z', price: 130, limit: 1221 }] },
    { id: -100222, chat: '@ielts', title: 'IELTS with Aziz', price: 80000, limit: 20000, on: true, full: true, started: '2026-12-03T00:00:00Z' }
  ];
  await db.q("INSERT INTO settings (key, value) VALUES ('partners', $1)", [JSON.stringify(list)]);
  await db.q("INSERT INTO channel_joins (chat_id, user_id, joined_at) SELECT -100111, g, '2026-12-03T00:00:00Z' FROM generate_series(1, 1221) g");
  await db.q("INSERT INTO channel_joins (chat_id, user_id, joined_at) SELECT -100111, g, '2026-12-05T00:00:00Z' FROM generate_series(2000, 6000) g");
  await db.q("INSERT INTO channel_joins (chat_id, user_id, joined_at) SELECT -100222, g, '2026-12-04T00:00:00Z' FROM generate_series(1, 20500) g");
  const P = Partners.create({ q: db.q, tg: { call: async () => ({ ok: true }) }, botId: 1 });
  await P.load();

  const inv = Investor.create({ q: db.q, sideQuery: db.q, partners: P, pace: () => [0.69, 0.2],
    pub: () => ({ users: 3063222, web: 1300000, insta: 1218945, trees: 1310000, games: 4900000 }) });
  // the key: none yet → nothing opens; a made key opens, a wrong one doesn't
  assert.strictEqual(await inv.check('x'), false);
  const k = await inv.newKey();
  assert.ok(k.length >= 20);
  assert.strictEqual(await inv.check(k), true);
  assert.strictEqual(await inv.check(k + 'a'), false);
  assert.strictEqual(await inv.check(''), false);

  // viewers: only the ones added
  await db.q("DELETE FROM settings WHERE key='investor_ids'");
  assert.strictEqual(await inv.isViewer(1915), false);
  await inv.setViewer(1915, true);
  assert.strictEqual(await inv.isViewer('1915'), true);
  const fresh = Investor.create({ q: db.q });
  assert.strictEqual(await fresh.isViewer(1915), true, 'kept in settings');
  await inv.setViewer(1915, false);
  assert.strictEqual(await inv.isViewer(1915), false);
  // launch night: players before the day counters existed
  await db.q("INSERT INTO users (id, first_name, created_at) SELECT g, 'P', '2026-11-30T15:00:00Z' FROM generate_series(1, 7) g");
  await inv.data(); await new Promise((r) => setTimeout(r, 300));
  const d = await inv.data();
  const L = d.live, M = d.money, S = d.sent;
  assert.strictEqual(L.players.total, 3063222);
  assert.strictEqual(L.players.telegram, 3063222 - 1218945);
  assert.strictEqual(L.players.perMinute, 41);
  assert.ok(Math.abs(L.players.rate.telegram - 0.49) < 1e-9);
  assert.strictEqual(L.series[0].day, '2026-11-30', 'launch night comes from the players table');
  assert.strictEqual(L.series[0].new_user, 7);
  assert.strictEqual(L.series[0].tree_create, null);
  assert.strictEqual(L.series[1].day, '2026-12-01');
  assert.strictEqual(L.today.new_user, 123456);
  assert.strictEqual(L.yesterday.day, '2026-12-06');
  assert.ok(L.sameTime.yesterday.new_user > 0 && L.sameTime.today.new_user > 0);
  // money: cards 3,308,000; partners: SAT deal 1 at 130,000 (typo fixed) × 1,221 = 158,730, deal 2 4,001 × 130 = 520,130, IELTS capped at 20,000 × 80 = 1,600,000
  assert.strictEqual(M.buyers.orders, 353);
  assert.ok(Math.abs(M.income[0].uzs - 3308000) < 400, 'card payments');
  const sat1 = M.deals.find((x) => x.title === 'SAT VALLEY' && x.deal === 1);
  assert.strictEqual(sat1.price, 130000); assert.strictEqual(sat1.uzs, 158730);
  assert.strictEqual(M.deals.find((x) => x.title === 'IELTS with Aziz').uzs, 1600000);
  assert.strictEqual(M.income[1].uzs, 158730 + 520130 + 1600000);
  assert.strictEqual(M.buyers.waitN, 10);
  assert.strictEqual(M.buyers.stars, 570);
  assert.strictEqual(M.income.find((x) => x.label === 'Telegram ad revenue share').uzs, 90 * 12025);
  assert.strictEqual(M.profit, M.revenue - M.cost);
  assert.deepStrictEqual(M.reach, { channels: 40, groups: 25, letters: 30 });
  assert.strictEqual(S.broadcasts.length, 2);
  assert.strictEqual(S.broadcasts[1].delivered, 1200 - 133);
  assert.strictEqual(S.broadcasts[1].audience, 'Players without their own tree');
  assert.strictEqual(S.broadcasts[1].text, '🎄 You don\'t have a tree yet!');
  assert.strictEqual(S.posts[0].delivered, 240);
  // manual numbers come from settings when set
  await db.q(`INSERT INTO settings (key, value) VALUES ('investor_manual', '{"income": [{"label": "X", "usd": 10}], "costs": []}')`);
  inv._cache.money.at = 0;
  await inv.data(); // the old copy at once, the new one is being made
  await new Promise((r) => setTimeout(r, 300));
  const d2 = await inv.data();
  assert.strictEqual(d2.money.cost, 0);
  assert.ok(d2.money.income.some((x) => x.label === 'X' && x.uzs === 120250));
  if (process.env.INVESTOR_DUMP) { require('fs').writeFileSync(process.env.INVESTOR_DUMP, JSON.stringify(d)); }
  console.log('investor: ok');
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
