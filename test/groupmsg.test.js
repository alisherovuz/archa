// The message to groups and channels, against a real Postgres (the app's schema) and a pretend Telegram:
//   DATABASE_URL=postgres://archa:archa@localhost/archa_test node test/groupmsg.test.js
'use strict';
const assert = require('assert');
if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
process.env.PG_POOL_GROW_MS = '1';
const db = require('../src/db.js');
const { create } = require('../src/groupmsg.js');

const ADMIN = 1;
function world() {
  const w = { t: Date.parse('2026-12-04T05:00:00Z'), calls: [], stats: {}, told: [], reached: false, busy: false, reply: () => null, slept: 0 };
  w.tg = { call: async (method, body) => { w.calls.push({ method, body }); const r = w.reply(body); return r || { ok: true, result: { message_id: 1 } }; } };
  w.make = () => create({ q: db.q, tg: w.tg, stat: (k) => { w.stats[k] = (w.stats[k] || 0) + 1; }, now: () => w.t, sleep: async (ms) => { w.slept += ms; w.t += ms; },
    deepLink: (p) => `https://t.me/archa_ai/app?startapp=${p}`, reached: () => w.reached, busy: () => w.busy, rate: 3, resumeMs: 0, watch: false, tell: async (x) => { w.told.push(x); } });
  w.sends = () => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id !== ADMIN);
  w.admin = () => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === ADMIN).map((c) => c.body.text);
  return w;
}
const cmd = (G, arg) => G.command({ chat: { id: ADMIN } }, arg);
const until = async (G) => { for (let i = 0; i < 200 && G._state().running; i++) { await new Promise((r) => setTimeout(r, 5)); } };

