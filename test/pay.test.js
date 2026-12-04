// Paying by card against a real Postgres (the app's own schema) and a pretend Telegram:
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/pay.test.js
// Skipped when there is no DATABASE_URL.
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create, bankOf } = require('../src/pay.js');

const ADMIN = 1, OTHER_ADMIN = 2, BUYER = 7001, CHEAT = 7002, FRIENDLY = 7003;
const IMG = 'data:image/jpeg;base64,' + Buffer.alloc(5000, 7).toString('base64');

function world() {
  const w = { calls: [], logs: [], friends: new Map(), nextMsg: 500 };
  w.tg = {
    call: async (method, body) => { w.calls.push({ method, body }); return { ok: true, result: { message_id: ++w.nextMsg } }; },
    sendPhotoTo: async (chat, photo, opts) => {
      w.calls.push({ method: 'sendPhoto', body: Object.assign({ chat_id: chat, photo: typeof photo === 'string' ? photo : 'BUFFER' }, opts) });
      return { ok: true, result: { message_id: ++w.nextMsg, photo: [{ file_id: 'small' }, { file_id: 'PHOTO' + w.nextMsg }] } };
    }
  };
  w.pay = create({ q: db.q, tg: w.tg, adminIds: new Set([String(ADMIN), String(OTHER_ADMIN)]), appUrl: 'https://archa.site',
    inviteLink: (id) => 'https://t.me/archa_ai?start=c' + id, friends: async (id) => w.friends.get(id) || 0, log: (u, type, tree, data) => w.logs.push({ u: u.id, type, data }) });
  w.of = (m) => w.calls.filter((c) => c.method === m);
  w.dm = (uid) => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === uid);
  w.cmd = (text, from = ADMIN) => w.pay.command({ text, chat: { id: from }, from: { id: from, first_name: 'Nurbek' } });
  w.tap = (data, from = ADMIN) => w.pay.onCallback({ id: 'cb' + Math.random(), data, from: { id: from, first_name: from === ADMIN ? 'Nurbek' : 'Ali' } });
  return w;
}

