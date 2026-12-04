// Plays whole Qorbobo games against a pretend Telegram and a pretend database: node test/qorbobo.test.js
'use strict';
const assert = require('assert');
const { create, BANK } = require('../src/qorbobo.js');
const TEXT = require('../src/qorbobo-text.js');

function world(over) {
  const w = { t: Date.UTC(2026, 11, 2, 9, 0, 0), calls: [], mid: 100, queries: 0, db: { settings: new Map(), games: new Map(), groups: new Map(), users: new Map() }, fail: null, admins: new Map(), stats: {} };
  w.tg = { call: async (method, body) => {
    w.calls.push({ method, body });
    if (w.fail) { const r = w.fail(method, body); if (r) { return r; } }
    if (method === 'getChatMember') { return { ok: true, result: { status: (w.admins.get(body.chat_id) || []).includes(body.user_id) ? 'administrator' : 'member' } }; }
    if (method === 'sendMessage') { return { ok: true, result: { message_id: ++w.mid } }; }
    return { ok: true, result: true };
  } };
  w.q = async (sql, p) => {
    w.queries++;
    const s = sql.replace(/\s+/g, ' ');
    if (/FROM settings/.test(s)) { return { rows: [...w.db.settings].filter(([k]) => /^qb_/.test(k)).map(([key, value]) => ({ key, value })) }; }
    if (/INTO settings/.test(s)) { const k = /'(qb_\w+)'/.exec(s)[1]; w.db.settings.set(k, p[0]); return { rows: [] }; }
    if (/SELECT lang FROM users/.test(s)) { const l = w.db.users.get(p[0]); return { rows: l ? [{ lang: l }] : [] }; }
    if (/INTO qb_games/.test(s)) { w.db.games.set(p[0], { chat: p[1], status: p[2], state: JSON.parse(p[3]), at: w.t }); return { rows: [] }; }
    if (/DELETE FROM qb_games/.test(s)) { return { rows: [] }; }
    if (/FROM qb_games/.test(s)) { return { rows: [...w.db.games.values()].filter((g) => g.status === 'live' && w.t - g.at < 20 * 60000).map((g) => ({ state: JSON.parse(JSON.stringify(g.state)) })) }; }
    if (/INTO qb_groups/.test(s)) { w.db.groups.set(Number(p[0]), { chat_id: Number(p[0]), title: p[1], lang: p[2], daily: p[3], data: JSON.parse(p[4]) }); return { rows: [] }; }
    if (/FROM stat_days/.test(s)) { return { rows: Object.keys(w.stats).map((k) => ({ day: new Date(w.t + 5 * 3600000).toISOString().slice(0, 10), type: k, n: w.stats[k] })) }; }
    if (/qb_groups \/\* totals/.test(s)) { const all = [...w.db.groups.values()]; return { rows: [{ total: all.length, played: all.filter((g) => g.data.games >= 1).length, back: all.filter((g) => g.data.games >= 2).length, daily: all.filter((g) => g.daily).length, streak: all.filter((g) => g.data.streak >= 2).length, waiting: all.filter((g) => g.daily && Object.keys(g.data.members || {}).length < p[1]).length }] }; }
    if (/qb_groups \/\* top/.test(s)) { return { rows: [...w.db.groups.values()].filter((g) => g.data.games >= 1).sort((a, b) => b.data.games - a.data.games).slice(0, 5).map((g) => ({ title: g.title, data: g.data })) }; }
    if (/FROM qb_groups WHERE daily/.test(s)) { return { rows: [...w.db.groups.values()].filter((g) => g.daily).map((g) => JSON.parse(JSON.stringify(g))) }; }
    if (/FROM qb_groups/.test(s)) { const g = w.db.groups.get(Number(p[0])); return { rows: g ? [JSON.parse(JSON.stringify(g))] : [] }; }
    throw new Error('unexpected query: ' + s);
  };
  w.boot = async (mode) => {
    let seed = 7; const random = (over && over.random) || (() => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; });
    w.qb = create({ tg: w.tg, q: w.q, admins: new Set(['1']), now: () => w.t, sleep: async (ms) => { w.t += ms; }, random, botName: 'archa_ai', appLink: 'https://t.me/archa_ai/app', stat: (k, n) => { w.stats[k] = (w.stats[k] || 0) + (n || 1); } });
    if (mode) { w.db.settings.set('qb_mode', mode); }
    await w.qb.start(false);
    return w.qb;
  };
  w.user = (id, name, lang) => ({ id, first_name: name || 'U' + id, language_code: lang || 'uz' });
  w.cmd = (chat, from, text, type) => w.qb.onUpdate({ message: { chat: { id: chat, type: type || 'supergroup', title: 'Sinf ' + chat }, from, text } });
  w.can = (chat, from, text, type) => w.qb.maybe({ message: { chat: { id: chat, type: type || 'supergroup' }, from, text } });
  w.tap = async (chat, from, data) => { const n = w.calls.length; await w.qb.onUpdate({ callback_query: { id: 'c' + Math.random(), from, data, message: { chat: { id: chat, title: 'Sinf ' + chat } } } }); const a = w.calls.slice(n).find((c) => c.method === 'answerCallbackQuery'); return a ? (a.body.text || '') : null; };
  w.run = async (ms) => { const end = w.t + ms; while (w.t < end) { w.t += 1000; await w.qb.tick(); } };
  w.last = (method, chat) => { for (let i = w.calls.length - 1; i >= 0; i--) { const c = w.calls[i]; if (c.method === method && (!chat || c.body.chat_id === chat)) { return c.body; } } return null; };
  w.game = (chat) => [...w.qb._games.values()].find((g) => g.chat === chat);
  return w;
}
const NAMES = ['Nurbek', 'Aziz', 'Dilnoza', 'Sardor', 'Madina', 'Jasur', 'Lola', 'Bekzod', 'Kamola', 'Timur'];
const U = (w, n, base) => Array.from({ length: n }, (_, i) => w.user((base || 10) + i, NAMES[i]));
async function lobby(w, chat, users) {
  await w.cmd(chat, users[0], '/qorbobo@archa_ai');
  const g = w.game(chat); assert(g, 'lobby opened');
  for (const u of users.slice(1)) { assert.strictEqual(await w.tap(chat, u, `qb|${g.id}|L|join`), (TEXT[u.language_code] || TEXT.uz).joined); }
  return g;
}
async function begin(w, chat, users) { const g = await lobby(w, chat, users); await w.tap(chat, users[0], `qb|${g.id}|L|go`); await w.run(4000); assert.strictEqual(g.phase, 'round'); return g; }
/** One question: answers[i] is what player i taps (the mehmon's is the truth). Then the reveal and the pause. */
async function ask(w, g, users, answers) {
  for (let i = 0; i < users.length; i++) { if (answers[i] !== null && answers[i] !== undefined) { await w.tap(g.chat, users[i], `qb|${g.id}|${g.r}|a${answers[i]}`); } }
  await w.run(31000);
}
async function whole(w, g, users, pick) { while (w.game(g.chat)) { if (g.phase === 'round') { await ask(w, g, users, users.map(pick || (() => 0))); } else { await w.run(1000); } } }
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('texts: three languages have the same keys, popups fit 200 characters, buttons fit 64 bytes', () => {
  const keys = Object.keys(TEXT.uz).sort();
  for (const l of ['ru', 'en']) { assert.deepStrictEqual(Object.keys(TEXT[l]).sort(), keys, l + ' keys'); }
  const long = 'Abdujabborxonbek1', opt = 'D) ' + 'x'.repeat(60);
  for (const l of ['uz', 'ru', 'en']) {
    const t = TEXT[l];
    const pops = [t.joined, t.already, t.full, t.need(2), t.old, t.late, t.mehmonPicked(opt), t.picked(opt), t.joinedLate(opt), t.elsewhere, t.busyChat, t.onlyStarter, t.onlyAdmin,
      t.mine(long + ' (10/10)', long + ' (10/10)', 20, 20, 120), t.dailyJoined(1), t.dailyJoined(0), t.nobodyHere, t.dailyAlready, t.dailyPicked(opt), t.dailyMine(opt), t.dailyClosed];
    for (const p of pops) { assert(p.length <= 200, `${l}: popup too long (${p.length}): ${p.slice(0, 50)}`); }
    assert.strictEqual(t.commands.length, 3);
  }
  for (const x of BANK) { for (const l of ['uz', 'ru', 'en']) { assert(x[l][0].includes('{n}'), `question ${x.id} ${l} has no name`); for (const o of x[l][1]) { assert(o.length <= 60, `question ${x.id} ${l}: option too long`); } } }
  assert(Buffer.byteLength('qb|zzzzzzz|9|a3') <= 64 && Buffer.byteLength('qd|2026-12-31|a3') <= 64);
});

