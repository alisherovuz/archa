// Plays whole Qorbobo games against a pretend Telegram and a pretend database: node test/qorbobo.test.js
'use strict';
const assert = require('assert');
const { create, BANK } = require('../src/qorbobo.js');
const TEXT = require('../src/qorbobo-text.js');

function world(over) {
  const w = { t: Date.UTC(2026, 11, 2, 9, 0, 0), calls: [], mid: 100, queries: 0, db: { settings: new Map(), games: new Map(), groups: new Map(), users: new Map() }, fail: null, admins: new Map() };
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
  w.stats = {};
  w.user = (id, name, lang) => ({ id, first_name: name || 'U' + id, language_code: lang || 'uz' });
  w.cmd = (chat, from, text, type) => w.qb.onUpdate({ message: { chat: { id: chat, type: type || 'supergroup', title: 'Sinf ' + chat }, from, text } });
  w.can = (chat, from, text, type) => w.qb.maybe({ message: { chat: { id: chat, type: type || 'supergroup' }, from, text } });
  w.tap = async (chat, from, data) => { const n = w.calls.length; await w.qb.onUpdate({ callback_query: { id: 'c' + Math.random(), from, data, message: { chat: { id: chat, title: 'Sinf ' + chat } } } }); const a = w.calls.slice(n).find((c) => c.method === 'answerCallbackQuery'); return a ? (a.body.text || '') : null; };
  w.run = async (ms) => { const end = w.t + ms; while (w.t < end) { w.t += 1000; await w.qb.tick(); } };
  w.last = (method, chat) => { for (let i = w.calls.length - 1; i >= 0; i--) { const c = w.calls[i]; if (c.method === method && (!chat || c.body.chat_id === chat)) { return c.body; } } return null; };
  w.game = (chat) => [...w.qb._games.values()].find((g) => g.chat === chat);
  w.btn = (chat, re) => { const kb = (w.last('sendMessage', chat).reply_markup || {}).inline_keyboard || []; return kb.flat().find((b) => re.test(b.callback_data || '')).callback_data; };
  return w;
}
const U = (w, n) => Array.from({ length: n }, (_, i) => w.user(10 + i, ['Nurbek', 'Aziz', 'Dilnoza', 'Sardor', 'Madina', 'Jasur', 'Lola', 'Bekzod', 'Kamola', 'Timur'][i]));
async function lobby(w, chat, users) {
  await w.cmd(chat, users[0], '/qorbobo@archa_ai');
  const g = w.game(chat); assert(g, 'lobby opened');
  for (const u of users.slice(1)) { assert.strictEqual(await w.tap(chat, u, `qb|${g.id}|L|join`), TEXT.uz.joined); }
  return g;
}
/** Plays one round: answers[i] = option for player i (the mehmon's is the truth), bets[i] optional. */
async function playRound(w, g, users, answers, bets, cards) {
  const d = (a) => `qb|${g.id}|${g.r}|${a}`;
  for (let i = 0; i < users.length; i++) {
    if (answers[i] === null || answers[i] === undefined) { continue; }
    await w.tap(g.chat, users[i], d('a' + answers[i]));
    if (bets && bets[i]) { await w.tap(g.chat, users[i], d('b' + bets[i])); }
    if (cards && cards[i]) { await w.tap(g.chat, users[i], d('x2')); }
  }
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('texts: three languages have the same keys, popups fit 200 characters, buttons fit 64 bytes', () => {
  const keys = Object.keys(TEXT.uz).sort();
  for (const l of ['ru', 'en']) { assert.deepStrictEqual(Object.keys(TEXT[l]).sort(), keys, l + ' keys'); }
  const long = 'Abdujabborxonbek1', opt = 'D) ' + 'x'.repeat(60);
  for (const l of ['uz', 'ru', 'en']) {
    const t = TEXT[l];
    const pops = [t.joined, t.already, t.full(10), t.left, t.notIn, t.need(3), t.old, t.late, t.mehmonPicked(opt), t.mehmonNoBet, t.picked(opt, 0, false), t.picked(opt, 3, true), t.pickFirst('D'), t.bet(3, true), t.betOff, t.notEnough(12), t.cardOn, t.cardOff, t.cardUsed, t.cardLast,
      t.secret(long, 120, true), t.giftSent(long), t.gifted, t.noOrn, t.finalPicked(long), t.finalSelf, t.mine(long + ' (10/10)', long + ' (10/10)', long, 10, 10, 120), t.dailyJoined, t.dailyPicked(opt), t.dailyMine(opt), t.dailyClosed, t.elsewhere, t.busyChat, t.onlyStarter];
    for (const p of pops) { assert(p.length <= 200, `${l}: popup too long (${p.length}): ${p.slice(0, 50)}`); }
    assert.strictEqual(t.commands.length, 3);
  }
  for (const x of BANK) { for (const l of ['uz', 'ru', 'en']) { assert(x[l][0].includes('{n}'), `question ${x.id} ${l} has no name`); for (const o of x[l][1]) { assert(o.length <= 60, `question ${x.id} ${l}: option too long`); } } }
  assert(Buffer.byteLength('qb|zzzzzzz|9|gift') <= 64 && Buffer.byteLength('qd|2026-12-31|a3') <= 64);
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
  await w.cmd(50, w.user(51, 'Vali'), '/qorbobo', 'private'); assert(/startgroup=qb/.test(JSON.stringify(w.last('sendMessage', 50))));
});

test('lobby: join, leave, limits, permissions, one lobby per group and one game per person', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 10), extra = w.user(99, 'Kech');
  await Promise.all([w.cmd(-1, us[0], '/qorbobo'), w.cmd(-1, us[0], '/qorbobo')]);
  assert.strictEqual(w.qb._games.size, 1, 'two quick commands make one lobby');
  const g = w.game(-1), d = (a) => `qb|${g.id}|L|${a}`;
  assert.strictEqual(await w.tap(-1, us[0], d('join')), TEXT.uz.already);
  assert.strictEqual(await w.tap(-1, us[1], d('join')), TEXT.uz.joined);
  assert.strictEqual(await w.tap(-1, us[1], d('go')), TEXT.uz.onlyStarter, 'a player cannot start it');
  assert.strictEqual(await w.tap(-1, us[0], d('go')), TEXT.uz.need(3), 'two players are not enough');
  await w.cmd(-2, us[1], '/qorbobo'); assert(!w.game(-2), 'a player in one lobby cannot open another'); assert.strictEqual(w.last('sendMessage', -2).text, TEXT.uz.elsewhere);
  for (const u of us.slice(2)) { await w.tap(-1, u, d('join')); }
  assert.strictEqual(await w.tap(-1, extra, d('join')), TEXT.uz.full(10));
  assert.strictEqual(await w.tap(-1, us[9], d('leave')), TEXT.uz.left);
  assert.strictEqual(await w.tap(-1, extra, d('join')), TEXT.uz.joined);
  await w.run(2000); assert(/Kech/.test(w.last('editMessageText', -1).text), 'the list is edited in place');
  assert(!/Timur/.test(w.last('editMessageText', -1).text));
  w.admins.set(-1, [us[3].id]); assert.strictEqual(await w.tap(-1, us[3], d('x')), '', 'a group admin can cancel');
  assert(!w.game(-1)); assert.strictEqual(w.last('editMessageText', -1).text, TEXT.uz.cancelled);
  await w.cmd(-2, us[1], '/qorbobo'); assert(w.game(-2), 'after the cancel they are free again');
  // the lobby that nobody joins closes by itself
  await w.run(5 * 60000 + 2000); assert(!w.game(-2)); assert(/kamida 3 kishi/.test(w.last('editMessageText', -2).text));
});