(async () => {
  await db.migrate();
  await db.q('TRUNCATE pay_orders, pay_owned, tree_skins, card_premium, users RESTART IDENTITY CASCADE');
  await db.q("DELETE FROM settings WHERE key='pay'");
  for (const [id, lang] of [[BUYER, 'uz'], [CHEAT, 'ru'], [FRIENDLY, 'en']]) { await db.q('INSERT INTO users (id, first_name, lang) VALUES ($1,$2,$3)', [id, 'U' + id, lang]); }
  let n = 0;
  const ok = (name) => { n++; console.log('✓', name); };

  assert.strictEqual(bankOf('8600123412341234'), 'UZCARD'); assert.strictEqual(bankOf('9860123412341234'), 'HUMO'); assert.strictEqual(bankOf('5614682115914998'), 'UZCARD');
  ok('the card picture knows Uzcard and Humo by their first digits');

  let w = world();
  await w.pay.start();
  let s = await w.pay.state(BUYER);
  assert(!s.on && !s.card && s.owned.card === false && s.owned.tree === false, 'off until a card is set');
  await assert.rejects(w.pay.receipt({ id: BUYER, name: 'Ali' }, { item: 'pro', img: IMG }), /off/);
  ok('with no card set, there is only the invite-friends way');

  await w.cmd('/pay card 8600 1234 5678 9012 Test Person');
  s = await w.pay.state(BUYER);
  assert(s.on && s.card.number === '8600123456789012' && s.card.name === 'TEST PERSON' && s.card.bank === 'UZCARD');
  assert.deepStrictEqual(s.prices, { card: 5000, tree: 5000, pro: 7000 });
  await w.cmd('/pay price pro 8000');
  assert.strictEqual((await w.pay.state(BUYER)).prices.pro, 8000);
  await w.cmd('/pay price pro 7000');
  // saved: a new server (after a deploy) reads the same card and prices
  const w2 = world(); await w2.pay.start();
  assert.strictEqual((await w2.pay.state(BUYER)).card.number, '8600123456789012');
  ok('/pay card and /pay price set it from the bot, and it survives a restart');

  const r = await w.pay.receipt({ id: BUYER, name: 'Ali', username: 'ali' }, { item: 'pro', img: IMG, hash: 'aaaabbbbccccdddd' });
  assert(r.ok && r.wait.item === 'pro');
  const ph = w.of('sendPhoto');
  assert.strictEqual(ph.length, 1, 'only to the admin who set the card');
  assert.strictEqual(ph[0].body.chat_id, String(ADMIN));
  assert(/#1<\/b> · Everything · <b>7 000 so'm<\/b>/.test(ph[0].body.caption) && /@ali/.test(ph[0].body.caption), ph[0].body.caption);
  assert.deepStrictEqual(ph[0].body.reply_markup.inline_keyboard[0].map((b) => b.callback_data), ['po:y:1', 'po:n:1']);
  assert(w.dm(BUYER).some((c) => /Chek keldi/.test(c.body.text)), 'the buyer is told where the answer comes, in their language');
  s = await w.pay.state(BUYER);
  assert(s.wait && s.wait.item === 'pro' && !s.owned.tree);
  ok('a receipt goes to the admin as a photo with ✅ / ❌, the buyer sees "waiting"');

  // ✅: owns everything, gets a message with the right buttons, admin's buttons go away
  await w.tap('po:y:1');
  s = await w.pay.state(BUYER);
  assert(s.owned.card && s.owned.tree && !s.wait);
  const msg = w.dm(BUYER).pop();
  assert(/tasdiqlandi/.test(msg.body.text) && /Hammasi birga/.test(msg.body.text));
  const btns = msg.body.reply_markup.inline_keyboard.map((r) => r[0]);
  assert(btns[0].callback_data === 'cpay' && /pay=skin/.test(btns[1].web_app.url), 'card maker and tree styles buttons');
  assert(w.of('editMessageReplyMarkup').length === 1);
  assert(await w.pay.has(BUYER, 'card'), 'premium cards open for the card maker too');
  // a second admin tapping later changes nothing
  const before = w.dm(BUYER).length;
  await w.tap('po:n:1', OTHER_ADMIN);
  assert.strictEqual(w.dm(BUYER).length, before);
  assert((await w.pay.state(BUYER)).owned.tree);
  ok('✅ opens everything bought, says so in the bot, and a late ❌ from another admin does nothing');

  // a stranger can't press the buttons
  await w.pay.receipt({ id: CHEAT, name: 'Cheat' }, { item: 'tree', img: IMG, hash: 'aaaabbbbccccdddd' });
  const cap = w.of('sendPhoto').pop().body.caption;
  assert(/same picture came from someone else before \(#1\)/.test(cap), 'a reused screenshot is flagged: ' + cap);
  await w.tap('po:y:2', CHEAT);
  assert(!(await w.pay.state(CHEAT)).owned.tree, 'only admins decide');
  ok('the same screenshot from someone else is flagged, and only admins can approve');

  // a second receipt replaces the waiting one
  await w.pay.receipt({ id: CHEAT, name: 'Cheat' }, { item: 'tree', img: IMG, hash: '1111222233334444' });
  const st = (await db.q('SELECT id, status FROM pay_orders WHERE user_id=$1 ORDER BY id', [CHEAT])).rows.map((x) => x.status);
  assert.deepStrictEqual(st, ['old', 'wait']);
  assert(w.dm(String(ADMIN)).some((c) => /Replaced by #3/.test(c.body.text)) || w.calls.some((c) => c.method === 'sendMessage' && /Replaced by #3/.test(c.body.text)));
  // ❌: told kindly in Russian with a button to send again
  await w.tap('po:n:3');
  const no = w.dm(CHEAT).pop();
  assert(/Не получилось подтвердить/.test(no.body.text) && /pay=tree/.test(no.body.reply_markup.inline_keyboard[0][0].web_app.url));
  s = await w.pay.state(CHEAT);
  assert(!s.owned.tree && !s.wait);
  await w.pay.receipt({ id: CHEAT, name: 'Cheat' }, { item: 'card', img: IMG, hash: '9999222233334444' });
  assert(/1 earlier receipt\(s\) rejected/.test(w.of('sendPhoto').pop().body.caption));
  ok('a new receipt replaces the waiting one; ❌ says so in their language and earlier rejections show next time');

  // too many receipts in an hour
  for (let i = 0; i < 3; i++) { await w.pay.receipt({ id: CHEAT, name: 'Cheat' }, { item: 'card', img: IMG }); }
  await assert.rejects(w.pay.receipt({ id: CHEAT, name: 'Cheat' }, { item: 'card', img: IMG }), /too many/);
  await assert.rejects(w.pay.receipt({ id: FRIENDLY, name: 'F' }, { item: 'card', img: 'data:image/jpeg;base64,AAAA' }), /bad picture/);
  await assert.rejects(w.pay.receipt({ id: FRIENDLY, name: 'F' }, { item: 'gold', img: IMG }), /bad item/);
  ok('at most 6 receipts an hour each, and no tiny or unknown uploads');

  // friends: 5 opens both, free
  w.friends.set(FRIENDLY, 4);
  s = await w.pay.state(FRIENDLY);
  assert(!s.owned.card && !s.owned.tree && s.friends === 4 && s.need.tree === 5 && /start=c7003/.test(s.link));
  await assert.rejects(w.pay.setSkin(FRIENDLY, 3), /locked/);
  w.friends.set(FRIENDLY, 5);
  s = await w.pay.state(FRIENDLY);
  assert(s.owned.card && s.owned.tree);
  await w.pay.setSkin(FRIENDLY, 3);
  assert.strictEqual(w.pay.skinOf(FRIENDLY), 3);
  ok('5 friends open both for free; a style is locked before that');

  // styles: classic is free, the map is what tree views read, a new server picks them up
  await w.pay.setSkin(BUYER, 1);
  await w.pay.setSkin(CHEAT, 0);
  assert.strictEqual(w.pay.skinOf(BUYER), 1);
  await assert.rejects(w.pay.setSkin(BUYER, 9), /bad style/);
  const w3 = world(); await w3.pay.start();
  assert.strictEqual(w3.pay.skinOf(BUYER), 1); assert.strictEqual(w3.pay.skinOf(FRIENDLY), 3); assert.strictEqual(w3.pay.skinOf(CHEAT), 0);
  await w.pay.setSkin(BUYER, 0);
  await db.q("UPDATE tree_skins SET at = now() + interval '1 second' WHERE user_id=$1", [BUYER]);
  await w3.pay.load();
  assert.strictEqual(w3.pay.skinOf(BUYER), 0, 'a change made on the other server is read');
  ok('tree styles: saved, read on every tree view from memory, and changes on another server come through');

  // a Stars buyer from before keeps premium cards
  await db.q("INSERT INTO card_premium (user_id, stars) VALUES ($1, 30)", [FRIENDLY + 100]);
  assert(await w.pay.has(FRIENDLY + 100, 'card') && !(await w.pay.has(FRIENDLY + 100, 'tree')));
  ok('people who bought with Stars before keep their premium cards');

  // /pay: the numbers, and waiting receipts again
  await w.cmd('/pay');
  const sum = w.dm(ADMIN).pop().body.text;
  assert(/Waiting: <b>1<\/b>/.test(sum) && /1 approved · 7 000 so'm/.test(sum), sum);
  const sent = w.of('sendPhoto').length;
  await w.cmd('/pay waiting');
  assert.strictEqual(w.of('sendPhoto').length, sent + 1);
  assert(/^PHOTO/.test(w.of('sendPhoto').pop().body.photo), 'sent again by Telegram file id, nothing stored here');
  await w.cmd('/pay off');
  assert(!(await w.pay.state(BUYER)).on);
  ok('/pay shows today and all time, /pay waiting sends them again, /pay off hides it');

  console.log(`\n${n} passed`);
  await db.pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
