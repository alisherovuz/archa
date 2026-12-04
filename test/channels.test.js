// Trees in channels against a real Postgres (the app's own schema) and a pretend Telegram:
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/channels.test.js
// Skipped when there is no DATABASE_URL.
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create } = require('../src/channels.js');

const OWNER = 5001, FRIEND = 5002, STRANGER = 5003, ADMIN = 1, CH = -1009990001111, BIGCH = -1009990002222;
function world() {
  const w = { t: Date.parse('2026-12-04T05:00:00Z'), calls: [], stats: {}, members: new Map(), admins: new Map(), drawFails: false, editReply: null, nextMsg: 100 };
  w.tg = {
    call: async (method, body) => {
      w.calls.push({ method, body });
      if (method === 'getChatMemberCount') { return { ok: true, result: w.members.get(body.chat_id) || 120 }; }
      if (method === 'getChatMember') { return { ok: true, result: { status: (w.admins.get(body.chat_id) || new Set()).has(body.user_id) ? 'administrator' : 'member' } }; }
      if (method === 'sendMessage') { return { ok: true, result: { message_id: ++w.nextMsg } }; }
      if (method === 'editMessageCaption' || method === 'editMessageText') { return w.editReply || { ok: true, result: {} }; }
      if (method === 'deleteMessage') { return { ok: true, result: true }; }
      return { ok: true, result: {} };
    },
    sendPhotoTo: async (chat, photo, opts) => { w.calls.push({ method: 'sendPhoto', body: Object.assign({ chat_id: chat, photo: typeof photo === 'string' ? photo : 'BUFFER' }, opts) }); return { ok: true, result: { message_id: ++w.nextMsg, photo: [{ file_id: 'small' }, { file_id: 'BIGFILE' }] } }; }
  };
  w.make = () => create({ q: db.q, tg: w.tg, stat: (k) => { w.stats[k] = (w.stats[k] || 0) + 1; }, admins: new Set([String(ADMIN)]), now: () => w.t,
    botName: 'archa_ai', appUrl: 'https://archa.site', deepLink: (p) => `https://t.me/archa_ai/app?startapp=${p}`,
    draw: async () => { if (w.drawFails) { throw new Error('no canvas'); } return Buffer.from('jpg'); }, qbCmd: () => '/qorbobo@archa_ai', nudges: false });
  w.of = (method) => w.calls.filter((c) => c.method === method);
  w.dm = (uid) => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === uid);
  return w;
}
const added = (chat, from, rights, extra) => ({ chat: Object.assign({ id: chat, type: 'channel', title: 'Mening kanalim' }, extra || {}), from: { id: from, first_name: 'Ali', language_code: 'uz' },
  new_chat_member: Object.assign({ status: 'administrator', can_post_messages: true, can_edit_messages: true, can_invite_users: false }, rights || {}) });

async function reset() {
  await db.migrate();
  await db.q('TRUNCATE channels, channel_posts, channel_plays, ch_nudges, plays, trees, users, stat_days RESTART IDENTITY CASCADE');
  for (const [id, n] of [[OWNER, 'Nurbek'], [FRIEND, 'Aziz'], [STRANGER, 'Malika'], [ADMIN, 'Admin'], [5004, 'Jasur']]) { await db.q("INSERT INTO users (id, first_name, lang, can_notify) VALUES ($1,$2,'uz',TRUE)", [id, n]); }
  await db.q(`INSERT INTO trees (code, owner_id, owner_name, lang, questions) VALUES ('Tree1234', $1, 'Nurbek Ahmadjonov', 'uz', '[]')`, [OWNER]);
}
const play = async (uid, name, score) => db.q(`INSERT INTO plays (tree_id, user_id, name, score, finished_at) VALUES (1,$1,$2,$3, now())
  ON CONFLICT (tree_id, user_id) DO UPDATE SET score=EXCLUDED.score, finished_at=now()`, [uid, name, score]);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('from the app: the bot lands in the channel and the tree is posted at once, with the picture, the top 10 and the two buttons', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  C.intent(OWNER);
  assert.ok(C.hasIntent(OWNER));
  await C.onBotMember(added(CH, OWNER));
  const ph = w.of('sendPhoto');
  assert.strictEqual(ph.length, 1);
  assert.strictEqual(ph[0].body.chat_id, CH);
  assert.match(ph[0].body.caption, /meni qanchalik yaxshi bilasizlar/);
  assert.match(ph[0].body.caption, /birinchi bo'ling/);
  const kb = ph[0].body.reply_markup.inline_keyboard;
  assert.strictEqual(kb[0][0].url, 'https://t.me/archa_ai/app?startapp=Tree1234_k1');
  assert.strictEqual(kb[1][0].url, 'https://t.me/archa_ai/app?startapp=ch_1');
  const dm = w.dm(OWNER);
  assert.strictEqual(dm.length, 1); assert.match(dm[0].body.text, /joyladim ✅/);
  assert.match(dm[0].body.reply_markup.inline_keyboard[0][0].url, /^https:\/\/t\.me\/c\/9990001111\/\d+$/);
  assert.ok(!C.hasIntent(OWNER), 'the intent is used once');
  const row = (await db.q('SELECT * FROM channels')).rows[0];
  assert.strictEqual(Number(row.added_by), OWNER); assert.strictEqual(row.can_post, true); assert.strictEqual(Number(row.posts), 1);
  assert.strictEqual(w.stats.ch_add, 1); assert.strictEqual(w.stats.ch_post, 1);
  assert.strictEqual(w.of('sendMessage').filter((c) => c.body.chat_id === ADMIN).length, 0, 'a small channel does not ping the admins');
});