test('switch: off is silent, test works only where an Archa admin started it, on works everywhere', async () => {
  const w = world(); await w.boot();
  const stranger = w.user(50, 'Ali'), boss = w.user(1, 'Boss');
  assert(w.can(-1, stranger, '/qorbobo')); assert(w.can(-1, stranger, '/qorbobo@archa_ai')); assert(!w.can(-1, stranger, '/start')); assert(w.can(-1, stranger, '/start@archa_ai qb'));
  assert(!w.can(-1, stranger, 'hello')); assert(!w.can(5, stranger, '/kunsavoli', 'private')); assert(w.can(5, stranger, '/qorbobo', 'private'));
  assert.strictEqual(await w.cmd(-1, stranger, '/qorbobo'), true); assert.strictEqual(w.calls.length, 0, 'off: no message at all');
  assert.strictEqual(await w.cmd(50, stranger, '/qorbobo', 'private'), false, 'off: a private /qorbobo is left to Archa');
  assert.strictEqual(await w.cmd(-1, stranger, '/qorbobo@other_bot'), false, 'a command for another bot is not ours');
  await w.cmd(1, boss, '/qorbobo test', 'private'); assert(/TEST/.test(w.last('sendMessage', 1).text));
  w.calls.length = 0;
  await w.cmd(-1, stranger, '/qorbobo'); assert.strictEqual(w.calls.length, 0, 'test: strangers cannot open it');
  await w.cmd(-2, boss, '/qorbobo'); assert(w.game(-2), 'test: the admin opens it'); assert.strictEqual(w.db.settings.get('qb_ok'), '-2');
  await w.cmd(1, boss, '/qorbobo on', 'private');
  assert(w.calls.some((c) => c.method === 'setMyCommands' && c.body.scope.type === 'all_group_chats'));
  await w.cmd(-1, stranger, '/qorbobo'); assert(w.game(-1), 'on: anyone opens it');
  await w.cmd(51, w.user(51, 'Vali'), '/qorbobo', 'private'); assert(/startgroup=qb/.test(JSON.stringify(w.last('sendMessage', 51))));
});

test('from the private chat: one button picks a group, and the lobby opens there with that person as the host', async () => {
  const w = world(); await w.boot(); const ali = w.user(50, 'Ali'), boss = w.user(1, 'Boss');
  assert(!w.qb.isOpen(50) && !w.qb.isOpen(1) && !w.qb.privateCommand('uz'), 'off: nobody is offered the game');
  await w.cmd(1, boss, '/qorbobo test', 'private');
  assert(w.qb.isOpen(1) && !w.qb.isOpen(50) && !w.qb.privateCommand('uz'), 'test: only Archa admins are offered it');
  assert(/qb\|0\|P\|go/.test(JSON.stringify(w.last('sendMessage', 1).reply_markup)), 'the admin gets the button to try it');
  await w.tap(1, boss, 'qb|0|P|go'); assert(/startgroup=qb/.test(JSON.stringify(w.last('sendMessage', 1))), 'and a tap on it answers with the group link');
  assert.strictEqual(await w.tap(50, ali, 'qb|0|P|go'), TEXT.uz.old, 'test: anyone else who somehow taps it gets nothing');
  await w.cmd(-7, ali, '/start@archa_ai qb'); assert(!w.game(-7), 'test: a stranger picking a group gets nothing');
  await w.cmd(-8, boss, '/start@archa_ai qb'); assert(w.game(-8) && w.game(-8).starter === 1, 'the admin picks a group: the lobby opens there');
  await w.cmd(1, boss, '/qorbobo on', 'private');
  assert(w.qb.isOpen(50)); assert.deepStrictEqual(w.qb.privateCommand('uz'), { command: 'qorbobo', description: TEXT.uz.cmdPrivate });
  await w.cmd(50, ali, '/qorbobo', 'private'); const intro = w.last('sendMessage', 50);
  // the answer carries the group link three ways: a link button, the same link in the text, and the command to type
  assert(/guruhni tanlang/.test(intro.text)); assert.deepStrictEqual(intro.reply_markup.inline_keyboard, [[{ text: TEXT.uz.bPick, url: 'https://t.me/archa_ai?startgroup=qb' }]]);
  assert(intro.parse_mode === 'HTML' && /<a href="https:\/\/t\.me\/archa_ai\?startgroup=qb">/.test(intro.text) && /<code>\/qorbobo@archa_ai<\/code>/.test(intro.text));
  // the button under /start is a tap the bot hears: it answers with the same message and counts it
  assert.deepStrictEqual(w.qb.groupButton('uz'), { text: TEXT.uz.bGroup, callback_data: 'qb|0|P|go' });
  const opened = w.stats.qb_open; await w.tap(50, ali, 'qb|0|P|go');
  assert.strictEqual(w.stats.qb_open, opened + 1); assert(/startgroup=qb/.test(w.last('sendMessage', 50).text));
  // t.me/archa_ai?start=qb (what the app uses on macOS) gives the same answer
  assert(w.can(50, ali, '/start qb', 'private')); assert.strictEqual(await w.cmd(50, ali, '/start qb', 'private'), true); assert.strictEqual(w.stats.qb_open, opened + 2);
  assert(!w.can(50, ali, '/start', 'private') && !w.can(50, ali, '/start abcd', 'private'), 'every other private /start stays with Archa');
  await w.cmd(-7, ali, '/start@archa_ai qb'); const g = w.game(-7); assert(g && g.phase === 'lobby' && g.starter === 50, 'picked from the private chat: the lobby is there');
  assert(/Qorbobo<\/b> o'yini/.test(w.last('sendMessage', -7).text));
  await w.cmd(-7, w.user(51, 'Vali'), '/start@archa_ai qb'); assert.strictEqual(w.last('sendMessage', -7).text, TEXT.uz.busyChat, 'picking a group that is already playing says so');
  assert.strictEqual(await w.cmd(-7, ali, '/start'), false, 'a plain /start in a group is not ours');
  // a start addressed to the bot in a group, with the parameter lost on the way: it can only mean the game
  assert(w.can(-9, ali, '/start@archa_ai') && !w.can(-9, ali, '/start') && !w.can(-9, ali, '/start@other_bot abc'));
  assert.strictEqual(await w.cmd(-9, ali, '/start@other_bot'), false, "another bot's start is not ours");
  await w.cmd(-9, w.user(52, 'Olim'), '/start@archa_ai'); assert(w.game(-9) && w.game(-9).starter === 52, '/start@archa_ai in a group opens the lobby');
  assert(!w.can(52, w.user(52, 'Olim'), '/start@archa_ai', 'private'), 'in the private chat a bare start stays with Archa');
});

test('/qstats: the game has its own numbers, for Archa admins only, in the private chat', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4), boss = w.user(1, 'Boss'), ali = w.user(50, 'Ali');
  assert(w.can(1, boss, '/qstats', 'private'));
  assert.strictEqual(await w.cmd(50, ali, '/qstats', 'private'), false, 'not an admin: left to Archa');
  assert.strictEqual(await w.cmd(-3, boss, '/qstats'), true); assert(!w.last('sendMessage', -3), 'in a group it stays silent');
  await w.tap(50, ali, 'qb|0|P|go');                       // one person opens the button
  const g = await begin(w, -3, us); await whole(w, g, us); // one full game of four in a new group
  await lobby(w, -4, [us[0]]); await w.run(15 * 60000 + 2000); // and one lobby nobody joined
  await w.cmd(1, boss, '/qstats', 'private'); const text = w.last('sendMessage', 1).text;
  for (const line of ['mode ON', 'opened "Guruhda o\'ynash": 1 (0)', 'lobbies: 2 (0) · started: 1 (0) 50% · finished: 1 (0) 100%', 'lobbies nobody joined, or stopped: 1 (0)', 'two-player games: 0 (0) · started but nobody answered: 0 (0)', 'opened Archa from the game: 0 (0)', 'playing on a second day in a row or longer: 0', 'Kun savoli: on in 0 (0 still waiting for players)',
    'joined a lobby: 3 (0)', 'players in started games: 4 (0)', 'new: 2 (0) · all time: 2 · finished a game: 1 · came back for 2+: 0', 'Live now</b>: 0 games, 0 lobbies', '1. Sinf -3 · 1 games · tree 1/31']) {
    assert(text.includes(line), 'missing in /qstats: ' + line + '\n' + text);
  }
  assert(w.stats.qb_answer >= 8, 'every answer tap is counted');
  await w.cmd(1, boss, '/qorbobo stats', 'private'); assert(/Qorbobo<\/b> · mode ON/.test(w.last('sendMessage', 1).text), '"/qorbobo stats" is the same thing');
});

