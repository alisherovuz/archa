// How Qorbobo holds up when many groups play at once, against a pretend Telegram that enforces Telegram's limits:
//   node test/qorbobo.load.js [games=300] [spreadMinutes=5]
// Telegram (as documented for bots): about 30 messages a second in all, and 20 a minute in any one group. Past that it
// answers 429 "retry after N". Edits are counted like messages. Time is simulated, so ten minutes of play take seconds.
'use strict';
const { create } = require('../src/qorbobo.js');

const GAMES = Number(process.argv[2] || 300), SPREAD = Number(process.argv[3] || 5) * 60000;
const GLOBAL = 30, PER_CHAT = 20;
let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

// ── simulated clock: sleeps and taps are timers, the loop moves time forward 100 ms at a time ──
let T = Date.UTC(2026, 11, 3, 14, 0, 0);
const timers = []; // [at, fn]
const later = (ms, fn) => timers.push([T + ms, fn]);
const sleep = (ms) => new Promise((res) => later(ms, res));

// ── pretend Telegram ──
const sent = [], perChat = new Map(), st = { calls: 0, r429: 0, msgs: 0 };
const qMid = new Map(); // message id → game info, so players can "see" a question
let mid = 1000;
function limited(chat) {
  while (sent.length && sent[0] <= T - 1000) { sent.shift(); }
  if (sent.length >= GLOBAL) { return 1; }
  const a = perChat.get(chat) || []; while (a.length && a[0] <= T - 60000) { a.shift(); }
  perChat.set(chat, a);
  if (a.length >= PER_CHAT) { return Math.ceil((a[0] + 60000 - T) / 1000); }
  return 0;
}
const players = new Map(); // chat → [users]
const tg = { call: async (method, body) => {
  st.calls++;
  if (method === 'answerCallbackQuery' || method === 'getChatMember') { return { ok: true, result: method === 'getChatMember' ? { status: 'member' } : true }; }
  if (/^(sendMessage|editMessageText)$/.test(method)) {
    const wait = limited(body.chat_id);
    if (wait) { st.r429++; return { ok: false, error_code: 429, description: 'Too Many Requests: retry after ' + wait, parameters: { retry_after: wait } }; }
    sent.push(T); perChat.get(body.chat_id).push(T); st.msgs++;
    const id = method === 'sendMessage' ? ++mid : body.message_id;
    const kb = body.reply_markup && body.reply_markup.inline_keyboard;
    const cbs = kb ? kb.flat().map((b) => b.callback_data).filter(Boolean) : [];
    const ans = cbs.filter((d) => /^qb\|\w+\|\d+\|a\d$/.test(d));
    if (ans.length && method === 'sendMessage') { seeQuestion(body.chat_id, ans); }
    const join = cbs.find((d) => /\|L\|join$/.test(d));
    if (join && method === 'sendMessage') { seeLobby(body.chat_id, join); }
    return { ok: true, result: { message_id: id } };
  }
  return { ok: true, result: true };
} };
const q = async (sql) => (/FROM settings/.test(sql) ? { rows: [{ key: 'qb_mode', value: 'on' }] } : { rows: [] });

const qb = create({ tg, q, admins: new Set(), now: () => T, sleep, random: rnd, botName: 'archa_ai', appLink: 'https://t.me/archa_ai/app', stat: () => {} });
const tap = (chat, from, data) => qb.onUpdate({ callback_query: { id: 'c' + rnd(), from, data, message: { chat: { id: chat, title: 'G' } } } }).catch((e) => console.warn('tap', e.message));

// ── the players: everyone looks at a question 3 to 20 seconds after it appears; a few miss one now and then ──
const shown = new Map(); // chat → [{ at, r }]
function seeQuestion(chat, ans) {
  const us = players.get(chat); if (!us) { return; }
  const r = Number(ans[0].split('|')[2]);
  (shown.get(chat) || shown.set(chat, []).get(chat)).push({ at: T, r });
  for (const u of us) {
    if (u.lazy && rnd() < 0.5) { continue; }
    if (rnd() < 0.08) { continue; }
    later(3000 + rnd() * 17000, () => tap(chat, u, ans[Math.floor(rnd() * ans.length)]));
  }
}
function seeLobby(chat, join) {
  const us = players.get(chat);
  us.slice(1).forEach((u, i) => later(2000 + i * 1500 + rnd() * 3000, () => tap(chat, u, join)));
  later(5000 + us.length * 1500 + 4000, () => tap(chat, us[0], join.replace('|join', '|go')));
}

// ── groups: like the real mix, nearly half are two people, the rest three to six ──
const chats = [];
for (let i = 0; i < GAMES; i++) {
  const chat = -1000000 - i, n = rnd() < 0.45 ? 2 : 3 + Math.floor(rnd() * 4);
  const us = Array.from({ length: n }, (_, j) => ({ id: 10_000_000 + i * 10 + j, first_name: 'P' + j, language_code: 'uz', lazy: rnd() < 0.1 }));
  players.set(chat, us); chats.push(chat);
  later(rnd() * SPREAD, () => qb.onUpdate({ message: { chat: { id: chat, type: 'supergroup', title: 'G' + i }, from: us[0], text: '/qorbobo@archa_ai' } }));
}

(async () => {
  await qb.start(false);
  const t0 = T, end = T + SPREAD + 25 * 60000;
  let lastTick = 0, peakLive = 0;
  while (T < end) {
    T += 100;
    timers.sort((a, b) => a[0] - b[0]);
    while (timers.length && timers[0][0] <= T) { timers.shift()[1](); }
    await new Promise((r) => setImmediate(r));
    if (T - lastTick >= 1000) { lastTick = T; qb.tick(); peakLive = Math.max(peakLive, qb.liveCount()); }
  }
  // a question's "gap": how long after the previous one ended the next appeared (should be the 6 s pause plus a moment)
  const gaps = [];
  for (const [, a] of shown) { for (let i = 1; i < a.length; i++) { gaps.push((a[i].at - a[i - 1].at) / 1000); } }
  gaps.sort((a, b) => a - b);
  const pct = (p) => gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))].toFixed(0) + ' s' : '-';
  const all = [...qb._done.values()];
  const fin = all.filter((g) => g.r >= g.rounds && g.rounds).length;
  const stuck = [...qb._games.values()].length;
  console.log(`${GAMES} groups opening a game over ${SPREAD / 60000} min · at most ${peakLive} games live at once`);
  console.log(`finished ${fin} (${Math.round(fin / GAMES * 100)}%) · ended early ${all.length - fin} · still running or lost ${stuck} · never got a lobby ${GAMES - all.length - stuck}`);
  console.log(`Telegram: ${st.msgs} messages and edits, ${st.r429} "too many requests" (${Math.round(st.r429 / Math.max(1, st.msgs + st.r429) * 100)}%)`);
  console.log(`time from one question to the next: median ${pct(0.5)} · 90% ${pct(0.9)} · worst ${pct(0.999)} (a round is 30 s + 6 s pause)`);
  console.log(`simulated ${Math.round((T - t0) / 60000)} min`);
})();