test('added by hand: the owner is asked, with a post button; only a channel admin can post, and a double tap posts once', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  await C.onBotMember(added(CH, OWNER));
  await C.onBotMember(added(CH, OWNER)); // Telegram sends two updates for one change
  const dm = w.dm(OWNER);
  assert.strictEqual(dm.length, 1, 'asked once');
  assert.match(dm[0].body.text, /joylaymi/); assert.match(dm[0].body.text, /qorbobo@archa_ai/);
  assert.strictEqual(dm[0].body.reply_markup.inline_keyboard[0][0].callback_data, 'kp:p:1');
  assert.strictEqual(w.of('sendPhoto').length, 0, 'nothing posted without a yes');
  // not an admin of that channel (yet)
  await C.onCallback({ id: 'a', data: 'kp:p:1', from: { id: OWNER }, message: { message_id: 7 } });
  assert.match(w.of('answerCallbackQuery').pop().body.text, /admin emassan/);
  w.admins.set(CH, new Set([OWNER]));
  await C.onCallback({ id: 'b', data: 'kp:p:1', from: { id: OWNER }, message: { message_id: 7 } });
  await C.onCallback({ id: 'c', data: 'kp:p:1', from: { id: OWNER }, message: { message_id: 7 } });
  assert.strictEqual(w.of('sendPhoto').length, 1);
  assert.match(w.of('answerCallbackQuery').pop().body.text, /biroz kut/);
  assert.match(w.of('editMessageText').pop().body.text, /joyladim/);
});

test('no right to post: the owner is told which right to turn on; turning it on later brings the question', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  await C.onBotMember(added(CH, OWNER, { can_post_messages: false }));
  assert.match(w.dm(OWNER)[0].body.text, /xabar yuborish/);
  w.t += 3 * 60000;
  await C.onBotMember(added(CH, OWNER));
  assert.match(w.dm(OWNER)[1].body.text, /joylaymi/);
});

test('no tree yet: the owner gets a button that opens the app to make one', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  await C.onBotMember(added(CH, FRIEND));
  const m = w.dm(FRIEND)[0];
  assert.match(m.body.text, /avval archang/);
  assert.strictEqual(m.body.reply_markup.inline_keyboard[0][0].web_app.url, 'https://archa.site/?make=1');
  await C.onCallback({ id: 'x', data: 'kp:p:1', from: { id: FRIEND } });
  assert.match(w.of('answerCallbackQuery').pop().body.text, /avval archangni yasa/);
});

test('a big channel pings the admins once, with the partner command when the bot may invite', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  w.members.set(BIGCH, 25400);
  await C.onBotMember(added(BIGCH, OWNER, { can_invite_users: true }, { username: 'bigone', title: 'Katta kanal' }));
  await C.onBotMember(added(BIGCH, OWNER, { can_invite_users: true }, { username: 'bigone', title: 'Katta kanal' }));
  const pings = w.of('sendMessage').filter((c) => c.body.chat_id === ADMIN);
  assert.strictEqual(pings.length, 1);
  assert.match(pings[0].body.text, /25,400 subscribers/); assert.match(pings[0].body.text, /\/partner -1009990002222/);
});