test('lobby: two buttons, two people are enough, a short countdown that stretches a little as people come, 15 minutes alone', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 10), extra = w.user(99, 'Kech');
  await Promise.all([w.cmd(-1, us[0], '/qorbobo'), w.cmd(-1, us[0], '/qorbobo')]);
  assert.strictEqual(w.qb._games.size, 1, 'two quick commands make one lobby');
  const first = w.calls.find((c) => c.method === 'sendMessage' && /Qorbobo/.test(c.body.text)).body;
  assert.strictEqual(first.reply_markup.inline_keyboard.flat().length, 2, 'join and start, nothing else'); assert(/Yana 1 kishi qo'shilsa, boshlaymiz ;\) 15 daqiqa kutaman/.test(first.text), first.text);
  const g = w.game(-1), d = (a) => `qb|${g.id}|L|${a}`;
  assert.strictEqual(await w.tap(-1, us[0], d('join')), TEXT.uz.already);
  assert.strictEqual(await w.tap(-1, us[0], d('go')), TEXT.uz.need(2), 'nobody plays alone');
  assert(g.due - w.t > 14 * 60000, 'alone, the lobby waits a quarter of an hour');
  assert.strictEqual(await w.tap(-1, us[1], d('join')), TEXT.uz.joined);
  assert(g.due - w.t <= 30000 && g.due - w.t > 25000, 'the second player: half a minute to go');
  assert.strictEqual(await w.tap(-1, us[1], d('go')), TEXT.uz.onlyStarter, 'a player cannot start it');
  await w.run(2000); const ed = w.last('editMessageText', -1).text;
  assert(/30 soniyadan keyin boshlaymiz/.test(ed) && /Kechikkanlar o'yin ichida ham qo'shila oladi/.test(ed) && /2\. /.test(ed), 'the list is edited in place: ' + ed);
  await w.tap(-1, us[2], d('join')); assert(g.due - w.t > 25000 && g.due - w.t <= 28000, 'a third player early in the countdown changes nothing');
  await w.run(22000); await w.tap(-1, us[3], d('join')); assert(g.due - w.t === 10000, 'someone joining in the last seconds gets ten more');
  for (const u of us.slice(4)) { await w.run(5000); await w.tap(-1, u, d('join')); }
  assert.strictEqual(g.players.length, 10); assert.strictEqual(g.due - g.minAt, 60000, 'however many keep coming, the wait never passes a minute');
  assert.strictEqual(await w.tap(-1, extra, d('join')), TEXT.uz.full);
  await w.run(61000); assert.strictEqual(g.rounds, 10, 'it started by itself'); assert(/Boshladik/.test(w.calls.filter((c) => c.method === 'editMessageText' && c.body.chat_id === -1).map((c) => c.body.text).join('|')));
  // a lobby nobody joins closes after fifteen minutes, and leaves a button to try again
  await w.cmd(-3, extra, '/qorbobo'); const g3 = w.game(-3); await w.run(14 * 60000); assert(w.game(-3), 'still open after 14 minutes'); await w.run(60000 + 2000); assert(!w.game(-3));
  const closed = w.last('editMessageText', -3); assert(/hech kim qo'shilmadi/.test(closed.text) && /Yana o'ynaymiz/.test(JSON.stringify(closed.reply_markup)), closed.text);
  await w.tap(-3, extra, `qb|${g3.id}|E|again`); assert(w.game(-3) && w.game(-3).id !== g3.id, 'the button under the closed lobby opens a new one');
  // a group admin may start it too
  const vs = U(w, 3, 200); const g4 = await lobby(w, -4, vs); w.admins.set(-4, [vs[2].id]); assert.strictEqual(await w.tap(-4, vs[2], `qb|${g4.id}|L|go`), ''); assert.strictEqual(g4.rounds, 6);
});