test('a full game of four: scoring by the new rules, clues, final question, group tree, no database on taps', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4), [a, b, c, e] = us;
  w.db.users.set(a.id, 'uz');
  const g = await lobby(w, -1, us);
  await w.tap(-1, a, `qb|${g.id}|L|go`);
  assert.strictEqual(g.rounds, 8); assert(/O'yin boshlandi/.test(w.last('editMessageText', -1).text));
  for (const p of g.players) { assert(p.target && p.target !== p.id); } // nobody is their own Qorbobo
  assert.strictEqual(new Set(g.players.map((p) => p.target)).size, 4, 'everyone has exactly one Qorbobo');
  await w.run(4000); assert.strictEqual(g.phase, 'round');
  const round = w.last('sendMessage', -1); assert(/1-raund/.test(round.text) && /Mehmon/.test(round.text));
  assert.strictEqual(round.reply_markup.inline_keyboard[1].length, 4, 'three bets and the ×2 card');
  const P = (u) => g.players.find((p) => p.id === u.id), d = (x) => `qb|${g.id}|${g.r}|${x}`;
  // round 1: put the taps through their paces
  const mh = us.find((u) => u.id === g.round.m), gs = us.filter((u) => u.id !== g.round.m);
  const q0 = w.queries;
  assert.strictEqual(await w.tap(-1, gs[0], d('b2')), TEXT.uz.pickFirst(g.round.n === 4 ? 'D' : 'C'));
  assert(/Siz mehmonsiz/.test(await w.tap(-1, mh, d('a0'))));
  assert.strictEqual(await w.tap(-1, mh, d('b1')), TEXT.uz.mehmonNoBet);
  assert(/Tikish yo'q/.test(await w.tap(-1, gs[0], d('a0'))));           // right, then bets 2
  assert(/Tikish: 2/.test(await w.tap(-1, gs[0], d('b2'))));
  await w.tap(-1, gs[1], d('a1')); await w.tap(-1, gs[1], d('b3'));       // wrong with 3
  await w.tap(-1, gs[1], d('b3'));                                        // the same bet again takes it off
  await w.tap(-1, gs[1], d('b3'));
  assert(/Siz kimning Qorbobosisiz/.test(await w.tap(-1, gs[2], d('sec'))));
  assert.strictEqual(await w.tap(-1, w.user(77, 'Begona'), d('a0')), TEXT.uz.notIn);
  assert.strictEqual(w.queries, q0, 'taps never touch the database');
  await w.tap(-1, gs[2], d('a0')); await w.tap(-1, gs[2], d('x2'));       // right, free guess, with the card
  assert(g.due - w.t <= 6000, 'everyone answered: the reveal comes early');
  await w.run(7000);
  assert.strictEqual(P(gs[0]).orn, 13, 'right with a bet of 2 pays 3');
  assert.strictEqual(P(gs[1]).orn, 7, 'wrong with a bet of 3 costs 3');
  assert.strictEqual(P(gs[2]).orn, 12, 'a free right guess with the card pays 2'); assert.strictEqual(P(gs[2]).card, false);
  assert.strictEqual(P(mh).orn, 12, 'the mehmon gets 1 for each friend who knew');
  const rev = w.last('editMessageText', -1).text;
  assert(/Bildi:/.test(rev) && /Hisob:/.test(rev) && /Ishora/.test(rev), rev); assert(!rev.includes(P(gs[1]).name + ' (−'), 'who missed is not listed');
  assert(!w.last('editMessageText', -1).reply_markup, 'buttons are gone after the reveal');
  // rounds 2 to 7: everybody answers A, no bets; gifts in round 2
  await w.run(9000);
  assert.strictEqual(await w.tap(-1, a, `qb|${g.id}|0|a0`), TEXT.uz.late, 'a button from an old round says so');
  const giver = P(a), friend = g.players.find((p) => p.id === giver.target), before = [giver.orn, friend.orn];
  assert(/yashirincha yuborildi/.test(await w.tap(-1, a, `qb|${g.id}|${g.r}|gift`)));
  assert.strictEqual(await w.tap(-1, a, `qb|${g.id}|${g.r}|gift`), TEXT.uz.gifted);
  assert.deepStrictEqual([giver.orn, friend.orn], [before[0] - 1, before[1] + 1]);
  let sawHelp = false, sawGift = false;
  while (g.r < 7) {
    assert.strictEqual(g.phase, 'round');
    await playRound(w, g, us, [0, 0, 0, 0]);
    await w.run(7000);
    const txt = w.last('editMessageText', -1).text; sawHelp = sawHelp || /Qorbobo yordami/.test(txt); sawGift = sawGift || /yashirincha sovg'a yubordi/.test(txt);
    await w.run(9000);
  }
  assert(sawGift, 'the gift shows as an anonymous line'); assert(sawHelp, 'last place gets help at halfway');
  // round 8, Yangi yil tuni: doubled, no card
  const lastMsg = w.last('sendMessage', -1); assert(/Yangi yil tuni/.test(lastMsg.text)); assert.strictEqual(lastMsg.reply_markup.inline_keyboard[1].length, 3, 'no ×2 button in the last round');
  const m8 = us.find((u) => u.id === g.round.m), g8 = us.filter((u) => u.id !== g.round.m), o8 = g8.map((u) => P(u).orn), om = P(m8).orn;
  await w.tap(-1, m8, d('a1').replace(/\|\d\|/, `|${g.r}|`));
  const dd = (x) => `qb|${g.id}|${g.r}|${x}`;
  assert.strictEqual(await w.tap(-1, g8[0], dd('a1')) !== null, true); await w.tap(-1, g8[0], dd('b3')); assert.strictEqual(await w.tap(-1, g8[0], dd('x2')), TEXT.uz.cardLast);
  await w.tap(-1, g8[1], dd('a0')); await w.tap(-1, g8[1], dd('b1'));
  await w.tap(-1, g8[2], dd('a1'));
  await w.run(7000);
  assert.strictEqual(P(g8[0]).orn, o8[0] + 8, 'last round: right with 3 pays (3+1)×2');
  assert.strictEqual(P(g8[1]).orn, Math.max(0, o8[1] - 2), 'last round: wrong with 1 costs 2');
  assert.strictEqual(P(g8[2]).orn, o8[2] + 2); assert.strictEqual(P(m8).orn, om + 2, 'the mehmon is never doubled');
  // the last question, then the end
  await w.run(9000); assert.strictEqual(g.phase, 'final');
  const fin = w.last('sendMessage', -1); assert(/Oxirgi savol/.test(fin.text)); assert.strictEqual(fin.reply_markup.inline_keyboard.flat().length, 4);
  const helperOf = (u) => g.players.findIndex((p) => p.target === u.id), self = g.players.findIndex((p) => p.id === a.id);
  assert.strictEqual(await w.tap(-1, a, `qb|${g.id}|F|${self}`), TEXT.uz.finalSelf);
  assert(/Tanlovingiz/.test(await w.tap(-1, a, `qb|${g.id}|F|${helperOf(a)}`)));
  const pre = Object.fromEntries(g.players.map((p) => [p.id, p.orn]));
  await w.run(31000);
  assert(!w.game(-1), 'the game is over');
  const end = w.last('sendMessage', -1); assert(/O'yin tugadi/.test(end.text) && /G'olib/.test(end.text) && /Guruh archasi: 1 ta/.test(end.text), end.text);
  assert(/✅/.test(end.text) && /Qorbobosini topganlar: Nurbek/.test(end.text), 'the right final guess is marked');
  assert(/startgroup=qb/.test(JSON.stringify(end.reply_markup)));
  const ranked = Object.entries(pre).sort((x, y) => y[1] - x[1]).map((x) => Number(x[0]));
  for (const p of g.players) { assert.strictEqual(p.orn - pre[p.id], ranked.indexOf(p.target) < 2 ? 3 : 0, 'the secret friend bonus'); }
  assert.strictEqual(w.db.groups.get(-1).data.orn, 1); assert.strictEqual(w.db.groups.get(-1).data.games, 1);
  assert.deepStrictEqual([w.stats.qb_lobby, w.stats.qb_start, w.stats.qb_finish, w.stats.qb_players], [1, 1, 1, 4]);
  assert(/Sizni eng yaxshi bilgan/.test(await w.tap(-1, a, `qb|${g.id}|E|me`)));
  // "play again": the first tap opens a lobby, the second joins it
  await w.tap(-1, b, `qb|${g.id}|E|again`); const g2 = w.game(-1); assert(g2 && g2.phase === 'lobby' && g2.starter === b.id);
  assert.strictEqual(await w.tap(-1, c, `qb|${g.id}|E|again`), TEXT.uz.joined);
  // per group, Telegram calls stayed far below 20 a minute
  const perMin = {}; for (const cl of w.calls) { if (cl.method === 'sendMessage' || cl.method === 'editMessageText') { perMin[cl.body.chat_id] = (perMin[cl.body.chat_id] || 0) + 1; } }
  assert(perMin[-1] / 10 < 6, 'about ' + perMin[-1] + ' messages and edits in about ten minutes');
});