test('players from the post fill its top 10; someone who played from a private link never shows there', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  C.intent(OWNER); await C.onBotMember(added(CH, OWNER));
  const p = C.parse('Tree1234_k1');
  assert.deepStrictEqual(p, { code: 'Tree1234', cid: 1 });
  assert.deepStrictEqual(C.parse('ch_1'), { code: null, cid: 1 });
  assert.strictEqual(C.parse('Tree1234'), null); assert.strictEqual(C.parse('k123'), null);
  C.arrive(FRIEND, 1, true); C.arrive(5004, 1, false);
  await C.playStarted(1, FRIEND, 1); await C.playStarted(1, FRIEND, 1); await C.playStarted(1, 5004, 1);
  await play(FRIEND, 'Aziz', 9); await play(5004, 'Jasur <3', 6); await play(STRANGER, 'Malika', 10); // Malika came from a private link
  C.playFinished(1);
  await C.tick();
  const e = w.of('editMessageCaption');
  assert.strictEqual(e.length, 1);
  assert.match(e[0].body.caption, /🥇 Aziz · 9\/10\n🥈 Jasur &lt;3 · 6\/10/);
  assert.doesNotMatch(e[0].body.caption, /Malika/);
  assert.match(e[0].body.caption, /👥 2 kishi o'ynadi/);
  // the next finish within a minute waits for its turn; an unchanged board is not edited at all
  C.playFinished(1); await C.tick();
  assert.strictEqual(w.of('editMessageCaption').length, 1);
  w.t += 61000; await C.tick();
  assert.strictEqual(w.of('editMessageCaption').length, 1, 'same text: no edit');
  const ch = (await db.q('SELECT opens, new_users, plays FROM channels')).rows[0];
  assert.deepStrictEqual([ch.opens, ch.new_users, ch.plays].map(Number), [2, 1, 2]);
  C.treeMade(FRIEND); C.treeMade(5004); await C.tick();
  assert.strictEqual(Number((await db.q('SELECT trees FROM channels')).rows[0].trees), 1, 'only the new player who came from the post');
});

test('a post the channel deleted stops being edited; the bot leaving the channel ends all its posts', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  C.intent(OWNER); await C.onBotMember(added(CH, OWNER));
  await C.playStarted(1, FRIEND, 1); await play(FRIEND, 'Aziz', 9);
  w.editReply = { ok: false, description: 'Bad Request: message to edit not found' };
  C.playFinished(1); await C.tick();
  assert.strictEqual(C._state().posts.size, 0);
  assert.strictEqual((await db.q('SELECT dead FROM channel_posts')).rows[0].dead, true);
  // post again, then the bot is removed
  w.editReply = null; w.t += 11 * 60000; w.admins.set(CH, new Set([OWNER]));
  await C.onCallback({ id: 'b', data: 'kp:p:1', from: { id: OWNER } });
  assert.strictEqual(C._state().posts.size, 1);
  await C.onBotMember({ chat: { id: CH, type: 'channel' }, from: { id: OWNER }, new_chat_member: { status: 'left' } });
  assert.strictEqual(C._state().posts.size, 0);
  assert.ok((await db.q('SELECT gone_at FROM channels')).rows[0].gone_at);
  assert.strictEqual(C.mine(OWNER).channels.length, 0);
});

test('the delete button removes the post from the channel', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  C.intent(OWNER); await C.onBotMember(added(CH, OWNER));
  const del = w.dm(OWNER)[0].body.reply_markup.inline_keyboard[0][1].callback_data;
  assert.match(del, /^kp:d:\d+$/);
  await C.onCallback({ id: 'd', data: del, from: { id: STRANGER } });
  assert.match(w.of('answerCallbackQuery').pop().body.text, /admin emassan/);
  await C.onCallback({ id: 'd', data: del, from: { id: OWNER }, message: { message_id: 3 } });
  assert.strictEqual(w.of('deleteMessage').length, 1);
  assert.strictEqual(C._state().posts.size, 0);
});

test('without a picture (drawing failed) the same post goes out as text, with the owner name on top', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  w.drawFails = true;
  C.intent(OWNER); await C.onBotMember(added(CH, OWNER));
  const m = w.of('sendMessage').find((c) => c.body.chat_id === CH);
  assert.ok(m); assert.match(m.body.text, /^🎄 <b>Nurbek Ahmadjonov<\/b>/);
  await C.playStarted(1, FRIEND, 1); await play(FRIEND, 'Aziz', 9); C.playFinished(1); await C.tick();
  assert.strictEqual(w.of('editMessageText').length, 1, 'a text post is edited as text');
});