test('a full game of four: one tap per question, simple points, late joiners, gifts from Qorbobo, the group tree', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4), late = w.user(70, 'Kechikkan'), P = (g, u) => g.players.find((p) => p.id === u.id);
  const g = await begin(w, -1, us);
  assert.strictEqual(g.rounds, 8, 'four players: everybody is mehmon twice');
  const msg = w.last('sendMessage', -1); assert(/1-savol<\/b> \/ 8 · Mehmon/.test(msg.text) && /rostini belgilaydi, qolganlar topadi/.test(msg.text), msg.text);
  assert(msg.text.startsWith('🔔 <a href="tg://user?id=10">') && us.every((u) => msg.text.includes(`tg://user?id=${u.id}`)) && /: boshladik!/.test(msg.text), 'the first question calls every player by name: ' + msg.text);
  assert.strictEqual(msg.reply_markup.inline_keyboard.length, 1, 'one row of buttons'); assert(msg.reply_markup.inline_keyboard[0].length >= 3);
  // question 1: the mehmon says A; one friend knows, one misses, one changes their mind to A
  const mh = us.find((u) => u.id === g.round.m), gs = us.filter((u) => u.id !== g.round.m), d = (a) => `qb|${g.id}|${g.r}|${a}`, q0 = w.queries;
  assert(/Javobing: A\)/.test(await w.tap(-1, mh, d('a0')))); assert(/Tanlading: A\)/.test(await w.tap(-1, gs[0], d('a0'))));
  await w.tap(-1, gs[1], d('a1')); await w.tap(-1, gs[2], d('a1'));
  assert(/Tanlading: A\)/.test(await w.tap(-1, gs[2], d('a0'))), 'the last tap counts');
  assert(/O'yinga qo'shilding/.test(await w.tap(-1, late, d('a0'))), 'answering is joining');
  assert.strictEqual(w.queries, q0, 'taps never touch the database');
  assert(g.due - w.t <= 3000, 'everyone answered: the answer opens early'); await w.run(4000);
  const rev = w.last('editMessageText', -1).text;
  assert(/✅ \S+: <b>A\)/.test(rev) && /Topdi: /.test(rev) && /\+3: uni 3 kishi bildi/.test(rev), rev); assert(!w.last('editMessageText', -1).reply_markup, 'buttons are gone');
  assert.deepStrictEqual([P(g, gs[0]).pts, P(g, gs[1]).pts, P(g, gs[2]).pts, P(g, late).pts, P(g, mh).pts], [1, 0, 1, 1, 3], 'right guess 1 point, the mehmon 1 for each who knew');
  await w.run(7000); assert.strictEqual(g.r, 1); assert.strictEqual(await w.tap(-1, us[0], `qb|${g.id}|0|a0`), TEXT.uz.late, 'a button from an old question says so');
  assert(g.order.includes(late.id) && g.rounds === 10, 'a small game grows with a latecomer: their own turns as mehmon, two more rounds');
  assert(!/🔔/.test(w.last('sendMessage', -1).text), 'only the first question calls people by name');
  // the rest: everyone taps A, so every question everyone is right
  await whole(w, g, us.concat([late]));
  const end = w.last('sendMessage', -1);
  assert(/O'yin tugadi/.test(end.text) && /G'olib/.test(end.text) && /Qorbobodan sovg'alar/.test(end.text) && /Guruh archasi: 1\/31 o'yinchoq \(\+1\)/.test(end.text), end.text);
  assert(/Do'stlarini eng yaxshi biladigan/.test(end.text) && /Bir-birini eng yaxshi biladiganlar/.test(end.text)); assert(!/Guruh reytingi/.test(end.text), 'no ranking after one game: it would repeat the score');
  const btn = JSON.stringify(end.reply_markup); assert(/Yana o'ynaymiz/.test(btn) && /Mening natijam/.test(btn) && /Kun savolini yoqish/.test(btn) && /startgroup=qb/.test(btn));
  assert.strictEqual(w.db.groups.get(-1).data.orn, 1); assert.strictEqual(w.db.groups.get(-1).data.games, 1); assert(w.db.groups.get(-1).data.members[late.id], 'late joiners are remembered too');
  assert.deepStrictEqual([w.stats.qb_lobby, w.stats.qb_start, w.stats.qb_finish, w.stats.qb_players], [1, 1, 1, 4]);
  assert(/Seni eng yaxshi bilgan: \S+ \(\d\/\d\)/.test(await w.tap(-1, us[0], `qb|${g.id}|E|me`)));
  // "play again": the first tap opens a lobby, the next taps join it
  await w.tap(-1, us[1], `qb|${g.id}|E|again`); const g2 = w.game(-1); assert(g2 && g2.phase === 'lobby' && g2.starter === us[1].id);
  assert.strictEqual(await w.tap(-1, us[2], `qb|${g.id}|E|again`), TEXT.uz.joined);
  const sent = w.calls.filter((c) => (c.method === 'sendMessage' || c.method === 'editMessageText') && c.body.chat_id === -1).length; assert(sent < 40, sent + ' messages and edits for a whole game');
});

