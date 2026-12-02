// The day in numbers and the morning message, against a pretend database and a pretend Telegram: node test/daily.test.js
'use strict';
const assert = require('assert');
const { create } = require('../src/daily.js');

// Tashkent time → the moment
const at = (day, hh, mm) => Date.parse(`${day}T${String(hh).padStart(2, '0')}:${String(mm || 0).padStart(2, '0')}:00Z`) - 5 * 3600000;

function world(over) {
  const w = Object.assign({ t: at('2026-12-03', 7, 0), settings: new Map(), days: [], hours: [], night: [], tops: new Map(), blocked: new Set(), slowOnce: new Set(),
    calls: [], gone: [], stats: {}, users: 1500000, ownTree: null, queries: [] }, over || {});
  w.q = async (sql, p) => {
    const s = sql.replace(/\s+/g, ' ');
    w.queries.push(s);
    if (/FROM settings/.test(s)) { return { rows: [...w.settings].filter(([k]) => p ? true : true).map(([key, value]) => ({ key, value })) }; }
    if (/INTO settings/.test(s)) { w.settings.set(p[0], p[1]); return { rows: [] }; }
    if (/FROM stat_days/.test(s)) { return { rows: w.days.filter((r) => r.day >= p[0]) }; }
    if (/FROM stat_hours/.test(s)) { return { rows: w.hours.filter((r) => r.day >= p[0]) }; }
    if (/WITH night/.test(s)) { w.window = p; return { rows: w.night.map((x) => Object.assign({}, x)) }; }
    if (/SELECT name, score FROM plays/.test(s)) { return { rows: w.tops.has(p[0]) ? [w.tops.get(p[0])] : [] }; }
    if (/UPDATE users SET can_notify=FALSE/.test(s)) { w.gone.push(...p[0]); return { rows: [] }; }
    if (/FROM trees t JOIN users u/.test(s)) { return { rows: w.ownTree ? [w.ownTree] : [] }; }
    if (/AND NOT EXISTS \(SELECT 1 FROM trees n/.test(s)) { w.pages = (w.pages || 0) + 1; return { rows: (w.allOwners || []).filter((o) => o.tree_id < p[0]).sort((a, b) => b.tree_id - a.tree_id).slice(0, p[1]).map((o) => ({ owner_id: String(o.owner_id), tree_id: o.tree_id, code: o.code })) }; }
    if (/SELECT id, lang FROM users WHERE id = ANY/.test(s)) { return { rows: (w.allOwners || []).filter((o) => p[0].map(String).includes(String(o.owner_id)) && !o.off).map((o) => ({ id: String(o.owner_id), lang: o.lang })) }; }
    if (/FROM plays WHERE tree_id = ANY/.test(s)) { w.since = p[1]; return { rows: (w.allOwners || []).filter((o) => p[0].includes(o.tree_id) && o.st).map((o) => Object.assign({ tree_id: o.tree_id }, o.st)) }; }
    throw new Error('unexpected query: ' + s);
  };
  w.tg = { call: async (method, body) => {
    w.calls.push({ method, body });
    if (w.slowOnce.has(body.chat_id)) { w.slowOnce.delete(body.chat_id); return { ok: false, error_code: 429, parameters: { retry_after: 2 }, description: 'Too Many Requests' }; }
    if (w.blocked.has(body.chat_id)) { return { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }; }
    return { ok: true, result: { message_id: 1 } };
  } };
  w.boot = async () => {
    w.d = create({ q: w.q, tg: w.tg, admins: new Set(['1']), extraButton: (lang) => (lang === 'en' ? null : { text: 'QB ' + lang, callback_data: 'qb|0|P|go' }), now: () => w.t, sleep: w.clock ? (ms) => new Promise((r) => w.timers.push([w.t + ms, r])) : async (ms) => { w.t += ms; await new Promise((r) => setImmediate(r)); }, stat: (k, n) => { w.stats[k] = (w.stats[k] || 0) + (n || 1); },
      appUrl: () => 'https://archa.site', rate: 3, users: () => w.users });
    await w.d.load();
    return w.d;
  };
  w.say = (text, from) => w.d.command({ chat: { id: from || 1, type: 'private' }, from: { id: from || 1 }, text });
  w.sent = () => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id !== 1);
  w.toAdmin = () => w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 1).map((c) => c.body.text);
  /** runs the half-minute tick until the clock passes ms, letting the sending finish */
  w.timers = [];
  w.run = async (ms) => { const end = w.t + ms; while (w.t < end) { await w.d.tick(); for (let i = 0; i < 400; i++) { await new Promise((r) => setImmediate(r)); } w.t += w.clock ? 1000 : 30000; const due = w.timers.filter((x) => x[0] <= w.t); w.timers = w.timers.filter((x) => x[0] > w.t); due.forEach((x) => x[1]()); } };
  return w;
}
const owners = (n, base) => Array.from({ length: n }, (_, i) => ({ owner_id: String((base || 100) + i), tree_id: 1000 + i, code: 'T' + i, lang: ['uz', 'ru', 'en'][i % 3], n: i + 1 }));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the day in numbers: players today against yesterday at the same minute, where today is heading, the growth engine and the leaks', async () => {
  const w = world({ t: at('2026-12-03', 21, 30) });
  // yesterday: 400,000 new players, 20,000 an hour from 00:00 on 1,000,000; today 24,000 an hour from 1,400,000
  for (let h = 0; h < 24; h++) { w.hours.push({ day: '2026-12-02', hour: h, type: 'users', n: 1000000 + h * 400000 / 24 }); w.hours.push({ day: '2026-12-02', hour: h, type: 'new_user', n: 10000 }); }
  for (let h = 0; h <= 21; h++) { w.hours.push({ day: '2026-12-03', hour: h, type: 'users', n: 1400000 + h * 24000 }); w.hours.push({ day: '2026-12-03', hour: h, type: 'new_user', n: h === 20 ? 30000 : 12000 }); }
  w.users = 1400000 + 21.5 * 24000;
  w.days = [
    { day: '2026-12-02', type: 'new_user', n: 240000 }, { day: '2026-12-02', type: 'tree_create', n: 96000 }, { day: '2026-12-02', type: 'share', n: 100000 }, { day: '2026-12-02', type: 'copy_link', n: 50000 }, { day: '2026-12-02', type: 'play_finish', n: 384000 },
    { day: '2026-12-03', type: 'new_user', n: 270000 }, { day: '2026-12-03', type: 'tree_create', n: 120000 }, { day: '2026-12-03', type: 'share', n: 150000 }, { day: '2026-12-03', type: 'copy_link', n: 30000 }, { day: '2026-12-03', type: 'play_finish', n: 500000 },
    { day: '2026-12-03', type: 'join_gate', n: 160000 }, { day: '2026-12-03', type: 'join_ok', n: 115000 }, { day: '2026-12-03', type: 'igf_tap', n: 46000 }, { day: '2026-12-03', type: 'igf_done', n: 17000 },
    { day: '2026-12-03', type: 'morning_sent', n: 50000 }, { day: '2026-12-03', type: 'morning_open', n: 12500 }];
  await w.boot();
  const r = await w.d.report();
  // today: 21.5 hours × 24,000 = 516,000. Yesterday by 21:30: 21.5 × 16,667 = 358,333. Yesterday all day 400,000.
  assert(/Players today: <b>516,000<\/b> · yesterday by now 358,333 \(<b>\+44%<\/b>\)/.test(r), r);
  assert(/yesterday all day 400,000 · today is heading for about <b>576,000<\/b>/.test(r), r);
  // new accounts: today 270,000 against yesterday's 21 hours × 10,000 + half of the 22nd = 215,000
  assert(/New accounts: <b>270,000<\/b> · yesterday by now 215,000 \(\+26%\)/.test(r), r);
  assert(/new account makes a tree: 44% · 40%/.test(r), r);
  assert(/shares and links per new tree: 1\.50 · 1\.56/.test(r), r);
  assert(/friends finishing per new tree: 4\.2 · 4\.0/.test(r), r);
  assert(/channel gate: shown 160,000, joined 115,000, <b>45,000 did not make a tree<\/b>/.test(r), r);
  assert(/Instagram follow: tapped 46,000, came back 17,000, <b>29,000 lost<\/b>/.test(r), r);
  assert(/Morning message: sent 50,000, opened 12,500 \(25%\)/.test(r), r);
  assert(/Busiest hour today: 20:00 \(30,000 new accounts\)/.test(r), r);
});