test('a clue never names the Qorbobo: it always fits at least two possible players', async () => {
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const w = world({ random: rnd }); await w.boot('on'); let clues = 0;
  for (let n = 0; n < 40; n++) {
    const chat = -300 - n, size = 4 + (n % 5), us = Array.from({ length: size }, (_, i) => w.user(n * 100 + i + 5000, 'N' + n + 'x' + i));
    const g = await lobby(w, chat, us); await w.tap(chat, us[0], `qb|${g.id}|L|go`); await w.run(4000);
    while (w.game(chat) && g.phase !== 'final') {
      if (g.phase !== 'round') { await w.run(1000); continue; }
      const mh = g.round.m, truth = Math.floor(rnd() * 3), picks = {};
      for (const u of us) { if (u.id === mh) { await w.tap(chat, u, `qb|${g.id}|${g.r}|a${truth}`); } else if (rnd() < 0.85) { picks[u.id] = Math.floor(rnd() * 3); await w.tap(chat, u, `qb|${g.id}|${g.r}|a${picks[u.id]}`); } }
      await w.run(41000);
      const txt = w.last('editMessageText', chat).text, c = /Ishora · (\S+): uning Qorbobosi bu raundda (to'g'ri topdi|adashdi|javob bermadi)/.exec(txt);
      if (c) {
        clues++;
        const about = g.players.find((p) => p.name === c[1]), kind = (p) => (picks[p.id] === undefined ? 'javob bermadi' : picks[p.id] === truth ? "to'g'ri topdi" : 'adashdi');
        const fits = g.players.filter((p) => p.id !== mh && p.id !== about.id && kind(p) === c[2]);
        assert(fits.length >= 2, 'the clue fits only ' + fits.length); assert(fits.some((p) => p.target === about.id), 'and it is true');
      }
    }
    await w.cmd(chat, us[0], '/qorbobo_stop');
  }
  assert(clues > 100, 'clues were given: ' + clues);
});