async function reset() {
  await db.migrate();
  await db.q("TRUNCATE channels, channel_posts, channel_plays, plays, trees, users, qb_groups, qb_games, gmsg_sends RESTART IDENTITY CASCADE");
  await db.q("DELETE FROM settings WHERE key IN ('gmsg_run', 'gmsg_text')");
  // groups: two with the daily question, three without (one quiet for a week), one that is really a channel game
  const g = [[-1001, 'uz', true, '1 hour'], [-1002, 'ru', true, '3 hours'], [-1003, 'uz', false, '10 minutes'], [-1004, 'en', false, '2 days'], [-1005, 'uz', false, '7 days'], [-1009, 'uz', false, '1 hour']];
  for (const [id, lang, daily, ago] of g) { await db.q(`INSERT INTO qb_groups (chat_id, title, lang, daily, updated_at) VALUES ($1, 'G', $2, $3, now() - $4::interval)`, [id, lang, daily, ago]); }
  await db.q(`INSERT INTO qb_games (id, chat_id, status, state) VALUES ('chgame', -1009, 'done', '{"ch": true}')`);
  await db.q("INSERT INTO users (id, first_name, lang) VALUES (5001, 'Nurbek', 'uz')");
  await db.q("INSERT INTO trees (code, owner_id, owner_name, lang, questions) VALUES ('Tree1234', 5001, 'Nurbek <3', 'uz', '[]')");
  await db.q("INSERT INTO channels (chat_id, title, added_by, can_post, members) VALUES (-2001, 'Kanal', 5001, TRUE, 300), (-2002, 'Bo''sh', 5001, TRUE, 50), (-2003, 'Huquqsiz', 5001, FALSE, 900)");
  await db.q("INSERT INTO channel_posts (channel_id, chat_id, msg_id, tree_id, lang) VALUES (1, -2001, 7, 1, 'uz')");
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('go: every group once, daily-question groups first, then the most recent; then channels with their owner\'s tree', async () => {
  await reset(); const w = world(), G = w.make(); await G.load();
  await cmd(G, 'go'); await until(G);
  const order = w.sends().map((c) => c.body.chat_id);
  assert.deepStrictEqual(order, [-1001, -1002, -1003, -1004, -1005, -2001, -2002], 'the channel game and the channel without the right to post are skipped');
  const g1 = w.sends()[0].body, g2 = w.sends()[1].body;
  assert.match(g1.text, /90 ta yangi savol/); assert.match(g2.text, /90 новых вопросов/);
  assert.strictEqual(g1.disable_notification, true, 'arrives silently');
  assert.strictEqual(g1.reply_markup.inline_keyboard[0][0].callback_data, 'qb|gm_uz|E|go');
  assert.strictEqual(g2.reply_markup.inline_keyboard[0][0].callback_data, 'qb|gm_ru|E|go');
  assert.strictEqual(g1.reply_markup.inline_keyboard[1][0].url, 'https://t.me/archa_ai/app?startapp=g_m');
  const c1 = w.sends()[5].body, c2 = w.sends()[6].body;
  assert.match(c1.text, /<b>Nurbek &lt;3<\/b>ning archasi bor/); assert.strictEqual(c1.disable_notification, true);
  assert.strictEqual(c1.reply_markup.inline_keyboard[0][0].url, 'https://t.me/archa_ai/app?startapp=Tree1234_k1');
  assert.strictEqual(c1.reply_markup.inline_keyboard[1][0].url, 'https://t.me/archa_ai/app?startapp=ch_1');
  assert.match(c2.text, /o'z archangizni yasang/); assert.strictEqual(c2.reply_markup.inline_keyboard.length, 1);
  assert.match(w.told[0], /7 chats got it/);
  assert.strictEqual(w.stats.gmsg_group, 5); assert.strictEqual(w.stats.gmsg_channel, 2);
  // go again soon: refused; "go again": a new run to everyone
  await cmd(G, 'go');
  assert.match(w.admin().pop(), /less than 6 hours ago/);
  assert.strictEqual(w.sends().length, 7);
});

test('after 3 million the text says so; own words replace the text and keep the buttons', async () => {
  await reset(); const w = world(), G = w.make(); await G.load();
  w.reached = true;
  assert.match(G.groupMessage('uz').text, /90 ta yangi savol/);
  assert.match(G.groupMessage('en').text, /90 new questions/);
  await cmd(G, 'text bugun hammaga <b>rahmat</b> ;)');
  const m = G.groupMessage('ru');
  assert.strictEqual(m.text, 'bugun hammaga &lt;b&gt;rahmat&lt;/b&gt; ;)');
  assert.strictEqual(m.reply_markup.inline_keyboard[0][0].text, '🎅 начать игру');
  const G2 = w.make(); await G2.load();
  assert.strictEqual(G2._state().custom, 'bugun hammaga <b>rahmat</b> ;)', 'kept across a restart');
  await cmd(G2, 'text off');
  assert.match(G2.groupMessage('uz').text, /yangi savol/);
});

test('a group that removed the bot is marked and skipped next time; a group that became a supergroup gets it at its new id', async () => {
  await reset(); const w = world();
  w.reply = (b) => (b.chat_id === -1003 ? { ok: false, description: 'Forbidden: bot was kicked from the group chat' }
    : b.chat_id === -1004 ? { ok: false, description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1004444 } } : null);
  const G = w.make(); await G.load();
  await cmd(G, 'go groups'); await until(G);
  assert.deepStrictEqual(w.sends().map((c) => c.body.chat_id).sort((a, b) => a - b), [-1004444, -1005, -1004, -1003, -1002, -1001]);
  const gone = (await db.q('SELECT chat_id FROM qb_groups WHERE gone_at IS NOT NULL ORDER BY chat_id')).rows.map((r) => Number(r.chat_id));
  assert.deepStrictEqual(gone, [-1004, -1003]);
  const st = G._state().run;
  assert.deepStrictEqual([st.sent, st.fail, st.gone], [4, 1, 1]);
  assert.match(w.told[0], /4 chats got it · 1 could not \(1 removed the bot/);
  w.t += 7 * 3600000; await cmd(G, 'go groups'); await until(G);
  assert.ok(!w.sends().slice(6).some((c) => c.body.chat_id === -1003), 'the group that kicked the bot is not messaged again');
});

test('Telegram says slow down: wait that long and send the same chats again, nobody lost or doubled', async () => {
  await reset(); const w = world();
  let once = true;
  w.reply = (b) => { if (b.chat_id === -1002 && once) { once = false; return { ok: false, error_code: 429, parameters: { retry_after: 7 } }; } return null; };
  const G = w.make(); await G.load();
  await cmd(G, 'go groups'); await until(G);
  const ids = w.sends().map((c) => c.body.chat_id);
  assert.strictEqual(ids.filter((x) => x === -1002).length, 2, 'asked twice, delivered once');
  assert.strictEqual(G._state().run.sent, 5);
  assert.ok(w.slept >= 7000);
});

test('one chat limited for an hour is skipped, not waited for', async () => {
  await reset(); const w = world();
  w.reply = (b) => (b.chat_id === -1002 ? { ok: false, error_code: 429, description: 'Too Many Requests: retry after 2892', parameters: { retry_after: 2892 } } : null);
  const G = w.make(); await G.load();
  await cmd(G, 'go groups'); await until(G);
  assert.strictEqual(G._state().run.done, true);
  assert.ok(w.slept < 60000, 'no long pause: ' + w.slept);
  assert.strictEqual(G._state().run.sent, 4); assert.strictEqual(G._state().run.limited, 1);
  assert.strictEqual((await db.q('SELECT count(*)::int AS n FROM qb_groups WHERE gone_at IS NOT NULL')).rows[0].n, 0, 'a limited group is not marked as gone');
});

test('a database timeout mid-run: wait and try again, the run finishes; "go" after a run fell over carries it on', async () => {
  await reset(); const w = world();
  let fails = 2;
  const q0 = db.q;
  const G = create({ q: async (sql, p) => { if (/ORDER BY g.daily/.test(sql) && fails > 0) { fails--; throw new Error('canceling statement due to statement timeout'); } return q0(sql, p); },
    tg: w.tg, now: () => w.t, sleep: async (ms) => { w.slept += ms; w.t += ms; }, deepLink: (p) => p, rate: 3, resumeMs: 0, watch: false, tell: async (x) => { w.told.push(x); } });
  await G.load();
  await cmd(G, 'go'); await until(G);
  assert.strictEqual(G._state().run.done, true);
  assert.strictEqual(w.sends().length, 7);
  // a run that fell over (not done, not stopped, not running): "go" carries on instead of starting over
  await db.q(`UPDATE settings SET value = '{"id":1,"at":0,"what":"all","sent":7,"fail":0,"gone":0,"done":false,"stopped":false}' WHERE key = 'gmsg_run'`);
  const G2 = w.make(); await G2.load(); await until(G2);
  await cmd(G2, 'go'); await until(G2);
  assert.match(w.admin().pop(), /Carrying on/);
  assert.strictEqual(w.sends().length, 7, 'nobody twice');
});

test('stop, restart, carry on: nobody gets it twice', async () => {
  await reset(); const w = world();
  const G = w.make(); await G.load();
  w.reply = (b) => { if (b.chat_id === -1003) { G._state().run.stopped = true; } return null; };
  await cmd(G, 'go'); await until(G);
  const first = w.sends().map((c) => c.body.chat_id);
  assert.ok(first.length < 7);
  w.reply = () => null;
  const G2 = w.make(); await G2.load(); // a restart: a stopped run stays stopped
  assert.strictEqual(G2._state().running, false);
  await cmd(G2, 'go'); await until(G2);
  const all = w.sends().map((c) => c.body.chat_id);
  assert.strictEqual(new Set(all).size, all.length, 'no chat twice');
  assert.strictEqual(all.length, 7);
  // a run that was sending when the server restarted carries on by itself
  await reset(); const w2 = world(), G3 = w2.make(); await G3.load();
  await db.q(`INSERT INTO settings (key, value) VALUES ('gmsg_run', '{"id":4,"at":0,"what":"groups","sent":2,"fail":0,"gone":0,"done":false,"stopped":false}')`);
  await db.q("INSERT INTO gmsg_sends (run, chat_id, ok) VALUES (4, -1001, TRUE), (4, -1002, TRUE)");
  const G4 = w2.make(); await G4.load(); await new Promise((r) => setTimeout(r, 20)); await until(G4);
  assert.deepStrictEqual(w2.sends().map((c) => c.body.chat_id), [-1003, -1004, -1005]);
});

test('test: both messages in the admin\'s chat, the game button explains instead of opening a game there', async () => {
  await reset(); const w = world(), G = w.make(); await G.load();
  await cmd(G, 'test');
  const m = w.calls.filter((c) => c.body.chat_id === ADMIN);
  assert.strictEqual(m.length, 4);
  assert.strictEqual(m[1].body.reply_markup.inline_keyboard[0][0].callback_data, 'qb|gm|P|x');
  assert.match(m[3].body.text, /Nurbek &lt;3/);
  await cmd(G, '');
  assert.match(w.admin().pop(), /write to 5 groups \(2 with the daily question\) and 2 channels/);
});

(async () => {
  let ok = 0;
  for (const [name, fn] of tests) {
    try { await fn(); ok++; console.log('  ok ', name); } catch (e) { console.log('  FAIL', name); console.log(e); process.exitCode = 1; }
  }
  console.log(`\n${ok === tests.length ? 'all ' + ok + ' passed' : ok + ' of ' + tests.length + ' passed'}`);
  await db.pool.end();
})();