test('the first night: no hour-by-hour numbers for yesterday yet, so it says so and compares with all of yesterday', async () => {
  const w = world({ t: at('2026-12-02', 23, 0) });
  w.hours = [{ day: '2026-12-02', hour: 22, type: 'users', n: 1000000 }];
  w.days = [{ day: '2026-12-01', type: 'new_user', n: 328820 }, { day: '2026-12-02', type: 'new_user', n: 450422 }];
  await w.boot();
  const r = await w.d.report();
  assert(/players-today starts at the next midnight/.test(r), r);
  assert(/New accounts: <b>450,422<\/b> · yesterday all day 328,820/.test(r), r);
});

test('the report goes to the admins by itself at 23:58, once', async () => {
  const w = world({ t: at('2026-12-03', 23, 56) });
  await w.boot();
  await w.run(5 * 60000);
  assert.strictEqual(w.toAdmin().filter((x) => /📊/.test(x)).length, 1, 'once');
  const w2 = world({ t: at('2026-12-03', 23, 59), settings: new Map([['report_day', JSON.stringify('2026-12-03')]]) });
  await w2.boot(); await w2.run(60000);
  assert.strictEqual(w2.toAdmin().length, 0, 'not again after a restart');
});

test('the morning message: off until switched on, then at 08:00 one message per owner, in their language, with the news line and a button back', async () => {
  const w = world({ t: at('2026-12-03', 7, 55) });
  w.night = owners(7); w.tops.set(1000, { name: 'Aziz', score: 9 }); w.tops.set(1001, { name: 'Маша', score: 8 }); w.tops.set(1002, { name: 'Tom', score: 10 });
  w.blocked.add(105);
  await w.boot();
  await w.run(20 * 60000);
  assert.strictEqual(w.sent().length, 0, 'off by default: nothing is sent');
  w.t = at('2026-12-03', 7, 50);
  await w.say('/morning on'); await w.say('/morning news uz Bugun yangi: guruhda Qorbobo o\'yini!'); await w.say('/morning news ru Сегодня новое: игра Qorbobo в группах!');
  const status = w.calls[w.calls.length - 1].body.text; assert(/Morning message: ON/.test(status) && /08:00/.test(status), status);
  await w.run(9 * 60000); assert.strictEqual(w.sent().length, 0, 'not before 08:00');
  await w.run(5 * 60000);
  const sent = w.sent();
  assert.strictEqual(sent.length, 7, 'everyone in the overnight list once');
  assert.deepStrictEqual(w.window, ['2026-12-02T19:00:00.000Z', '2026-12-03T03:00:00.000Z'], 'from midnight to 08:00 Tashkent time');
  const uz = sent.find((c) => c.body.chat_id === 100).body, ru = sent.find((c) => c.body.chat_id === 101).body, en = sent.find((c) => c.body.chat_id === 102).body;
  assert.strictEqual(uz.text, "🌅 Xayrli tong! Kechasi archangga 1 ta do'sting o'ynadi.\nEng tepada: Aziz (9/10) 🏆\n\nKim seni eng yaxshi bilishini ko'r 👇\n\n✨ Bugun yangi: guruhda Qorbobo o'yini!");
  assert(/За ночь твою ёлку прошли друзья: 2\.\nНа вершине: Маша \(8\/10\)/.test(ru.text) && /✨ Сегодня новое/.test(ru.text), ru.text);
  assert(/3 friends played your tree overnight\.\nOn top: Tom \(10\/10\)/.test(en.text) && !/✨/.test(en.text), 'no English news line was written: none is added');
  assert.strictEqual(uz.reply_markup.inline_keyboard[0][0].web_app.url, 'https://archa.site/?t=T0&from=morning');
  assert.deepStrictEqual(uz.reply_markup.inline_keyboard[1], [{ text: 'QB uz', callback_data: 'qb|0|P|go' }], 'the game button under the tree one');
  assert.strictEqual(en.reply_markup.inline_keyboard.length, 1, 'no second button when there is none to give');
  assert(!/Eng tepada/.test(sent.find((c) => c.body.chat_id === 103).body.text), 'no top player known: that line is left out');
  assert.deepStrictEqual(w.gone, [105], 'a blocked owner is not messaged again');
  assert.strictEqual(w.stats.morning_sent, 6);
  assert(w.toAdmin().some((x) => /Morning message sent: 6 of 7 · 1 could not be reached/.test(x)), w.toAdmin().join('\n'));
  await w.run(60 * 60000); assert.strictEqual(w.sent().length, 7, 'once a day');
  // the next day, again
  w.t = at('2026-12-04', 8, 0); await w.run(2 * 60000); assert.strictEqual(w.sent().length, 14, 'and again the next morning');
});