test('three players: no clue and no final question; the third player may be Russian', async () => {
  const w = world(); await w.boot('on'); const us = [w.user(10, 'Nurbek'), w.user(11, 'Aziz'), w.user(12, 'Olga', 'ru')];
  const g = await lobby(w, -1, us).catch(() => null) || w.game(-1);
  await w.tap(-1, us[0], `qb|${g.id}|L|go`); await w.run(4000);
  assert(/Вы гость|Догадка/.test(await w.tap(-1, us[2], `qb|${g.id}|0|a0`)), 'her popup is in Russian');
  for (let r = 0; r < 8; r++) { await playRound(w, g, us, [0, 0, 0]); await w.run(7000); assert(!/Ishora/.test(w.last('editMessageText', -1).text)); await w.run(9000); }
  assert(!w.game(-1)); assert(/O'yin tugadi/.test(w.last('sendMessage', -1).text)); assert(!w.calls.some((c) => /Oxirgi savol/.test((c.body.text || ''))));
});

test('people who stop answering: the round is cancelled, they are skipped, the game ends when nobody is left', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4);
  const g = await lobby(w, -1, us); await w.tap(-1, us[0], `qb|${g.id}|L|go`); await w.run(4000);
  const mh = g.round.m; await playRound(w, g, us.filter((u) => u.id !== mh), [0, 0, 0]);
  await w.run(41000); assert(/javob bermadi, raund bekor qilindi/.test(w.last('editMessageText', -1).text));
  assert(g.players.every((p) => p.orn === 10), 'a cancelled round moves no ornaments'); assert.strictEqual(g.players.find((p) => p.id === mh).away, 2);
  await w.run(9000); assert.notStrictEqual(g.round.m, mh, 'the sleeping mehmon is skipped');
  await w.run(41000 + 9000 + 41000); await w.run(20000);
  assert(!w.game(-1), 'nobody taps any more: the game ends'); assert(/to'xtatildi/.test(w.last('sendMessage', -1).text));
});