test('coming back: two ornaments a day, a streak the next day, and the group ranking from the second game', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 3);
  for (let n = 1; n <= 3; n++) {
    const g = await begin(w, -1, us); await whole(w, g, us);
    const end = w.last('sendMessage', -1).text;
    if (n === 1) { assert(/1\/31 o'yinchoq \(\+1\)/.test(end) && /Yangi yilgacha to'ldiramizmi/.test(end), end); }
    if (n === 2) { assert(/2\/31 o'yinchoq \(\+1\)/.test(end) && /Guruh reytingi: /.test(end), end); }
    if (n === 3) { assert(/2\/31 o'yinchoq/.test(end) && !/\(\+1\)/.test(end) && /Ertaga yana ilamiz/.test(end), 'the third game of the day hangs nothing: ' + end); }
  }
  w.t += 24 * 3600000;
  const g = await begin(w, -1, us); await whole(w, g, us);
  assert(/3\/31 o'yinchoq \(\+1\) · 🔥 2 kun ketma-ket/.test(w.last('sendMessage', -1).text), w.last('sendMessage', -1).text);
  w.t += 3 * 24 * 3600000;
  const g5 = await begin(w, -1, us); await whole(w, g5, us);
  assert(!/kun ketma-ket/.test(w.last('sendMessage', -1).text), 'a missed day breaks the streak');
  // a tree that is full says so
  w.qb._groups.get(-1).d.orn = 30; w.t += 24 * 3600000;
  const g6 = await begin(w, -1, us); await whole(w, g6, us); assert(/31\/31/.test(w.last('sendMessage', -1).text) && /Archa to'ldi/.test(w.last('sendMessage', -1).text));
});

test('a close finish asks for a rematch, a tie is shared, and three languages can sit in one game', async () => {
  const w = world(); await w.boot('on'); const us = [w.user(10, 'Nurbek'), w.user(11, 'Aziz'), w.user(12, 'Olga', 'ru')];
  const g = await begin(w, -1, us);
  assert(/Твой (ответ|выбор)/.test(await w.tap(-1, us[2], `qb|${g.id}|0|a0`)), 'her popup is in Russian');
  await whole(w, g, us); const end = w.last('sendMessage', -1).text; assert(/G'oliblar: /.test(end), 'everyone right every time is a shared win: ' + end);
  // one player misses once while the third is mehmon: a single winner, one point ahead
  const vs = U(w, 3, 300), g2 = await begin(w, -2, vs); let missed = false;
  while (w.game(-2)) {
    if (g2.phase !== 'round') { await w.run(1000); continue; }
    const m = g2.round.m, miss = !missed && m === vs[2].id; missed = missed || miss;
    await ask(w, g2, vs, vs.map((u) => (u.id === m ? 0 : u.id === vs[2].id ? 1 : u.id === vs[1].id && miss ? 1 : 0)));
  }
  const e2 = w.last('sendMessage', -2).text; assert(/G'olib: <b>Nurbek<\/b> · 6 ochko/.test(e2) && /Aziz bor-yo'g'i 1 ochkoga yutqazdi. Revansh\?/.test(e2), e2);
  assert(/Ochiq kitob/.test(e2) && /Sirli odam/.test(e2), e2);
});

test('people who stop answering: the question is skipped, they are passed over, the game ends when nobody is left', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4);
  const g = await begin(w, -1, us);
  const mh = g.round.m; await ask(w, g, us.filter((u) => u.id !== mh), [0, 0, 0]);
  assert(/javob bermadi. Keyingi savolga o'tamiz/.test(w.last('editMessageText', -1).text));
  assert(g.players.every((p) => p.pts === 0), 'a skipped question gives no points'); assert.strictEqual(g.players.find((p) => p.id === mh).away, 2);
  await w.run(7000); assert.notStrictEqual(g.round.m, mh, 'the sleeping mehmon is passed over');
  await w.run(120000);
  assert(!w.game(-1), 'nobody taps any more: the game ends');
  const dead = w.last('sendMessage', -1); assert(/Javob beradigan odam qolmadi/.test(dead.text) && !/G'olib/.test(dead.text) && /Yana o'ynaymiz/.test(JSON.stringify(dead.reply_markup)), 'no scoreboard of zeros, a way to start again: ' + dead.text);
  assert.strictEqual(w.stats.qb_dead, 1);
});

test('/qorbobo_stop: only the starter or a group admin, and the result so far is shown', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4);
  const g = await begin(w, -1, us); await ask(w, g, us, [0, 0, 0, 0]);
  await w.cmd(-1, us[2], '/qorbobo_stop'); assert(w.game(-1)); assert.strictEqual(w.last('sendMessage', -1).text, TEXT.uz.onlyStarter);
  await w.cmd(-1, us[0], '/qorbobo_stop'); assert(!w.game(-1)); const end = w.last('sendMessage', -1).text;
  assert(/to'xtatildi/.test(end) && /1\. /.test(end)); assert(!/Guruh archasi/.test(end), 'a stopped game hangs no ornament');
  // a lobby can be stopped the same way
  await w.cmd(-1, us[0], '/qorbobo'); await w.cmd(-1, us[0], '/qorbobo_stop'); assert(!w.game(-1)); assert.strictEqual(w.last('editMessageText', -1).text, TEXT.uz.cancelled);
});

test('restart in the middle of a question: the game is saved, resumes with the same mehmon and finishes', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 5);
  const g = await begin(w, -1, us); await ask(w, g, us, [0, 0, 0, 0, 0]); await w.run(7000);
  assert.strictEqual(g.r, 1); const mh = g.round.m, scores = g.players.map((p) => p.pts);
  await w.tap(-1, us[0], `qb|${g.id}|1|a1`);
  await w.qb.shutdown();                       // the server stops here
  w.t += 15000; await w.boot();                // and a new one starts
  const g2 = w.game(-1); assert(g2 && g2 !== g, 'the game came back from the database');
  assert.deepStrictEqual(g2.players.map((p) => p.pts), scores, 'scores are as they were');
  assert.strictEqual(w.last('sendMessage', -1).text, TEXT.uz.resumed);
  await w.run(5000); assert.strictEqual(g2.phase, 'round'); assert.strictEqual(g2.r, 1); assert.strictEqual(g2.round.m, mh, 'the same mehmon gets the question again');
  await whole(w, g2, us); assert(/O'yin tugadi/.test(w.last('sendMessage', -1).text));
  // a lobby survives a restart too
  await w.cmd(-5, w.user(60, 'Yangi'), '/qorbobo'); await w.qb.shutdown(); await w.boot();
  assert.strictEqual(w.game(-5).phase, 'lobby'); assert.strictEqual(await w.tap(-5, w.user(61, 'Ikki'), `qb|${w.game(-5).id}|L|join`), TEXT.uz.joined);
});

test('Telegram says slow down or the bot is removed: one retry, then the game lets go cleanly', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 3);
  const g = await lobby(w, -1, us); let once = true;
  w.fail = (method) => { if (method === 'sendMessage' && once) { once = false; return { ok: false, error_code: 429, parameters: { retry_after: 2 }, description: 'Too Many Requests' }; } return null; };
  await w.tap(-1, us[0], `qb|${g.id}|L|go`); await w.run(8000);
  assert.strictEqual(g.phase, 'round', 'the question went out on the second try'); assert.strictEqual(w.qb.health().flood, 1);
  w.fail = (method) => (method === 'sendMessage' || method === 'editMessageText' ? { ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the supergroup chat' } : null);
  // nobody has tapped the first question yet, so the game waits: it finds out when it calls the players again
  await w.run(31000); assert(w.game(-1), 'a silent first question waits');
  await w.run(120000); assert(!w.game(-1), 'the bot was removed: the game is dropped'); w.fail = null;
  await w.cmd(-2, us[0], '/qorbobo'); assert(w.game(-2), 'its players are free again');
});

test('waiting in a lobby does not lock a person out: they leave it for another group, an emptied lobby closes, a running game holds its players', async () => {
  const w = world(); await w.boot('on'); const [a, b, c] = U(w, 3), join = (g) => `qb|${g.id}|L|join`;
  const g1 = await lobby(w, -1, [a, b]); assert(g1.due - w.t <= 30000, 'two people: the countdown runs');
  await w.cmd(-2, b, '/qorbobo'); const g2 = w.game(-2); assert(g2, 'Aziz opens a lobby in another group');
  assert.deepStrictEqual(g1.players.map((p) => p.id), [a.id], 'and is out of the first one'); assert(g1.due - w.t >= 60000, 'which goes back to waiting for people');
  assert.strictEqual(await w.tap(-2, a, join(g2)), TEXT.uz.joined); await w.run(2000);
  assert(!w.game(-1), 'the first lobby, left empty, closes'); assert(/hech kim qo'shilmadi/.test(w.last('editMessageText', -1).text));
  await w.tap(-2, b, `qb|${g2.id}|L|go`); await w.run(4000); assert.strictEqual(g2.phase, 'round');
  await w.cmd(-3, c, '/qorbobo'); assert.strictEqual(await w.tap(-3, a, join(w.game(-3))), TEXT.uz.elsewhere, 'a game that is really running keeps its players');
  await w.cmd(-4, a, '/qorbobo'); assert(!w.game(-4)); assert.strictEqual(w.last('sendMessage', -4).text, TEXT.uz.elsewhere);
});

test('two players: a duel. It starts by itself, six questions, only the guesser scores, the better guesser wins', async () => {
  const w = world(); await w.boot('on'); const [a, b] = U(w, 2);
  const g = await lobby(w, -1, [a, b]);
  await w.run(34000); // the half-minute countdown, then the first question
  assert.strictEqual(g.phase, 'round'); assert.strictEqual(g.rounds, 6, 'three turns each'); assert.strictEqual(w.stats.qb_duel, 1);
  const first = w.last('sendMessage', -1).text; assert(first.includes('tg://user?id=10') && first.includes('tg://user?id=11'), first);
  // Nurbek always guesses Aziz right; Aziz always misses
  let saw = '';
  while (w.game(-1)) {
    if (g.phase !== 'round') { await w.run(1000); continue; }
    const r = g.r, aGuest = g.round.m === a.id;
    await w.tap(-1, a, `qb|${g.id}|${r}|a0`); await w.tap(-1, b, `qb|${g.id}|${r}|a${aGuest ? 1 : 0}`);
    await w.run(4000); saw += w.last('editMessageText', -1).text;
  }
  assert(!/kishi bildi/.test(saw), 'in a duel the guest gets no points for being guessed, or every game would end level');
  const end = w.last('sendMessage', -1); assert(/G'olib: <b>Nurbek<\/b> · 3 ochko/.test(end.text) && /2\. Aziz · 0/.test(end.text) && /Guruh archasi: 1\/31/.test(end.text), end.text);
  assert(/O'z archangni yasa/.test(JSON.stringify(end.reply_markup)), 'the way into Archa is an invitation, not "my tree"');
  assert.strictEqual(w.db.groups.get(-1).data.games, 1, 'a duel is a full game: it counts and hangs an ornament');
});

test('a small game grows: a third person answering a duel gets their own turns, and from then on the guest scores too', async () => {
  const w = world(); await w.boot('on'); const [a, b] = U(w, 2), c = w.user(70, 'Kech');
  const g = await begin(w, -1, [a, b]);
  await w.tap(-1, a, `qb|${g.id}|0|a0`); await w.tap(-1, b, `qb|${g.id}|0|a0`); await w.run(4000 + 7000);
  assert.strictEqual(g.r, 1); assert.strictEqual(g.phase, 'round');
  assert(/O'yinga qo'shilding/.test(await w.tap(-1, c, `qb|${g.id}|1|a0`)));
  assert(g.order.includes(c.id), 'the latecomer is in the rotation'); assert.strictEqual(g.rounds, 8, 'and the game gets two more questions');
  assert(w.qb._groups.get(-1).d.members[c.id], 'known to the group at once');
  await whole(w, g, [a, b, c]);
  const edits = w.calls.filter((x) => x.method === 'editMessageText' && x.body.chat_id === -1).map((x) => x.body.text).join('\n');
  assert(/uni 2 kishi bildi/.test(edits), 'with three playing, the guest scores for everyone who knew');
  assert(new RegExp('Mehmon: <b>Kech</b>').test(w.calls.filter((x) => x.method === 'sendMessage' && x.body.chat_id === -1).map((x) => x.body.text).join('\n')), 'the latecomer was the guest');
  // a game cannot grow for ever: at most 12 questions, and only while it is small
  const w2 = world(); await w2.boot('on'); const us = U(w2, 5); const g2 = await begin(w2, -2, us); assert.strictEqual(g2.rounds, 10);
  for (let i = 0; i < 4; i++) { await w2.tap(-2, w2.user(80 + i, 'L' + i), `qb|${g2.id}|0|a0`); }
  assert.strictEqual(g2.rounds, 12, 'never more than 12 questions'); assert.strictEqual(g2.order.length, 6, 'the rotation stops growing at six');
});

test('a game that starts to an empty room: the first question waits ten minutes, calls everyone once, then a short note and a button', async () => {
  const w = world(); await w.boot('on'); const [a, b, c] = U(w, 3);
  const g = await lobby(w, -1, [a, b, c]); await w.run(34000); assert.strictEqual(g.phase, 'round');
  const posted = w.calls.length;
  await w.run(9 * 60000);
  assert(w.game(-1) && g.r === 0 && g.phase === 'round', 'still waiting on the first question after nine minutes');
  assert(g.players.every((p) => p.away === 0), 'nobody is counted as away while the room is empty');
  const wakes = w.calls.slice(posted).filter((x) => x.method === 'sendMessage' && x.body.chat_id === -1);
  assert.strictEqual(wakes.length, 1, 'one reminder, not one every half minute');
  assert(wakes[0].body.text.includes('tg://user?id=10') && wakes[0].body.text.includes('tg://user?id=12') && /kutyapti/.test(wakes[0].body.text), wakes[0].body.text);
  assert.strictEqual(wakes[0].body.reply_parameters.message_id, g.msg, 'under the question it points to');
  await w.run(3 * 60000);
  assert(!w.game(-1)); const note = w.last('sendMessage', -1);
  assert.strictEqual(note.text, TEXT.uz.nobodyHere); assert.deepStrictEqual(note.reply_markup.inline_keyboard.flat().map((x) => x.text), [TEXT.uz.bAgain]);
  assert.strictEqual(w.stats.qb_dead, 1); assert.strictEqual(w.stats.qb_wait, 1); assert(!w.stats.qb_wait_ok);
  assert.strictEqual(w.db.groups.get(-1).data.games, 0, 'it does not count as a game');
  await w.tap(-1, a, `qb|${g.id}|E|again`); assert(w.game(-1) && w.game(-1).phase === 'lobby', 'one tap starts over');
});

test('a duel whose players walked away: the first question waits, calls them back, and the game is played when they come', async () => {
  const w = world(); await w.boot('on'); const [a, b] = U(w, 2);
  const g = await lobby(w, -1, [a, b]); await w.run(34000); assert.strictEqual(g.phase, 'round');
  await w.run(4 * 60000);
  assert(w.game(-1) && g.r === 0, 'four silent minutes and the duel is still there');
  assert(/kutyapti/.test(w.last('sendMessage', -1).text), 'they were called back');
  const r = g.r; await w.tap(-1, a, `qb|${g.id}|${r}|a0`); await w.tap(-1, b, `qb|${g.id}|${r}|a0`);
  await w.run(4000); assert.strictEqual(g.r, 1, 'the first question is answered and the game moves on');
  await whole(w, g, [a, b]);
  const end = w.last('sendMessage', -1); assert(/G'olib/.test(end.text), 'a real ending with a winner: ' + end.text);
  assert.strictEqual(w.stats.qb_wait, 1); assert.strictEqual(w.stats.qb_wait_ok, 1); assert(!w.stats.qb_dead);
  assert.strictEqual(w.db.groups.get(-1).data.games, 1);
});

test('a duel where the guest misses one question: a second chance, not the end of the game', async () => {
  const w = world(); await w.boot('on'); const [a, b] = U(w, 2);
  const g = await begin(w, -1, [a, b]);
  await ask(w, g, [a, b], [0, 0]); assert.strictEqual(g.r, 1); assert.strictEqual(g.phase, 'round', 'the second question is open');
  const guest = g.round.m, guesser = guest === a.id ? b : a;
  await w.tap(-1, guesser, `qb|${g.id}|${g.r}|a0`); await w.run(31000);
  assert(w.game(-1), 'one missed question does not end a duel');
  assert.strictEqual(g.players.find((p) => p.id === guest).away, 1, 'counted once, like a missed guess');
  assert.strictEqual(g.phase, 'round'); assert.strictEqual(g.r, 2); assert.strictEqual(g.round.m, guesser.id, 'the other one is the guest next');
  await whole(w, g, [a, b]);
  assert(/G'olib/.test(w.last('sendMessage', -1).text) && !w.stats.qb_dead);
  // and two missed questions in a row still end it, as before
  const w2 = world(); await w2.boot('on'); const [c, d] = U(w2, 2);
  const g2 = await begin(w2, -2, [c, d]); await ask(w2, g2, [c, d], [0, 0]);
  await w2.run(5 * 60000); assert(!w2.game(-2), 'both gone for good: the game ends');
});

test('Kun savoli: two known players are enough, a tap says how many are missing, and waiting groups never block ready ones', async () => {
  const w = world(); await w.boot('on'); const boss = w.user(1, 'Boss');
  for (let i = 0; i < 30; i++) { await w.cmd(-100 - i, boss, '/kunsavoli'); } // thirty groups switch it on without ever playing
  assert(/kamida 2 kishi kerak/.test(w.last('sendMessage', -100).text));
  await w.cmd(-200, boss, '/kunsavoli');
  assert(/Yana 1 kishi kerak/.test(await w.tap(-200, w.user(31, 'Ali'), 'qd|join|x')));
  assert.strictEqual(await w.tap(-200, w.user(32, 'Vali'), 'qd|join|x'), TEXT.uz.dailyJoined(0));
  const n0 = w.calls.length; await w.run(10000);
  const posts = w.calls.slice(n0).filter((x) => x.method === 'sendMessage');
  assert.strictEqual(posts.length, 1, 'only the group that is ready gets a question'); assert.strictEqual(posts[0].body.chat_id, -200);
  assert(/Kun savoli<\/b> · Bugungi mehmon/.test(posts[0].body.text));
});

test('questions are measured: guesses, right guesses and unanswered ones per question, shown in /qstats once there is enough', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4), boss = w.user(1, 'Boss');
  const g = await begin(w, -1, us); await whole(w, g, us);
  const qid = g.used[0]; assert.strictEqual(w.stats['qqg_' + qid], 3, 'three guesses on the first question'); assert.strictEqual(w.stats['qqr_' + qid], 3);
  await w.cmd(1, boss, '/qstats', 'private'); assert(!/<b>Questions<\/b>/.test(w.last('sendMessage', 1).text), 'too little to say anything yet');
  const ids = BANK.slice(0, 8).map((x) => x.id);
  ids.forEach((id, i) => { w.stats['qqg_' + id] = 40; w.stats['qqr_' + id] = 4 * (i + 1); }); w.stats['qqn_' + ids[0]] = 5;
  await w.cmd(1, boss, '/qstats', 'private'); const text = w.last('sendMessage', 1).text;
  assert(/<b>Questions<\/b>/.test(text) && /easiest:\n80% · /.test(text) && /hardest:\n10% · /.test(text) && /left unanswered by the guest most often:\n5× · /.test(text), text);
});

test('Kun savoli: one tap after a game turns it on, a question at 12:00, the answer at 21:00 with a play button, off after two silent days', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4); w.admins.set(-1, [us[0].id]);
  const g = await begin(w, -1, us); await whole(w, g, us);
  assert.strictEqual(await w.tap(-1, us[1], 'qd|on|x'), TEXT.uz.onlyAdmin);
  assert.strictEqual(await w.tap(-1, us[0], 'qd|on|x'), ''); assert(/Kun savoli yoqildi/.test(w.last('sendMessage', -1).text)); assert(!/kamida \d kishi kerak/.test(w.last('sendMessage', -1).text), 'the players of the game already count');
  assert.strictEqual(await w.tap(-1, us[0], 'qd|on|x'), TEXT.uz.dailyAlready);
  const n0 = w.calls.length; await w.run(2 * 3600000);
  const post = w.calls.slice(n0).filter((c) => c.method === 'sendMessage'); assert.strictEqual(post.length, 1, 'exactly one question a day'); assert(/Kun savoli<\/b> · Bugungi mehmon/.test(post[0].body.text));
  const grp = w.qb._groups.get(-1), ds = grp.d.ds, day = ds.day, mh = us.find((u) => u.id === ds.m), others = us.filter((u) => u.id !== ds.m), before = grp.d.orn;
  assert(/Bugun mehmon sensan/.test(await w.tap(-1, mh, `qd|${day}|a1`)));
  assert(/Tanlading/.test(await w.tap(-1, others[0], `qd|${day}|a1`))); await w.tap(-1, others[1], `qd|${day}|a0`);
  assert(/Tanlading/.test(await w.tap(-1, w.user(88, 'Yangi'), `qd|${day}|a1`)), 'anyone in the group can answer');
  await w.run(6 * 3600000);                  // past 21:00 Tashkent
  const rev = w.last('editMessageText', -1); assert(/✅ \S+: <b>B\)/.test(rev.text) && /Topdi: /.test(rev.text) && /Yangi/.test(rev.text) && /Guruh reytingi/.test(rev.text), rev.text);
  assert(/O'ynaymizmi/.test(JSON.stringify(rev.reply_markup)), 'the evening answer offers a game'); assert(grp.d.orn === before || grp.d.orn === before + 1);
  assert.strictEqual(await w.tap(-1, others[2], `qd|${day}|a0`), TEXT.uz.dailyClosed);
  await w.tap(-1, others[0], 'qb|0|E|again'); assert(w.game(-1) && w.game(-1).phase === 'lobby', 'one tap from the answer opens a lobby'); await w.cmd(-1, others[0], '/qorbobo_stop');
  // the command works too, and two days without a single tap switch it off
  await w.cmd(-1, us[0], '/kunsavoli'); assert.strictEqual(w.last('sendMessage', -1).text, TEXT.uz.dailyOff); await w.cmd(-1, us[0], '/kunsavoli');
  await w.run(24 * 3600000); await w.run(24 * 3600000); await w.run(24 * 3600000);
  assert.strictEqual(w.qb._groups.get(-1).daily, false); assert(/kun savolini to'xtatdim/.test(w.last('editMessageText', -1).text));
  const n1 = w.calls.length; await w.run(24 * 3600000); assert.strictEqual(w.calls.slice(n1).filter((c) => c.method === 'sendMessage').length, 0, 'and stays quiet');
});

test('200 random games with random and wrong taps: nothing breaks, points add up', async () => {
  let seed = 99; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const w = world({ random: rnd }); await w.boot('on');
  const acts = ['a0', 'a1', 'a2', 'a3', 'a9', 'b1', 'zz', 'join'];
  for (let n = 0; n < 200; n++) {
    const chat = -1000 - n, size = 3 + Math.floor(rnd() * 8), us = Array.from({ length: size + 4 }, (_, i) => w.user(n * 100 + i + 1000, 'P' + i, ['uz', 'ru', 'en'][i % 3]));
    await w.cmd(chat, us[0], '/qorbobo'); const g = w.game(chat);
    for (const u of us.slice(1, size)) { await w.tap(chat, u, `qb|${g.id}|L|join`); }
    await w.tap(chat, us[0], `qb|${g.id}|L|go`);
    let guard = 0;
    while (w.game(chat) && guard++ < 400) {
      if (g.phase === 'round') { for (let k = 0; k < size * 2; k++) { const u = us[Math.floor(rnd() * us.length)]; if (rnd() < 0.85) { await w.tap(chat, u, `qb|${g.id}|${rnd() < 0.9 ? g.r : g.r - 1}|${acts[Math.floor(rnd() * acts.length)]}`); } } }
      await w.run(3000);
    }
    assert(!w.game(chat), 'game ' + n + ' ended');
    const total = g.players.reduce((s, p) => s + p.pts, 0), rights = g.players.reduce((s, p) => s + p.right, 0);
    assert.strictEqual(total, rights * 2, 'every right guess is one point for the guesser and one for the mehmon');
    assert(g.players.length <= 20 && w.last('sendMessage', chat).text.length < 4096);
  }
  const texts = w.calls.filter((c) => c.body.text).map((c) => c.body.text); assert(texts.every((t) => t.length <= 4096 && !/undefined|NaN|\[object/.test(t)), 'no broken text anywhere');
  assert(w.calls.filter((c) => c.method === 'answerCallbackQuery').every((c) => !c.body.text || c.body.text.length <= 200));
});

test('load: 500 games of eight at once, every tap answered in a few milliseconds', async () => {
  const w = world(); await w.boot('on'); const all = [];
  w.qb.config.rate = 1e6; // speed only here: the Telegram pace is tested in test/qorbobo.load.js
  for (let n = 0; n < 500; n++) {
    const chat = -5000 - n, us = Array.from({ length: 8 }, (_, i) => w.user(n * 10 + i + 100000, 'P' + i));
    await w.cmd(chat, us[0], '/qorbobo'); const g = w.game(chat);
    for (const u of us.slice(1)) { await w.tap(chat, u, `qb|${g.id}|L|join`); }
    await w.tap(chat, us[0], `qb|${g.id}|L|go`); all.push({ chat, us, g });
  }
  await w.run(4000); assert.strictEqual([...w.qb._games.values()].filter((g) => g.phase === 'round').length, 500);
  const q0 = w.queries; let taps = 0, worst = 0; const t0 = process.hrtime.bigint();
  for (const x of all) { for (const u of x.us) { for (const act of ['a1', 'a0']) { const s = process.hrtime.bigint(); await w.tap(x.chat, u, `qb|${x.g.id}|0|${act}`); worst = Math.max(worst, Number(process.hrtime.bigint() - s) / 1e6); taps++; } } }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.strictEqual(w.queries, q0, '8,000 taps, zero queries');
  const s1 = process.hrtime.bigint(); await w.run(4000); const tickMs = Number(process.hrtime.bigint() - s1) / 1e6 / 4;
  console.log(`      ${taps} taps in ${ms.toFixed(0)} ms (${(ms / taps).toFixed(3)} ms each, slowest ${worst.toFixed(2)} ms) · a tick over 500 games, answers opening: ${tickMs.toFixed(1)} ms`);
  assert(ms / taps < 1, 'a tap costs under a millisecond of server time'); assert(tickMs < 500);
  assert.strictEqual([...w.qb._games.values()].filter((g) => g.r === 1).length, 500, 'all 500 opened their answer');
});

test('a channel: the host (a channel admin) is asked every question, subscribers guess, lists are cut to the top, the host leaving ends it', async () => {
  const w = world(); await w.boot('on');
  const CH = -1009000, admin = w.user(1001, 'Kanalchi'), subs = Array.from({ length: 40 }, (_, i) => w.user(2000 + i, 'Obunachi' + i));
  w.admins.set(CH, [1001]);
  const ctap = async (from, data) => { const n = w.calls.length; await w.qb.onUpdate({ callback_query: { id: 'c' + Math.random(), from, data, message: { chat: { id: CH, type: 'channel', title: 'Mening kanalim' } } } }); const a = w.calls.slice(n).find((c) => c.method === 'answerCallbackQuery'); return a ? (a.body.text || '') : null; };
  assert.strictEqual(await w.qb.onChannelPost({ chat: { id: CH, type: 'channel', title: 'Mening kanalim' }, text: '/qorbobo' }), true);
  const g = w.game(CH); assert(g && g.ch && g.phase === 'lobby');
  const lob = w.last('sendMessage', CH);
  assert(/Kanal egasini qanchalik yaxshi bilasiz/.test(lob.text) && lob.reply_markup.inline_keyboard[1][0].text === TEXT.uz.bHost, lob.text);
  assert.strictEqual(await w.qb.onChannelPost({ chat: { id: CH, type: 'channel' }, text: '/qorbobo' }), true); assert.strictEqual(w.qb._games.size, 1, 'one game per channel');
  for (const u of subs.slice(0, 25)) { assert.strictEqual(await ctap(u, `qb|${g.id}|L|join`), TEXT.uz.joined); }
  await w.run(5000); assert.strictEqual(g.phase, 'lobby', 'no countdown in a channel: it waits for its host');
  assert.strictEqual(await ctap(subs[0], `qb|${g.id}|L|go`), TEXT.uz.onlyAdmin);
  await ctap(admin, `qb|${g.id}|L|go`);
  assert.strictEqual(g.host, 1001);
  assert(/Bugun hamma savol Kanalchi haqida/.test(w.calls.filter((c) => c.method === 'editMessageText').pop().body.text));
  await w.run(4000); assert.strictEqual(g.phase, 'round'); assert.strictEqual(g.round.m, 1001, 'the host is asked');
  assert.strictEqual(g.rounds, 10);
  // round 1: the host marks the truth, everyone guesses (30 right), and 15 more subscribers join by answering
  assert(/Rostini belgiladingiz/.test(await ctap(admin, `qb|${g.id}|0|a1`)));
  for (let i = 0; i < 40; i++) { await ctap(subs[i], `qb|${g.id}|0|a${i < 30 ? 1 : 2}`); }
  await w.run(31000);
  const rv = w.calls.filter((c) => c.method === 'editMessageText' && c.body.chat_id === CH).pop().body.text;
  assert(/🎯 Topdi: (Obunachi\d+, ){19}Obunachi\d+ va yana 10 kishi/.test(rv), 'the list of who got it is cut at 20: ' + rv);
  const score = rv.split('\n').find((l) => l.startsWith('🏆'));
  assert.strictEqual(score.split(' · ').length, 10, 'the score line shows the top 10'); assert(!/Kanalchi/.test(score), 'the host is not on the board');
  // nine more questions; on two of them the edit is refused (no right to edit): the answer comes as a new post
  let refused = 0;
  w.fail = (m, b) => (m === 'editMessageText' && b.chat_id === CH && /Topdi|topa olmadi/.test(b.text || '') && refused++ < 2 ? { ok: false, error_code: 400, description: 'Bad Request: MESSAGE_AUTHOR_REQUIRED' } : null);
  while (w.game(CH)) {
    if (g.phase === 'round') { await ctap(admin, `qb|${g.id}|${g.r}|a0`); for (let i = 0; i < 40; i++) { await ctap(subs[i], `qb|${g.id}|${g.r}|a${i % 3 ? 0 : 1}`); } await w.run(31000); } else { await w.run(1000); }
  }
  assert(w.calls.some((c) => c.method === 'sendMessage' && c.body.chat_id === CH && /Topdi/.test(c.body.text) && c.body.reply_parameters), 'a refused edit: the answer posted instead');
  const fin = w.last('sendMessage', CH);
  assert(/^🏁|O'yin tugadi|tugadi/.test(fin.text) || fin.text.includes('1. '), fin.text);
  const ranks = fin.text.split('\n').filter((l) => /^\d+\. /.test(l));
  assert.strictEqual(ranks.length, 10, 'the top 10 at the end'); assert(!/Kanalchi/.test(ranks.join()), 'the host is not ranked');
  assert(!JSON.stringify(fin.reply_markup).includes('qd|on'), 'no daily question offered in a channel');
  assert.strictEqual(w.stats.qb_channel_finish, 1);
  // "again": only an admin, and it opens a channel lobby again
  const fid = [...w.qb._done.keys()].pop();
  assert.strictEqual(await ctap(subs[3], `qb|${fid}|E|again`), TEXT.uz.onlyAdmin);
  await ctap(admin, `qb|${fid}|E|again`); const g2 = w.game(CH); assert(g2 && g2.ch && g2.phase === 'lobby' && !g2.host);
  // the host starts and then never answers: after two silent questions it ends
  await ctap(admin, `qb|${g2.id}|L|go`); await w.run(4000);
  await ctap(subs[1], `qb|${g2.id}|0|a0`); await w.run(31000); // a subscriber guessed: the first question is not "an empty room"
  await w.run(80000);
  assert(!w.game(CH), 'the host was away for two questions: the game ended');
});

test('a channel lobby that no admin starts closes after its time, and a channel game survives a restart', async () => {
  const w = world(); await w.boot('on');
  const CH = -1009100; w.admins.set(CH, [7]);
  await w.qb.onChannelPost({ chat: { id: CH, type: 'channel', title: 'K' }, text: '/start@archa_ai qb' });
  const g = w.game(CH); assert(g);
  await w.run(15 * 60000 + 2000);
  assert(!w.game(CH)); assert(/Boshlovchi chiqmadi/.test(w.calls.filter((c) => c.method === 'editMessageText').pop().body.text));
  // posts that are not the game's are not ours; a group command does nothing in a channel post
  assert.strictEqual(await w.qb.onChannelPost({ chat: { id: CH, type: 'channel' }, text: 'Salom hammaga' }), false);
  assert.strictEqual(await w.qb.onChannelPost({ chat: { id: CH, type: 'channel' }, text: '/qorbobo@otherbot' }), false);
  // a restart in the middle
  await w.qb.onChannelPost({ chat: { id: CH, type: 'channel', title: 'K' }, text: '/qorbobo' });
  const g3 = w.game(CH);
  await w.qb.onUpdate({ callback_query: { id: 'x', from: w.user(7, 'Host'), data: `qb|${g3.id}|L|go`, message: { chat: { id: CH, type: 'channel' } } } });
  await w.run(4000); assert.strictEqual(g3.phase, 'round');
  await w.qb.shutdown(); w.t += 1000;
  const w2 = Object.assign(world(), { db: w.db, t: w.t }); w2.admins.set(CH, [7]); await w2.boot('on');
  const back = w2.game(CH); assert(back && back.ch && back.host === 7, 'resumed with its host');
  await w2.run(5000); assert.strictEqual(back.phase, 'round'); assert.strictEqual(back.round.m, 7);
});

test("the button under Archa's message to every group opens a game there, in that group's language; in the private chat it explains", async () => {
  const w = world(); await w.boot('on');
  const [a, b] = U(w, 2);
  await w.tap(-501, a, 'qb|gm_ru|E|go');
  const g = w.game(-501); assert(g, 'a lobby opened'); assert.strictEqual(g.lang, 'ru'); assert.strictEqual(g.starter, a.id);
  assert.strictEqual(await w.tap(-501, b, 'qb|gm_ru|E|go'), TEXT.uz.joined, 'a second tap joins the open lobby');
  assert.strictEqual(g.players.length, 2);
  await w.tap(-502, w.user(30, 'Lola'), 'qb|gm_uz|E|go');
  assert.strictEqual(w.game(-502).lang, 'uz');
  const n = w.calls.length;
  await w.qb.onUpdate({ callback_query: { id: 'p', from: w.user(31, 'Admin'), data: 'qb|gm|P|x', message: { chat: { id: 31, type: 'private' } } } });
  assert.ok(!w.game(31), 'no game in a private chat');
  assert.ok(w.calls.slice(n).some((c) => c.method === 'sendMessage' && c.body.chat_id === 31), 'the how-to-play-in-a-group message');
});

(async () => {
  let bad = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok  ' + name); } catch (e) { bad++; console.log('FAIL  ' + name + '\n      ' + (e.stack || e.message).split('\n').slice(0, 5).join('\n      ')); }
  }
  console.log(bad ? `\n${bad} of ${tests.length} failed` : `\nall ${tests.length} passed`);
  process.exit(bad ? 1 : 0);
})();