test('the morning message: a restart halfway carries on without sending anyone twice; a slow-down from Telegram waits and retries', async () => {
  const w = world({ t: at('2026-12-03', 8, 0) });
  w.night = owners(10); w.slowOnce.add(104);
  w.settings.set('morning', JSON.stringify({ on: true, at: '08:00', news: {} }));
  // a run that stopped after the first four owners
  w.settings.set('morning_run', JSON.stringify({ day: '2026-12-03', from: '2026-12-02T19:00:00.000Z', cut: '2026-12-03T03:00:00.000Z', last: 103, sent: 4, fail: 0, total: 10, done: false }));
  await w.boot(); await w.run(3 * 60000);
  const ids = w.sent().filter((c) => !c.body.text || true).map((c) => c.body.chat_id);
  assert(!ids.some((id) => id < 104), 'nobody from before the restart again');
  assert.deepStrictEqual([...new Set(ids)].sort((a, b) => a - b), [104, 105, 106, 107, 108, 109], 'everyone after it');
  assert.strictEqual(ids.filter((id) => id === 104).length, 2, 'the one Telegram slowed down was tried again');
  const run = JSON.parse(w.settings.get('morning_run')); assert.strictEqual(run.sent, 10); assert(run.done);
});

test('the morning message: switched off halfway stops; not sent at all after noon; a time after noon is refused', async () => {
  const w = world({ t: at('2026-12-03', 8, 0) });
  w.night = owners(60);
  w.settings.set('morning', JSON.stringify({ on: true, at: '08:00', news: {} }));
  await w.boot();
  w.d.tick(); for (let i = 0; i < 12; i++) { await new Promise((r) => setImmediate(r)); }
  await w.say('/morning off'); await w.run(5 * 60000);
  const n = w.sent().length; assert(n > 0 && n < 60, 'stopped partway: ' + n);
  const w2 = world({ t: at('2026-12-03', 12, 5) }); w2.night = owners(3);
  w2.settings.set('morning', JSON.stringify({ on: true, at: '08:00', news: {} }));
  await w2.boot(); await w2.run(5 * 60000); assert.strictEqual(w2.sent().length, 0, 'switched on after noon: tomorrow');
  await w2.say('/morning 13:00'); assert(/before noon/.test(w2.calls[w2.calls.length - 1].body.text));
  await w2.say('/morning 07:30'); assert.strictEqual(JSON.parse(w2.settings.get('morning')).at, '07:30');
});