test('/qorbobo_stop: only the starter or a group admin, and the game ends with a result', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4);
  const g = await lobby(w, -1, us); await w.tap(-1, us[0], `qb|${g.id}|L|go`); await w.run(4000);
  await playRound(w, g, us, [0, 0, 0, 0]); await w.run(7000);
  await w.cmd(-1, us[2], '/qorbobo_stop'); assert(w.game(-1)); assert.strictEqual(w.last('sendMessage', -1).text, TEXT.uz.onlyStarter);
  await w.cmd(-1, us[0], '/qorbobo_stop'); assert(!w.game(-1)); assert(/to'xtatildi/.test(w.last('sendMessage', -1).text) && /Yakuniy hisob/.test(w.last('sendMessage', -1).text));
  assert(!/Guruh archasi/.test(w.last('sendMessage', -1).text), 'a stopped game hangs no ornament');
});

test('restart in the middle of a round: the game is saved, resumes with the same mehmon and finishes', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 5);
  const g = await lobby(w, -1, us); await w.tap(-1, us[0], `qb|${g.id}|L|go`); await w.run(4000);
  await playRound(w, g, us, [0, 0, 0, 0, 0]); await w.run(7000); await w.run(9000);
  assert.strictEqual(g.r, 1); const mh = g.round.m, scores = g.players.map((p) => p.orn);
  await playRound(w, g, us.slice(0, 2), [1, 1]);
  await w.qb.shutdown();                       // the server stops here
  w.t += 15000; await w.boot();                // and a new one starts
  const g2 = w.game(-1); assert(g2 && g2 !== g, 'the game came back from the database');
  assert.deepStrictEqual(g2.players.map((p) => p.orn), scores, 'scores are as they were');
  assert.strictEqual(w.last('sendMessage', -1).text, TEXT.uz.resumed);
  await w.run(5000); assert.strictEqual(g2.phase, 'round'); assert.strictEqual(g2.r, 1); assert.strictEqual(g2.round.m, mh, 'the same mehmon gets the round again');
  assert.strictEqual(await w.tap(-1, us[0], `qb|${g.id}|1|a0`) !== TEXT.uz.late, true);
  for (let r = 1; r < 8; r++) { await playRound(w, g2, us, [0, 0, 0, 0, 0]); await w.run(7000); await w.run(9000); }
  await w.run(31000); assert(!w.game(-1)); assert(/O'yin tugadi/.test(w.last('sendMessage', -1).text));
  // a lobby survives a restart too
  await w.cmd(-5, w.user(60, 'Yangi'), '/qorbobo'); await w.qb.shutdown(); await w.boot();
  assert.strictEqual(w.game(-5).phase, 'lobby'); assert.strictEqual(await w.tap(-5, w.user(61, 'Ikki'), `qb|${w.game(-5).id}|L|join`), TEXT.uz.joined);
});