test('the app: my channels, posting from the list, and everything survives a restart', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  await C.onBotMember(added(CH, OWNER));
  const mine = C.mine(OWNER);
  assert.deepStrictEqual(mine.channels, [{ id: 1, title: 'Mening kanalim', can: true, posted: false }]);
  assert.strictEqual(mine.add, 'https://t.me/archa_ai?startchannel&admin=post_messages+edit_messages+delete_messages');
  assert.deepStrictEqual(C.mine(FRIEND).channels, []);
  assert.deepStrictEqual(await C.postFromApp(FRIEND, 1), { ok: false, why: 'gone' }, 'not theirs');
  assert.strictEqual((await C.postFromApp(OWNER, 1)).why, 'admin');
  w.admins.set(CH, new Set([OWNER]));
  const r = await C.postFromApp(OWNER, 1);
  assert.strictEqual(r.ok, true); assert.strictEqual(r.title, 'Mening kanalim');
  // a repost of the same tree uses Telegram's copy of the picture
  w.t += 11 * 60000; await C.postFromApp(OWNER, 1);
  assert.strictEqual(w.of('sendPhoto').pop().body.photo, 'BIGFILE');
  const C2 = w.make(); await C2.load();
  assert.strictEqual(C2._state().posts.size, 2); assert.strictEqual(C2.mine(OWNER).channels[0].posted, true);
  await C2.playStarted(1, FRIEND, 1); await play(FRIEND, 'Aziz', 9); C2.playFinished(1); await C2.tick();
  assert.strictEqual(w.of('editMessageCaption').length, 2, 'both posts of the tree are updated after a restart');
});

test('the nudge at the third friend: their own post as a picture, one button; once ever; adding the bot within 3 hours posts at once', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  const tree = (await db.q('SELECT * FROM trees WHERE id=1')).rows[0];
  await C.nudgeOne({ uid: OWNER, tree });
  const ph = w.of('sendPhoto').filter((c) => c.body.chat_id === OWNER);
  assert.strictEqual(ph.length, 1);
  assert.match(ph[0].body.caption, /kanalingda shunaqa chiqadi/); assert.match(ph[0].body.caption, /3 kishi o'ynab bo'ldi/);
  assert.strictEqual(ph[0].body.reply_markup.inline_keyboard[0][0].url, 'https://t.me/archa_ai?startchannel&admin=post_messages+edit_messages+delete_messages');
  assert.strictEqual(w.stats.ch_nudge, 1);
  await C.nudgeOne({ uid: OWNER, tree });
  assert.strictEqual(w.of('sendPhoto').filter((c) => c.body.chat_id === OWNER).length, 1, 'once ever');
  // two hours later they add the bot: posted straight away
  w.t += 2 * 3600000;
  await C.onBotMember(added(CH, OWNER));
  assert.strictEqual(w.of('sendPhoto').filter((c) => c.body.chat_id === CH).length, 1);
  assert.match(w.dm(OWNER).pop().body.text, /joyladim/);
  assert.strictEqual(w.stats.ch_nudge_post, 1);
  // someone who already has the bot in a channel, a website owner, or someone who never started the bot: no nudge
  await db.q("INSERT INTO trees (code, owner_id, owner_name, lang, questions) VALUES ('Tree5678', $1, 'Aziz', 'uz', '[]')", [FRIEND]);
  await db.q('UPDATE users SET can_notify=FALSE WHERE id=$1', [FRIEND]);
  await C.nudgeOne({ uid: FRIEND, tree: { owner_id: FRIEND, owner_name: 'Aziz', lang: 'uz', code: 'Tree5678' } });
  C.nudge({ owner_id: -77, owner_name: 'Web', lang: 'uz' });
  await C.nudgeOne({ uid: OWNER, tree });
  assert.strictEqual(w.stats.ch_nudge, 1);
});

test('/channels: counts and the channels that bring the most, with the partner command', async () => {
  await reset(); const w = world(), C = w.make(); await C.load();
  w.members.set(BIGCH, 25400);
  await C.onBotMember(added(BIGCH, OWNER, { can_invite_users: true }, { username: 'bigone', title: 'Katta kanal' }));
  C.intent(OWNER); await C.onBotMember(added(CH, OWNER));
  C.arrive(FRIEND, 2, true); await C.playStarted(1, FRIEND, 2);
  await C.command({ chat: { id: ADMIN } });
  const text = w.of('sendMessage').pop().body.text;
  assert.match(text, /the bot is admin in 2/); assert.match(text, /1 have a tree posted/);
  assert.match(text, /Bringing the most players<\/b>\n1\. «Mening kanalim» · 120 subs · 1 new · 1 played/);
  assert.match(text, /Biggest<\/b>\n1\. «Katta kanal» @bigone · 25,400 subs/);
  assert.match(text, /<code>\/partner -1009990002222 70000 limit 20000<\/code>/);
});

(async () => {
  let ok = 0;
  for (const [name, fn] of tests) {
    try { await fn(); ok++; console.log('  ok ', name); } catch (e) { console.log('  FAIL', name); console.log(e); process.exitCode = 1; }
  }
  console.log(`\n${ok === tests.length ? 'all ' + ok + ' passed' : ok + ' of ' + tests.length + ' passed'}`);
  await db.pool.end();
})();