test('/morning test shows the admin the message in three languages, from their own tree when they have one', async () => {
  const w = world(); w.ownTree = { tree_id: 55, code: 'MINE123', lang: 'uz' }; w.tops.set(55, { name: 'Dilnoza', score: 10 });
  await w.boot(); await w.say('/morning test');
  const mine = w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 1);
  assert.strictEqual(mine.length, 3); assert(/Dilnoza \(10\/10\)/.test(mine[0].body.text) && /MINE123/.test(mine[0].body.reply_markup.inline_keyboard[0][0].web_app.url));
});

test('the tree recap: every owner once, their own numbers, a verdict and a tip; empty trees get a push; picks up after a restart; no morning message that day', async () => {
  const st = (n, night, top, topSc, low, lowSc, avg) => ({ n, night, top, top_sc: topSc, low, low_sc: lowSc, avg });
  const all = [];
  for (let i = 0; i < 450; i++) {
    const o = { owner_id: 1000 + i, tree_id: 5000 + i, code: 'R' + i, lang: ['uz', 'ru', 'en'][i % 3] };
    if (i % 5 === 0) { o.st = st(18, 5, 'Aziz', 10, 'Jasur', 3, 7.2); }
    else if (i % 5 === 1) { o.st = st(6, 0, 'Madina', 6, 'Sardor', 5, 5.333); }
    else if (i % 5 === 2) { o.st = st(1, 1, 'Dilnoza', 9, 'Dilnoza', 9, 9); }
    else if (i % 5 === 3) { o.st = st(4, 0, 'Bek', 9, 'Lola', 8, 8.5); }
    if (i === 7) { o.off = true; } // can't be messaged: skipped
    all.push(o);
  }
  const w = world({ t: at('2026-12-03', 7, 0), allOwners: all, clock: true });
  w.blocked.add(1004); w.slowOnce.add(1010);
  await w.boot();
  await w.say('/morning on');
  let r = w.toAdmin().pop();
  await w.say('/recap 08:00');
  r = w.toAdmin().pop(); assert(/Planned for 2026-12-03 08:00/.test(r) && /morning message is skipped/.test(r), r);
  await w.say('/recap test');
  const tests = w.calls.filter((c) => c.body.chat_id === 1 && /^\[test/.test(c.body.text || ''));
  assert.strictEqual(tests.length, 9, 'five in Uzbek, two each in Russian and English');
  assert(/\[test · uz · empty tree\]\n\n🎄 archang hali bo'm-bo'sh turibdi\n/.test(tests[4].body.text));
  await w.run(59 * 60000); assert.strictEqual(w.sent().length, 0, 'nothing before 08:00');
  await w.run(90000); // 08:00, sending, three a second here
  const half = w.sent().length; assert(half > 0 && half < 449, 'sending: ' + half);
  // a restart in the middle: a new copy picks up from the saved place
  w.d = null; // the old process is gone
  const w2 = Object.assign(world({ t: w.t, allOwners: all, clock: true }), { settings: w.settings, calls: w.calls }); w2.blocked.add(1004);
  await w2.boot(); await w2.run(10 * 60000);
  const sent = w2.sent(), ids = sent.map((c) => c.body.chat_id);
  { const seen = new Set(), dup = ids.filter((x) => seen.has(x) || !seen.add(x)).filter((x) => x !== 1010); // 1010 was asked to slow down once, then sent
    assert(dup.length <= 3, 'a restart can repeat at most the one second of messages that was in flight: ' + dup); }
  assert.strictEqual(new Set(ids).size, 449, 'everyone but the one who cannot be messaged');
  assert(!ids.includes(1007));
  const by = (id) => sent.filter((c) => c.body.chat_id === id).pop().body;
  assert.strictEqual(by(1000).text, "🎄 archangning hisoboti keldi!\n\n18 ta do'sting o'ynadi (kechasi +5)\nseni eng yaxshi biladi: Aziz, 10/10\neng kam biladi: Jasur, 3/10\no'rtacha: 7.2/10\n\nyomon emas, lekin hali ochilmagan sirlaring bor ekan 😎\n\nmaslahat: Jasur bilan bir choy ichib, yaxshilab gaplashib ol 😂");
  assert(/лучше всех тебя знает: Madina, 6\/10/.test(by(1001).text) && /в среднем: 5\.3\/10/.test(by(1001).text) && /наполовину/.test(by(1001).text), by(1001).text);
  assert(/one loyal friend so far: Dilnoza got 9\/10/.test(by(1002).text) && !/overnight/.test(by(1002).text), by(1002).text);
  assert(!/knows you least|хуже всех|eng kam/.test(by(1003).text), 'with only 4 friends who all did well, no "knows you least" shame line... ' + by(1003).text);
  assert(/^🎄 archang hali bo'm-bo'sh turibdi\n/.test(by(1009).text) && by(1009).reply_markup.inline_keyboard.length === 1, 'an empty tree: the push, only the tree button');
  assert.strictEqual(by(1000).reply_markup.inline_keyboard[1][0].text, 'QB uz', 'friends play: the game button too');
  assert.strictEqual(by(1000).reply_markup.inline_keyboard[0][0].web_app.url, 'https://archa.site/?t=R0&from=recap');
  assert.deepStrictEqual([...w.gone, ...w2.gone], [1004], 'blocked: never messaged again');
  assert.strictEqual(w2.since, '2026-12-02T19:00:00.000Z', '"overnight" means since midnight Tashkent time');
  assert(w2.toAdmin().some((x) => /Tree recap sent: 448 owners · 1 could not be reached/.test(x)), w2.toAdmin().join('\n'));
  assert(!w2.queries.some((x) => /WITH night/.test(x)), 'no morning message on the recap day');
});

test('/recap stop halts it, /recap now carries on from there', async () => {
  const all = Array.from({ length: 600 }, (_, i) => ({ owner_id: 2000 + i, tree_id: 6000 + i, code: 'S' + i, lang: 'uz' }));
  const w = world({ t: at('2026-12-03', 14, 0), allOwners: all, clock: true });
  await w.boot();
  await w.say('/recap now'); await w.run(10000);
  const before = w.sent().length; assert(before > 0 && before < 600, 'partly sent: ' + before);
  await w.say('/recap stop'); const atStop = w.sent().length; await w.run(10 * 60000);
  const stopped = w.sent().length; assert(stopped < 600 && stopped <= atStop + 3, 'stopped before the end: ' + stopped);
  await w.say('/recap now'); await w.run(10 * 60000);
  const ids = w.sent().map((c) => c.body.chat_id);
  assert.strictEqual(ids.length, 600); assert.strictEqual(new Set(ids).size, 600, 'carried on, nobody twice');
});

test('/recap 08:00 200: the newest owners first, stops at the number; /recap next carries on with the older ones, nobody twice', async () => {
  const all = Array.from({ length: 500 }, (_, i) => ({ owner_id: 3000 + i, tree_id: 7000 + i, code: 'N' + i, lang: 'uz' }));
  const w = world({ t: at('2026-12-03', 7, 0), allOwners: all, clock: true });
  await w.boot();
  await w.say('/recap 08:00 200');
  assert(/Planned for 2026-12-03 08:00 Tashkent time, to the 200 newest owners/.test(w.toAdmin().pop()));
  await w.run(65 * 60000);
  const first = w.sent().map((c) => c.body.chat_id);
  assert.strictEqual(first.length, 200);
  assert.deepStrictEqual([Math.max(...first), Math.min(...first)], [3499, 3300], 'the 200 newest trees');
  assert(w.toAdmin().some((x) => /Tree recap sent: 200 owners, the newest ones/.test(x) && /\/recap next/.test(x)));
  await w.say('/recap next now'); await w.run(10 * 60000);
  const ids = w.sent().map((c) => c.body.chat_id);
  assert.strictEqual(ids.length, 500); assert.strictEqual(new Set(ids).size, 500, 'the rest, nobody twice');
  assert(w.toAdmin().some((x) => /Tree recap sent: 300 owners, that is everyone/.test(x)));
  await w.say('/recap next now'); assert(/already reached everyone/.test(w.toAdmin().pop()));
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok  ' + name); } catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.stack || e).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(failed ? `\n${failed} of ${tests.length} failed` : `\nall ${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