test('Telegram says slow down or the bot is removed: one retry, then the game lets go cleanly', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 3);
  const g = await lobby(w, -1, us); let once = true;
  w.fail = (method) => { if (method === 'sendMessage' && once) { once = false; return { ok: false, error_code: 429, parameters: { retry_after: 2 }, description: 'Too Many Requests' }; } return null; };
  await w.tap(-1, us[0], `qb|${g.id}|L|go`); await w.run(8000);
  assert.strictEqual(g.phase, 'round', 'the round message went out on the second try'); assert.strictEqual(w.qb.health().flood, 1);
  w.fail = (method) => (method === 'sendMessage' || method === 'editMessageText' ? { ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the supergroup chat' } : null);
  await w.run(41000); assert(!w.game(-1), 'the bot was removed: the game is dropped'); w.fail = null;
  await w.cmd(-2, us[0], '/qorbobo'); assert(w.game(-2), 'its players are free again');
});

test('Kun savoli: an admin turns it on, one question at 12:00, the answer at 21:00, and it stops after two silent days', async () => {
  const w = world(); await w.boot('on'); const us = U(w, 4); w.admins.set(-1, [us[0].id]);
  await w.cmd(-1, us[1], '/kunsavoli'); assert.strictEqual(w.last('sendMessage', -1).text, TEXT.uz.onlyAdmin);
  await w.cmd(-1, us[0], '/kunsavoli'); assert(/Kun savoli yoqildi/.test(w.last('sendMessage', -1).text) && /kamida 3/.test(w.last('sendMessage', -1).text));
  for (const u of us) { assert.strictEqual(await w.tap(-1, u, 'qd|join|x'), TEXT.uz.dailyJoined); }
  const n0 = w.calls.length; await w.run(2 * 3600000); // 09:00 to 11:00 UTC is 14:00 to 16:00 in Tashkent: inside the window
  const post = w.calls.slice(n0).filter((c) => c.method === 'sendMessage'); assert.strictEqual(post.length, 1, 'exactly one question a day'); assert(/Kun savoli/.test(post[0].body.text));
  const grp = w.qb._groups.get(-1), ds = grp.d.ds, day = ds.day, mh = us.find((u) => u.id === ds.m), others = us.filter((u) => u.id !== ds.m);
  assert(/bugungi mehmonsiz/.test(await w.tap(-1, mh, `qd|${day}|a1`)));
  assert(/Taxminingiz/.test(await w.tap(-1, others[0], `qd|${day}|a1`))); await w.tap(-1, others[1], `qd|${day}|a0`);
  assert(/Taxminingiz/.test(await w.tap(-1, w.user(88, 'Yangi'), `qd|${day}|a1`)), 'anyone in the group can answer');
  await w.run(5 * 3600000 + 60000);          // past 21:00 Tashkent
  const rev = w.last('editMessageText', -1).text; assert(/Javob:/.test(rev) && /Bildi: /.test(rev) && /Yangi/.test(rev) && /Guruh archasi: 1 ta/.test(rev), rev);
  assert.strictEqual(await w.tap(-1, others[2], `qd|${day}|a0`), TEXT.uz.dailyClosed);
  assert.strictEqual(w.db.groups.get(-1).data.members[others[0].id].p, 1);
  // two days with no taps at all: it switches itself off
  await w.run(24 * 3600000); await w.run(24 * 3600000);
  assert.strictEqual(w.qb._groups.get(-1).daily, false); assert(/to'xtatildi/.test(w.last('editMessageText', -1).text));
  const n1 = w.calls.length; await w.run(24 * 3600000); assert.strictEqual(w.calls.slice(n1).filter((c) => c.method === 'sendMessage').length, 0, 'and stays quiet');
});

test('200 random games with random and wrong taps: nothing breaks, nobody goes below zero', async () => {
  let seed = 99; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const w = world({ random: rnd }); await w.boot('on');
  const acts = ['a0', 'a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'x2', 'sec', 'gift', 'a9', 'zz'];
  for (let n = 0; n < 200; n++) {
    const chat = -1000 - n, size = 3 + Math.floor(rnd() * 8), us = Array.from({ length: size }, (_, i) => w.user(n * 100 + i + 1000, 'P' + i, ['uz', 'ru', 'en'][i % 3]));
    await w.cmd(chat, us[0], '/qorbobo'); const g = w.game(chat);
    for (const u of us.slice(1)) { await w.tap(chat, u, `qb|${g.id}|L|join`); }
    await w.tap(chat, us[0], `qb|${g.id}|L|go`);
    let guard = 0;
    while (w.game(chat) && guard++ < 400) {
      const cur = w.game(chat);
      if (cur.phase === 'round') { for (let k = 0; k < size * 3; k++) { const u = us[Math.floor(rnd() * size)]; if (rnd() < 0.85) { await w.tap(chat, u, `qb|${g.id}|${cur.r}|${acts[Math.floor(rnd() * acts.length)]}`); } } }
      if (cur.phase === 'final') { for (const u of us) { await w.tap(chat, u, `qb|${g.id}|F|${Math.floor(rnd() * (size + 1))}`); } }
      await w.run(3000);
      for (const p of cur.players) { assert(p.orn >= 0 && Number.isInteger(p.orn), 'ornaments stay whole and never negative'); }
    }
    assert(!w.game(chat), 'game ' + n + ' ended');
    const end = w.last('sendMessage', chat); assert(end.text.length < 4096);
  }
  const texts = w.calls.filter((c) => c.body.text).map((c) => c.body.text); assert(texts.every((t) => t.length <= 4096 && !/undefined|NaN|\[object/.test(t)), 'no broken text anywhere');
  assert(w.calls.filter((c) => c.method === 'answerCallbackQuery').every((c) => !c.body.text || c.body.text.length <= 200));
});

test('load: 500 games of eight at once, every tap answered in a few milliseconds', async () => {
  const w = world(); await w.boot('on'); const all = [];
  for (let n = 0; n < 500; n++) {
    const chat = -5000 - n, us = Array.from({ length: 8 }, (_, i) => w.user(n * 10 + i + 100000, 'P' + i));
    await w.cmd(chat, us[0], '/qorbobo'); const g = w.game(chat);
    for (const u of us.slice(1)) { await w.tap(chat, u, `qb|${g.id}|L|join`); }
    await w.tap(chat, us[0], `qb|${g.id}|L|go`); all.push({ chat, us, g });
  }
  await w.run(4000); assert.strictEqual([...w.qb._games.values()].filter((g) => g.phase === 'round').length, 500);
  const q0 = w.queries; let taps = 0, worst = 0; const t0 = process.hrtime.bigint();
  for (const x of all) { for (const u of x.us) { for (const act of ['a0', 'b2']) { const s = process.hrtime.bigint(); await w.tap(x.chat, u, `qb|${x.g.id}|0|${act}`); worst = Math.max(worst, Number(process.hrtime.bigint() - s) / 1e6); taps++; } } }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.strictEqual(w.queries, q0, '8,000 taps, zero queries');
  const s1 = process.hrtime.bigint(); await w.run(7000); const tickMs = Number(process.hrtime.bigint() - s1) / 1e6 / 7;
  console.log(`      ${taps} taps in ${ms.toFixed(0)} ms (${(ms / taps).toFixed(3)} ms each, slowest ${worst.toFixed(2)} ms) · a tick over 500 games, reveal included: ${tickMs.toFixed(1)} ms`);
  assert(ms / taps < 1, 'a tap costs under a millisecond of server time'); assert(tickMs < 500);
  assert.strictEqual([...w.qb._games.values()].filter((g) => g.r === 1).length, 500, 'all 500 revealed');
});

(async () => {
  let bad = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok  ' + name); } catch (e) { bad++; console.log('FAIL  ' + name + '\n      ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(bad ? `\n${bad} of ${tests.length} failed` : `\nall ${tests.length} passed`);
  process.exit(bad ? 1 : 0);
})();
