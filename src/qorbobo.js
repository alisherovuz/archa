// Qorbobo: a live game for Telegram groups, played with buttons under one message per round.
//
// How it stays light on the server (the tree quiz shares this process):
//  · every tap is answered from memory: no database query on a tap, ever
//  · a game is saved once per round (one small row), so a restart or deploy resumes it
//  · one timer loop for all games (tick), no timer per game
// Everything it needs comes in through create({...}), so it can be moved to its own bot and process later.
'use strict';
const Base = require('../public/questions.js');
const Extra = require('./qorbobo-questions.js');
const TEXT = require('./qorbobo-text.js');

const BANK = Base.list.filter((x) => x.id !== 17).concat(Extra); // 17 is about money: not for groups with teachers and parents
const QBY = new Map(BANK.map((x) => [x.id, x]));
const LETTERS = ['A', 'B', 'C', 'D'];

const DEF = { lobbyMs: 5 * 60000, roundMs: 40000, graceMs: 6000, pauseMs: 8000, finalMs: 30000, min: 3, max: 10, start: 10 };

function create(opts) {
  const tg = opts.tg, q = opts.q, stat = opts.stat || (() => {}), admins = opts.admins || new Set();
  const now = opts.now || (() => Date.now());
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const rnd = opts.random || Math.random;
  const C = Object.assign({}, DEF, opts.config || {});
  const botName = () => (typeof opts.botName === 'function' ? opts.botName() : opts.botName);
  const appLink = () => (typeof opts.appLink === 'function' ? opts.appLink() : opts.appLink);
  const langOf = opts.langOf || ((c) => (c && /^ru|^be|^kk|^ky|^tg/.test(c) ? 'ru' : c && /^uz/.test(c) ? 'uz' : c ? 'en' : 'uz'));

  const games = new Map();   // id → live game
  const byChat = new Map();  // chat id → game id (one game per group)
  const byUser = new Map();  // user id → game id (one game per person)
  const done = new Map();    // id → finished game, kept two hours for "my result"
  const groups = new Map();  // chat id → what we remember about a group (tree, used questions, daily question)
  const adminCache = new Map();
  let mode = 'off';          // off · test (only groups an Archa admin started it in) · on
  const okGroups = new Set();
  const m = { taps: 0, worst: 0, flood: 0 }; // per minute, for the health line
  let lastDaily = 0, lastSave = 0, timer = null;

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const nameOf = (u) => { const n = String((u && u.first_name) || '').replace(/[\u0000-\u001f<>]/g, '').trim(); return [...(n || 'Do\'st')].slice(0, 16).join(''); };
  const T = (lang) => TEXT[lang] || TEXT.uz;
  const shuffle = (a) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const tash = (t) => new Date(t + 5 * 3600000); // Tashkent is UTC+5 all year
  const dayOf = (t) => tash(t).toISOString().slice(0, 10);
  const hhmm = (t) => tash(t).toISOString().slice(11, 16);
  const enabled = (chat) => mode === 'on' || (mode === 'test' && okGroups.has(String(chat)));
  const P = (g, id) => g.players.find((p) => p.id === id);
  const active = (g) => g.players.filter((p) => p.away < 2);
  const to = (x) => (x.thread ? { chat_id: x.chat, message_thread_id: x.thread } : { chat_id: x.chat }); // forum groups: stay in the topic the game started in

  /** Telegram call that waits out one "too many requests" answer instead of dropping a game message. */
  async function api(method, body) {
    for (let i = 0; i < 2; i++) {
      const r = await tg.call(method, body);
      if (r && r.ok) { return r; }
      if (r && r.error_code === 429 && i === 0) { m.flood++; await sleep(Math.min(20, (r.parameters && r.parameters.retry_after) || 3) * 1000 + 200); continue; }
      if (r && /not modified/i.test(r.description || '')) { return { ok: true, result: {} }; }
      return r || { ok: false };
    }
    return { ok: false };
  }
  const gone = (r) => r && (r.error_code === 403 || /chat not found|kicked|not a member|deactivated/i.test(r.description || ''));
  function toast(cb, text, alert) {
    const t0 = now();
    const pr = tg.call('answerCallbackQuery', Object.assign({ callback_query_id: cb.id }, text ? { text: String(text).slice(0, 200) } : {}, alert ? { show_alert: true } : {}));
    Promise.resolve(pr).then(() => { m.worst = Math.max(m.worst, now() - t0); }).catch(() => {});
    return true;
  }

  // ── what we remember about a group ──
  const freshGroup = (chat) => ({ chat: Number(chat), title: '', lang: 'uz', daily: false, dirty: false, d: { games: 0, orn: 0, day: '', today: 0, used: [], members: {}, di: 0, ds: null, ignored: 0 } });
  async function group(chat) {
    const k = Number(chat);
    if (groups.has(k)) { return groups.get(k); }
    const grp = freshGroup(k);
    try {
      const r = (await q('SELECT title, lang, daily, data FROM qb_groups WHERE chat_id=$1', [k])).rows[0];
      if (r) { grp.title = r.title || ''; grp.lang = r.lang || 'uz'; grp.daily = !!r.daily; Object.assign(grp.d, r.data || {}); }
    } catch (e) { console.warn('[qorbobo] group', e.message); }
    if (!groups.has(k)) { groups.set(k, grp); }
    return groups.get(k);
  }
  async function saveGroup(grp) {
    grp.dirty = false;
    await q(`INSERT INTO qb_groups (chat_id, title, lang, daily, data, updated_at) VALUES ($1,$2,$3,$4,$5, now())
             ON CONFLICT (chat_id) DO UPDATE SET title=$2, lang=$3, daily=$4, data=$5, updated_at=now()`,
    [grp.chat, grp.title, grp.lang, grp.daily, JSON.stringify(grp.d)]).catch((e) => { grp.dirty = true; console.warn('[qorbobo] save group', e.message); });
  }
  /** One ornament on the group's tree, two a day at most. */
  function hang(grp) {
    const today = dayOf(now());
    if (grp.d.day !== today) { grp.d.day = today; grp.d.today = 0; }
    if (grp.d.today >= 2) { return false; }
    grp.d.orn++; grp.d.today++; return true;
  }
  function pickQuestion(grp, also) {
    const used = new Set((grp.d.used || []).concat(also || []));
    let pool = BANK.filter((x) => !used.has(x.id));
    if (!pool.length) { grp.d.used = []; pool = BANK.filter((x) => !(also || []).includes(x.id)); if (!pool.length) { pool = BANK; } }
    return pool[Math.floor(rnd() * pool.length)].id;
  }
  const qText = (qid, lang, name) => { const x = QBY.get(qid) || BANK[0], t = x[lang] || x.uz; return { q: t[0].split('{n}').join(name), o: t[1] }; };

  async function isGroupAdmin(chat, uid) {
    if (admins.has(String(uid))) { return true; }
    const k = chat + ':' + uid, c = adminCache.get(k);
    if (c && now() - c.at < 5 * 60000) { return c.ok; }
    const r = await tg.call('getChatMember', { chat_id: chat, user_id: uid });
    const ok = !!(r && r.ok && ['creator', 'administrator'].includes(r.result.status));
    adminCache.set(k, { ok, at: now() });
    if (adminCache.size > 5000) { adminCache.clear(); }
    return ok;
  }

  // ── saving and resuming ──
  const saving = new Map(); // game id → its last write: a game's saves go one after another, so an older one never lands on top of a newer one
  function snapshot(g, status) {
    const args = [g.id, g.chat, status || 'live', JSON.stringify(g, (k, v) => (k === 'busy' ? undefined : v))]; // the state as it is right now
    const p = (saving.get(g.id) || Promise.resolve()).then(() => q(`INSERT INTO qb_games (id, chat_id, status, state, updated_at) VALUES ($1,$2,$3,$4, now())
             ON CONFLICT (id) DO UPDATE SET status=$3, state=$4, updated_at=now()`, args)).catch((e) => console.warn('[qorbobo] snapshot', e.message))
      .finally(() => { if (saving.get(g.id) === p) { saving.delete(g.id); } });
    saving.set(g.id, p);
    return p;
  }
  function forget(g) {
    games.delete(g.id);
    if (byChat.get(g.chat) === g.id) { byChat.delete(g.chat); }
    for (const p of g.players) { if (byUser.get(p.id) === g.id) { byUser.delete(p.id); } }
  }

  // ── lobby ──
  const kbLobby = (g) => { const t = T(g.lang), d = (a) => `qb|${g.id}|L|${a}`; return { inline_keyboard: [[{ text: t.bJoin, callback_data: d('join') }, { text: t.bLeave, callback_data: d('leave') }], [{ text: t.bGo, callback_data: d('go') }, { text: t.bCancel, callback_data: d('x') }]] }; };
  const lobbyText = (g) => T(g.lang).lobby(esc(P(g, g.starter) ? P(g, g.starter).name : '?'), g.players.map((p) => esc(p.name)), C.max, C.min, hhmm(g.due));
  const newPlayer = (u) => ({ id: u.id, name: nameOf(u), lang: langOf(u.language_code), orn: C.start, card: true, right: 0, away: 0, tapped: false, gifted: false, gave: 0, target: null });

  async function openLobby(chat, from, title, lang, thread) {
    if (byChat.has(chat)) { return api('sendMessage', Object.assign(to({ chat, thread }), { text: T(lang || 'uz').busyChat })); }
    if (byUser.has(from.id)) { return api('sendMessage', Object.assign(to({ chat, thread }), { text: T(lang || langOf(from.language_code)).elsewhere })); }
    const id = Math.floor(rnd() * 2176782336).toString(36).padStart(6, '0') + (games.size % 36).toString(36);
    const g = { id, chat, lang: lang || 'uz', phase: 'lobby', due: now() + C.lobbyMs, thread: thread || null, starter: from.id, players: [newPlayer(from)], order: [], mi: 0, r: 0, rounds: 0, msg: null, round: null, gifts: [], used: [], know: {}, fin: {}, ci: 0, dirty: false, edited: now(), created: now() };
    games.set(id, g); byChat.set(chat, id); byUser.set(from.id, id); // taken at once, so two quick /qorbobo make one lobby
    const grp = await group(chat);
    if (title) { grp.title = String(title).slice(0, 80); }
    if (!lang) {
      const u = await q('SELECT lang FROM users WHERE id=$1', [from.id]).catch(() => ({ rows: [] }));
      g.lang = (u.rows[0] && u.rows[0].lang) || langOf(from.language_code);
    }
    grp.lang = g.lang; grp.dirty = true; // its name and language are written with the next save
    const r = await api('sendMessage', Object.assign(to(g), { text: lobbyText(g), parse_mode: 'HTML', reply_markup: kbLobby(g) }));
    if (!r.ok) { forget(g); return r; }
    g.msg = r.result.message_id;
    stat('qb_lobby');
    snapshot(g);
    return r;
  }
  async function lobbyEdit(g) {
    g.dirty = false; g.edited = now();
    if (g.phase !== 'lobby') { return; }
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: lobbyText(g), parse_mode: 'HTML', reply_markup: kbLobby(g) });
    snapshot(g);
  }
  async function closeLobby(g, text) {
    g.phase = 'done'; forget(g);
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text });
    snapshot(g, 'cancelled');
    stat('qb_cancel');
  }
  async function lobbyEnd(g) {
    if (g.players.length >= C.min) { return startGame(g); }
    return closeLobby(g, T(g.lang).tooFew(C.min));
  }
  async function startGame(g) {
    if (g.phase !== 'lobby') { return; }
    g.phase = 'pause'; g.due = now() + 3000;
    const circle = shuffle(g.players.map((p) => p.id)); // a closed circle: everyone helps exactly one friend, nobody helps themselves
    circle.forEach((id, i) => { P(g, id).target = circle[(i + 1) % circle.length]; });
    g.order = shuffle(g.players.map((p) => p.id));
    g.rounds = Math.min(10, Math.max(8, g.players.length));
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: T(g.lang).started(g.players.map((p) => esc(p.name)), C.start), parse_mode: 'HTML' });
    stat('qb_start'); stat('qb_players', g.players.length);
    snapshot(g);
  }

  // ── a round ──
  const isLast = (g) => g.r === g.rounds - 1;
  function kbRound(g) {
    const t = T(g.lang), d = (a) => `qb|${g.id}|${g.r}|${a}`, n = g.round.n;
    const rows = [LETTERS.slice(0, n).map((L, i) => ({ text: L, callback_data: d('a' + i) }))];
    const bets = [1, 2, 3].map((b) => ({ text: t.bBet(b), callback_data: d('b' + b) }));
    if (!isLast(g)) { bets.push({ text: '×2', callback_data: d('x2') }); }
    rows.push(bets);
    rows.push([{ text: t.bSecret, callback_data: d('sec') }, { text: t.bGift, callback_data: d('gift') }]);
    return { inline_keyboard: rows };
  }
  const answered = (g) => (g.round.ans !== null ? 1 : 0) + Object.values(g.round.picks).filter((x) => x.a !== null).length;
  function roundText(g, count) {
    const t = T(g.lang), mh = P(g, g.round.m), qq = qText(g.round.qid, g.lang, esc(mh.name));
    const lines = [t.roundHead(g.r + 1, g.rounds, esc(mh.name))];
    if (isLast(g)) { lines.push(t.lastRound); }
    lines.push('', `<b>${qq.q}</b>`, '', ...qq.o.map((o, i) => `${LETTERS[i]}) ${esc(o)}`), '', t.roundHint(esc(mh.name), Math.round(C.roundMs / 1000)));
    if (count) { lines.push(t.count(answered(g), active(g).length)); }
    return lines.join('\n');
  }
  async function nextRound(g) {
    const act = active(g);
    if (act.length < 2) { return finish(g, 'empty'); }
    let mh = null;
    for (let i = 0; i < g.order.length && !mh; i++) { const p = P(g, g.order[(g.mi + i) % g.order.length]); if (p && p.away < 2) { mh = p; g.mi = (g.mi + i + 1) % g.order.length; } }
    if (g.r % g.players.length === 0) { for (const p of g.players) { p.gifted = false; } } // a new lap: one more secret gift each
    for (const p of g.players) { p.tapped = false; }
    const grp = await group(g.chat);
    const qid = pickQuestion(grp, g.used);
    g.used.push(qid);
    g.round = { m: mh.id, qid, n: qText(qid, g.lang, '').o.length, ans: null, picks: {}, half: 0 };
    const r = await api('sendMessage', Object.assign(to(g), { text: roundText(g, false), parse_mode: 'HTML', reply_markup: kbRound(g) }));
    if (!r.ok) { if (gone(r)) { forget(g); snapshot(g, 'cancelled'); return; } g.phase = 'pause'; g.due = now() + 5000; g.fail = (g.fail || 0) + 1; if (g.fail > 3) { forget(g); snapshot(g, 'cancelled'); } return; }
    g.fail = 0; g.msg = r.result.message_id; g.phase = 'round';
    g.due = now() + C.roundMs; g.round.half = now() + Math.floor(C.roundMs / 2); // the clock starts when the message is really there
  }
  async function counter(g) {
    g.round.half = 0;
    if (g.phase !== 'round' || g.due - now() < 5000 || !answered(g)) { return; }
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: roundText(g, true), parse_mode: 'HTML', reply_markup: kbRound(g) });
  }
  function earlyEnd(g) {
    if (g.round.ans === null) { return; }
    const waiting = active(g).filter((p) => p.id !== g.round.m && !(g.round.picks[p.id] && g.round.picks[p.id].a !== null));
    if (!waiting.length) { g.due = Math.min(g.due, now() + C.graceMs); }
  }
  async function reveal(g) {
    if (g.phase !== 'round') { return; }
    g.phase = 'reveal'; // taps from here on are too late
    const t = T(g.lang), rd = g.round, mh = P(g, rd.m), last = isLast(g), qq = qText(rd.qid, g.lang, esc(mh.name));
    for (const p of g.players) { if (p.tapped) { p.away = 0; } else { p.away++; } }
    const lines = [t.roundHead(g.r + 1, g.rounds, esc(mh.name)), `<b>${qq.q}</b>`, ''];
    const outcome = {}; // user id → right | wrong | silent, for the clue line
    if (rd.ans === null) {
      mh.away = 2; // skipped as mehmon until they tap something again
      lines.push(t.noAnswer(esc(mh.name)));
    } else {
      lines.push(t.answer(esc(mh.name), `${LETTERS[rd.ans]}) ${esc(qq.o[rd.ans])}`));
      const knew = [];
      for (const p of g.players) {
        if (p.id === mh.id) { continue; }
        const pk = rd.picks[p.id];
        if (!pk || pk.a === null) { outcome[p.id] = 'silent'; continue; }
        const ok = pk.a === rd.ans, bet = Math.min(pk.b || 0, p.orn);
        const mult = (last ? 2 : 1) * (pk.x && p.card && !last ? 2 : 1);
        if (pk.x && p.card && !last) { p.card = false; }
        const before = p.orn;
        p.orn = Math.max(0, p.orn + (ok ? bet + 1 : -bet) * mult);
        const k = p.id + ':' + mh.id; g.know[k] = g.know[k] || [0, 0]; g.know[k][1]++;
        if (ok) { p.right++; g.know[k][0]++; knew.push(`${esc(p.name)} (+${p.orn - before}${pk.x && mult > (last ? 2 : 1) ? ', ×2' : ''})`); }
        outcome[p.id] = ok ? 'right' : 'wrong';
      }
      lines.push(knew.length ? t.knew(knew.join(', ')) : t.nobody);
      const right = Object.values(outcome).filter((x) => x === 'right').length, pts = Math.min(4, right);
      if (pts) { mh.orn += pts; lines.push(t.mehmonPts(esc(mh.name), pts, right)); }
    }
    const extra = [];
    if (g.r === Math.floor(g.rounds / 2) - 1) { // halfway: a little help for whoever is last
      const lo = Math.min(...g.players.map((p) => p.orn)), hi = Math.max(...g.players.map((p) => p.orn));
      if (lo < hi) { const helped = g.players.filter((p) => p.orn === lo); for (const p of helped) { p.orn += 3; } extra.push(t.help(helped.map((p) => esc(p.name)).join(', '))); }
    }
    for (const id of g.gifts) { const p = P(g, id); if (p) { extra.push(t.giftLine(esc(p.name))); } }
    g.gifts = [];
    if (g.players.length >= 4 && rd.ans !== null) { // one true clue about somebody's secret Qorbobo, never one that names them outright
      for (let i = 0; i < g.players.length; i++) {
        const about = g.players[(g.ci + i) % g.players.length], helper = g.players.find((p) => p.target === about.id);
        if (!helper || helper.id === mh.id) { continue; }
        // the clue must fit at least two possible players, or it would simply name the Qorbobo
        const what = outcome[helper.id] || 'silent';
        const fits = g.players.filter((p) => p.id !== mh.id && p.id !== about.id && (outcome[p.id] || 'silent') === what).length;
        if (fits < 2) { continue; }
        g.ci = (g.ci + i + 1) % g.players.length;
        extra.push(t.clue(esc(about.name), what));
        break;
      }
    }
    if (extra.length) { lines.push('', ...extra); }
    const board = g.players.slice().sort((a, b) => b.orn - a.orn);
    lines.push('', t.score(board.map((p) => `${esc(p.name)} ${p.orn}`).join(' · ')));
    g.r++; g.round = null;
    g.phase = 'pause'; g.due = now() + C.pauseMs;
    const r = await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: lines.join('\n'), parse_mode: 'HTML' });
    if (!r.ok && gone(r)) { forget(g); snapshot(g, 'cancelled'); return; }
    g.due = now() + C.pauseMs;
    snapshot(g);
  }
  async function afterPause(g) {
    if (g.r < g.rounds) { return nextRound(g); }
    if (g.players.length >= 4 && active(g).length >= 2) { return startFinal(g); }
    return finish(g);
  }

  // ── the last question and the end ──
  async function startFinal(g) {
    const t = T(g.lang), rows = [];
    g.players.forEach((p, i) => { if (i % 2 === 0) { rows.push([]); } rows[rows.length - 1].push({ text: p.name, callback_data: `qb|${g.id}|F|${i}` }); });
    const r = await api('sendMessage', Object.assign(to(g), { text: t.finalAsk(Math.round(C.finalMs / 1000)), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }));
    if (!r.ok) { return finish(g); }
    g.msg = r.result.message_id; g.phase = 'final'; g.due = now() + C.finalMs;
    snapshot(g);
  }
  async function finish(g, why) {
    if (g.phase === 'done') { return; }
    const wasFinal = g.phase === 'final';
    g.phase = 'done';
    const t = T(g.lang);
    forget(g);
    if (wasFinal) { api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: t.finalClosed }); }
    if (!g.rounds || g.r === 0) { snapshot(g, 'cancelled'); stat('qb_cancel'); return api('sendMessage', Object.assign(to(g), { text: t.stopped })); }
    // the secret friend bonus: +3 when the friend you help finishes in the top half
    const before = g.players.slice().sort((a, b) => b.orn - a.orn || b.right - a.right);
    const topHalf = new Set(before.slice(0, Math.floor(g.players.length / 2)).map((p) => p.id));
    const bonus = g.players.filter((p) => topHalf.has(p.target));
    for (const p of bonus) { p.orn += 3; }
    const board = g.players.slice().sort((a, b) => b.orn - a.orn || b.right - a.right);
    const winners = board.filter((p) => p.orn === board[0].orn && p.right === board[0].right);
    const guessed = [];
    for (const p of g.players) { const helper = g.players.find((x) => x.target === p.id); if (helper && g.fin[p.id] === g.players.indexOf(helper)) { guessed.push(p.id); } }
    const grp = await group(g.chat);
    const full = g.r >= g.rounds;
    const hung = full ? hang(grp) : false;
    if (full) { grp.d.games++; }
    grp.d.used = (grp.d.used || []).concat(g.used).slice(-400);
    for (const p of g.players) { if (!grp.d.members[p.id] && Object.keys(grp.d.members).length < 60) { grp.d.members[p.id] = { n: p.name, p: 0 }; } }
    const lines = [why === 'stop' || why === 'empty' ? t.stoppedEarly : t.over, winners.length > 1 ? t.winners(winners.map((p) => esc(p.name)).join(', '), board[0].orn) : t.winner(esc(board[0].name), board[0].orn), '', t.pairsHead];
    for (const p of g.players) { const fr = P(g, p.target); lines.push(`${esc(p.name)} → ${esc(fr ? fr.name : '?')}${fr && guessed.includes(fr.id) ? ' ✅' : ''}`); }
    if (guessed.length) { lines.push(t.guessed(guessed.map((id) => esc(P(g, id).name)).join(', '))); }
    if (bonus.length) { lines.push(t.bonus(bonus.map((p) => esc(p.name)).join(', '))); }
    lines.push('', t.boardHead, ...board.map((p, i) => `${i + 1}. ${esc(p.name)} · ${p.orn}`));
    if (full) { lines.push('', t.tree(grp.d.orn, hung)); }
    const d = (a) => `qb|${g.id}|E|${a}`;
    const kb = [[{ text: t.bAgain, callback_data: d('again') }, { text: t.bMine, callback_data: d('me') }], [{ text: t.bAdd, url: `https://t.me/${botName()}?startgroup=qb` }]];
    if (appLink()) { kb[1].push({ text: t.bTree, url: appLink() }); }
    await api('sendMessage', Object.assign(to(g), { text: lines.join('\n'), parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } }));
    g.board = board.map((p) => p.id); g.endedAt = now();
    done.set(g.id, g);
    stat(full ? 'qb_finish' : 'qb_cancel');
    snapshot(g, full ? 'done' : 'cancelled');
    saveGroup(grp);
  }
  function mine(g, uid) {
    const p = P(g, uid), t = T(langOfPlayer(g, uid));
    if (!p) { return t.notIn; }
    const best = (pairs) => { let top = null; for (const [who, v] of pairs) { if (v[1] && (!top || v[0] / v[1] > top.v[0] / top.v[1] || (v[0] / v[1] === top.v[0] / top.v[1] && v[0] > top.v[0]))) { top = { who, v }; } } return top && top.v[0] ? `${P(g, top.who).name} (${top.v[0]}/${top.v[1]})` : '—'; };
    const knowsMe = g.players.filter((x) => x.id !== uid).map((x) => [x.id, g.know[x.id + ':' + uid] || [0, 0]]);
    const iKnow = g.players.filter((x) => x.id !== uid).map((x) => [x.id, g.know[uid + ':' + x.id] || [0, 0]]);
    const helper = g.players.find((x) => x.target === uid);
    return t.mine(best(knowsMe), best(iKnow), helper ? helper.name : '—', (g.board || []).indexOf(uid) + 1, g.players.length, p.orn);
  }
  const langOfPlayer = (g, uid) => { const p = P(g, uid); return p ? p.lang : g.lang; };

  // ── taps ──
  async function onTap(cb) {
    m.taps++;
    const [, id, where, act] = String(cb.data).split('|'), from = cb.from, lang = langOf(from.language_code), t = T(lang);
    const g = games.get(id);
    if (where === 'E') {
      const old = done.get(id);
      if (act === 'me') { return toast(cb, old ? mine(old, from.id) : t.old, true); }
      const chat = cb.message && cb.message.chat.id;
      if (!chat || !enabled(chat)) { return toast(cb, t.old); }
      const cur = games.get(byChat.get(chat));
      if (cur && cur.phase === 'lobby') { return join(cur, cb, t); }
      if (cur) { return toast(cb, t.busyChat); }
      if (byUser.has(from.id)) { return toast(cb, t.elsewhere); }
      toast(cb);
      return openLobby(chat, from, cb.message.chat.title, old ? old.lang : null, cb.message.is_topic_message ? cb.message.message_thread_id : null);
    }
    if (!g) { return toast(cb, t.old); }
    const p = P(g, from.id);
    if (where === 'L') {
      if (g.phase !== 'lobby') { return toast(cb, t.old); }
      if (act === 'join') { return join(g, cb, t); }
      if (act === 'leave') {
        if (!p) { return toast(cb, t.notIn); }
        g.players = g.players.filter((x) => x.id !== from.id); byUser.delete(from.id);
        if (!g.players.length) { toast(cb, t.left); g.busy = true; return closeLobby(g, T(g.lang).cancelled).finally(() => { g.busy = false; }); }
        if (g.starter === from.id) { g.starter = g.players[0].id; }
        g.dirty = true; return toast(cb, t.left);
      }
      if (from.id !== g.starter && !(await isGroupAdmin(g.chat, from.id))) { return toast(cb, t.onlyStarter); }
      if (g.phase !== 'lobby' || g.busy) { return toast(cb); }
      if (act === 'x') { toast(cb); g.busy = true; return closeLobby(g, T(g.lang).cancelled).finally(() => { g.busy = false; }); }
      if (act === 'go') {
        if (g.players.length < C.min) { return toast(cb, t.need(C.min)); }
        toast(cb); g.busy = true; return startGame(g).finally(() => { g.busy = false; });
      }
      return toast(cb);
    }
    if (!p) { return toast(cb, t.notIn); }
    const tp = T(p.lang);
    if (where === 'F') {
      if (g.phase !== 'final') { return toast(cb, tp.late); }
      const i = Number(act), target = g.players[i];
      if (!target) { return toast(cb); }
      if (target.id === p.id) { return toast(cb, tp.finalSelf); }
      g.fin[p.id] = i;
      if (active(g).every((x) => g.fin[x.id] !== undefined)) { g.due = Math.min(g.due, now() + 3000); }
      return toast(cb, tp.finalPicked(target.name));
    }
    // a round button
    if (act === 'sec') { p.tapped = true; const fr = P(g, p.target); return toast(cb, tp.secret(fr ? fr.name : '?', p.orn, p.card), true); }
    if (g.phase !== 'round' || Number(where) !== g.r) { return toast(cb, tp.late); }
    p.tapped = true; p.away = 0;
    const rd = g.round, isM = rd.m === p.id;
    if (act === 'gift') {
      if (p.gifted) { return toast(cb, tp.gifted); }
      if (p.orn < 1) { return toast(cb, tp.noOrn); }
      const fr = P(g, p.target);
      p.orn--; fr.orn++; p.gifted = true; p.gave++; g.gifts.push(fr.id);
      return toast(cb, tp.giftSent(fr.name));
    }
    if (act[0] === 'a') {
      const i = Number(act.slice(1));
      if (!(i >= 0 && i < rd.n)) { return toast(cb); }
      const opt = `${LETTERS[i]}) ${qText(rd.qid, p.lang, '').o[i]}`;
      if (isM) { rd.ans = i; earlyEnd(g); return toast(cb, tp.mehmonPicked(opt)); }
      const pk = rd.picks[p.id] = rd.picks[p.id] || { a: null, b: 0, x: false };
      pk.a = i; earlyEnd(g);
      return toast(cb, tp.picked(opt, pk.b, pk.x));
    }
    if (isM) { return toast(cb, tp.mehmonNoBet); }
    const pk = rd.picks[p.id];
    if (!pk || pk.a === null) { return toast(cb, tp.pickFirst(LETTERS[rd.n - 1])); }
    if (act[0] === 'b') {
      const b = Number(act.slice(1));
      if (!(b >= 1 && b <= 3)) { return toast(cb); }
      if (pk.b === b) { pk.b = 0; return toast(cb, tp.betOff); }
      if (b > p.orn) { return toast(cb, tp.notEnough(p.orn)); }
      pk.b = b; return toast(cb, tp.bet(b, pk.x));
    }
    if (act === 'x2') {
      if (isLast(g)) { return toast(cb, tp.cardLast); }
      if (!p.card) { return toast(cb, tp.cardUsed); }
      pk.x = !pk.x; return toast(cb, pk.x ? tp.cardOn : tp.cardOff);
    }
    return toast(cb);
  }
  function join(g, cb, t) {
    const from = cb.from;
    if (P(g, from.id)) { return toast(cb, t.already); }
    if (g.players.length >= C.max) { return toast(cb, t.full(C.max)); }
    if (byUser.has(from.id)) { return toast(cb, t.elsewhere); }
    g.players.push(newPlayer(from)); byUser.set(from.id, g.id); g.dirty = true;
    return toast(cb, t.joined);
  }

  // ── Kun savoli: one question a day, nobody has to be online together ──
  const kbDaily = (grp, n, day) => ({ inline_keyboard: [LETTERS.slice(0, n).map((L, i) => ({ text: L, callback_data: `qd|${day}|a${i}` }))] });
  async function dailyPost(grp, day) {
    const ids = Object.keys(grp.d.members);
    if (ids.length < C.min) { return; }
    const t = T(grp.lang), mid = ids[grp.d.di % ids.length], mn = grp.d.members[mid].n;
    const qid = pickQuestion(grp), qq = qText(qid, grp.lang, esc(mn));
    grp.d.ds = { day, msg: null, qid, m: Number(mid), mn, ans: null, picks: {}, done: false }; // set before sending, so a slow send is never posted twice
    const text = [t.dailyHead(esc(mn)), '', `<b>${qq.q}</b>`, '', ...qq.o.map((o, i) => `${LETTERS[i]}) ${esc(o)}`), '', t.dailyHint(esc(mn))].join('\n');
    const r = await api('sendMessage', Object.assign(to({ chat: grp.chat, thread: grp.d.thread }), { text, parse_mode: 'HTML', reply_markup: kbDaily(grp, qq.o.length, day) }));
    if (!r.ok) { grp.d.ds = null; grp.wait = now() + 10 * 60000; if (gone(r)) { grp.daily = false; } grp.dirty = true; return; } // try again in ten minutes, not every tick
    grp.d.ds.msg = r.result.message_id; grp.d.di++; grp.d.used = (grp.d.used || []).concat([qid]).slice(-400);
    grp.dirty = true; stat('qb_daily');
  }
  async function dailyReveal(grp) {
    const ds = grp.d.ds, t = T(grp.lang);
    if (!ds || ds.done) { return; }
    ds.done = true; grp.dirty = true;
    if (!ds.msg) { return; }
    const qq = qText(ds.qid, grp.lang, esc(ds.mn)), taps = Object.keys(ds.picks).length + (ds.ans !== null ? 1 : 0);
    const lines = [t.dailyHead(esc(ds.mn)), `<b>${qq.q}</b>`, ''];
    if (ds.ans === null) { lines.push(t.dailyNoAnswer(esc(ds.mn))); } else {
      const knew = Object.entries(ds.picks).filter(([, v]) => v.a === ds.ans);
      for (const [uid] of knew) { if (grp.d.members[uid]) { grp.d.members[uid].p = (grp.d.members[uid].p || 0) + 1; } }
      lines.push(t.dailyAnswer(`${LETTERS[ds.ans]}) ${esc(qq.o[ds.ans])}`), knew.length ? t.knew(knew.map(([, v]) => esc(v.n)).join(', ')) : t.nobody);
      const top = Object.values(grp.d.members).filter((x) => x.p).sort((a, b) => b.p - a.p).slice(0, 5);
      if (top.length) { lines.push('', t.dailyBoard(top.map((x) => `${esc(x.n)} ${x.p}`).join(' · '))); }
    }
    if (taps >= C.min && hang(grp)) { lines.push('', t.tree(grp.d.orn, true)); }
    grp.d.ignored = taps ? 0 : (grp.d.ignored || 0) + 1;
    if (grp.d.ignored >= 2) { grp.daily = false; grp.d.ignored = 0; lines.push('', t.dailyStopped); }
    await api('editMessageText', { chat_id: grp.chat, message_id: ds.msg, text: lines.join('\n'), parse_mode: 'HTML' });
    saveGroup(grp);
  }
  async function onDailyTap(cb) {
    m.taps++;
    const [, day, act] = String(cb.data).split('|'), from = cb.from, t = T(langOf(from.language_code));
    const chat = cb.message && cb.message.chat.id;
    if (!chat) { return toast(cb); }
    const grp = await group(chat), name = nameOf(from);
    const member = () => { if (!grp.d.members[from.id] && Object.keys(grp.d.members).length < 60) { grp.d.members[from.id] = { n: name, p: 0 }; grp.dirty = true; } };
    if (day === 'join') { member(); return toast(cb, t.dailyJoined); }
    const ds = grp.d.ds;
    if (!ds || ds.done || ds.day !== day) { return toast(cb, t.dailyClosed); }
    const i = Number(String(act).slice(1)), o = qText(ds.qid, langOf(from.language_code), '').o;
    if (!(i >= 0 && i < o.length)) { return toast(cb); }
    member(); grp.dirty = true;
    const opt = `${LETTERS[i]}) ${o[i]}`;
    if (from.id === ds.m) { ds.ans = i; return toast(cb, t.dailyMine(opt)); }
    ds.picks[from.id] = { a: i, n: name };
    return toast(cb, t.dailyPicked(opt));
  }
  function dailyTick(t) {
    if (t - lastDaily < 5000) { return []; }
    lastDaily = t;
    const day = dayOf(t), hour = tash(t).getUTCHours(), jobs = [];
    let budget = 25; // at most five groups a second, so thousands of groups never hit Telegram's bulk limit
    for (const grp of groups.values()) {
      if (budget <= 0) { break; }
      const ds = grp.d.ds;
      if (ds && !ds.done && (ds.day < day || hour >= 21)) { budget--; jobs.push(dailyReveal(grp).catch((e) => console.warn('[qorbobo] daily', e.message))); continue; }
      if (!grp.daily || !enabled(grp.chat) || byChat.has(grp.chat) || (grp.wait && grp.wait > t)) { continue; }
      if (hour >= 12 && hour < 21 && (!ds || ds.day !== day)) { budget--; jobs.push(dailyPost(grp, day).catch((e) => console.warn('[qorbobo] daily', e.message))); }
    }
    return jobs;
  }

  // ── messages: commands in groups, the switch for admins ──
  const CMD = /^\/(qorbobo_stop|qorbobo|kunsavoli|start)(?:@(\w+))?(?:\s+(\S+))?\s*$/i;
  function maybe(u) {
    if (u.callback_query) { return /^q[bd]\|/.test(u.callback_query.data || ''); }
    const msg = u.message;
    if (!msg || !msg.text || !msg.from || msg.text[0] !== '/') { return false; }
    const c = CMD.exec(msg.text);
    if (!c) { return false; }
    const cmd = c[1].toLowerCase(), grp = msg.chat.type === 'group' || msg.chat.type === 'supergroup';
    if (cmd === 'start') { return grp && c[3] === 'qb'; }
    return grp || (msg.chat.type === 'private' && cmd === 'qorbobo');
  }
  async function setMode(v) {
    mode = v;
    await q("INSERT INTO settings (key, value) VALUES ('qb_mode', $1) ON CONFLICT (key) DO UPDATE SET value=$1", [v]).catch((e) => console.warn('[qorbobo]', e.message));
    if (v === 'on') {
      for (const lg of ['uz', 'ru', 'en']) { const body = { scope: { type: 'all_group_chats' }, commands: T(lg).commands }; if (lg !== 'uz') { body.language_code = lg; } await tg.call('setMyCommands', body); }
    } else { for (const lg of [null, 'ru', 'en']) { await tg.call('deleteMyCommands', Object.assign({ scope: { type: 'all_group_chats' } }, lg ? { language_code: lg } : {})); } }
  }
  async function onMessage(msg) {
    const c = CMD.exec(msg.text), cmd = c[1].toLowerCase(), arg = (c[3] || '').toLowerCase(), from = msg.from, chat = msg.chat.id;
    if (c[2] && botName() && c[2].toLowerCase() !== String(botName()).toLowerCase()) { return false; } // a command for another bot
    const isArcha = admins.has(String(from.id));
    if (msg.chat.type === 'private') {
      if (isArcha && ['off', 'test', 'on'].includes(arg)) { await setMode(arg); }
      if (isArcha) {
        await tg.call('sendMessage', { chat_id: chat, text: `Qorbobo is ${mode.toUpperCase()}.\n\n/qorbobo off: nobody can play\n/qorbobo test: only groups where an Archa admin sends /qorbobo@${botName()}\n/qorbobo on: every group\n\nLive now: ${[...games.values()].filter((g) => g.phase !== 'lobby').length} games, ${[...games.values()].filter((g) => g.phase === 'lobby').length} lobbies. Test groups: ${okGroups.size}.` });
        return true;
      }
      if (mode !== 'on') { return false; }
      const t = T(langOf(from.language_code));
      await tg.call('sendMessage', { chat_id: chat, text: t.intro, reply_markup: { inline_keyboard: [[{ text: t.bAdd, url: `https://t.me/${botName()}?startgroup=qb` }]] } });
      return true;
    }
    if (mode === 'test' && isArcha && !okGroups.has(String(chat))) {
      okGroups.add(String(chat));
      await q("INSERT INTO settings (key, value) VALUES ('qb_ok', $1) ON CONFLICT (key) DO UPDATE SET value=$1", [[...okGroups].join(',')]).catch(() => {});
    }
    if (!enabled(chat)) { return true; } // switched off: stay silent in groups
    const lang = langOf(from.language_code), t = T(lang);
    if (cmd === 'start') { const grp = await group(chat); await api('sendMessage', { chat_id: chat, text: T(grp.lang || lang).hello(botName()) }); return true; }
    const thread = msg.is_topic_message ? msg.message_thread_id : null;
    if (cmd === 'qorbobo') { await openLobby(chat, from, msg.chat.title, null, thread); return true; }
    if (cmd === 'qorbobo_stop') {
      const g = games.get(byChat.get(chat));
      if (!g) { return true; }
      if (from.id !== g.starter && !(await isGroupAdmin(chat, from.id))) { await api('sendMessage', Object.assign(to({ chat, thread }), { text: t.onlyStarter })); return true; }
      if (g.busy) { return true; }
      g.busy = true;
      try { if (g.phase === 'lobby') { await closeLobby(g, T(g.lang).cancelled); } else { await finish(g, 'stop'); } } finally { g.busy = false; }
      return true;
    }
    if (cmd === 'kunsavoli') {
      if (!(await isGroupAdmin(chat, from.id))) { await api('sendMessage', Object.assign(to({ chat, thread }), { text: t.onlyAdmin })); return true; }
      const grp = await group(chat);
      if (msg.chat.title) { grp.title = String(msg.chat.title).slice(0, 80); }
      grp.daily = !grp.daily; grp.d.ignored = 0; grp.d.thread = thread;
      const tg2 = T(grp.lang || lang);
      if (!grp.daily) { await api('sendMessage', Object.assign(to({ chat, thread }), { text: tg2.dailyOff })); } else {
        const few = Object.keys(grp.d.members).length < C.min;
        await api('sendMessage', Object.assign(to({ chat, thread }), { text: tg2.dailyOn + (few ? '\n\n' + tg2.dailyNeed(C.min) : ''), reply_markup: { inline_keyboard: [[{ text: tg2.bDailyJoin, callback_data: 'qd|join|x' }]] } }));
      }
      await saveGroup(grp);
      return true;
    }
    return true;
  }
  /** Returns true when the update was ours. */
  async function onUpdate(u) {
    if (u.callback_query) {
      const cb = u.callback_query;
      if (!cb.from) { return true; }
      try { if (cb.data[1] === 'd') { await onDailyTap(cb); } else { await onTap(cb); } } catch (e) { console.warn('[qorbobo] tap', e.message); toast(cb); }
      return true;
    }
    return onMessage(u.message);
  }

  // ── the one timer loop ──
  function run(g, fn) { g.busy = true; return fn(g).catch((e) => console.warn('[qorbobo]', fn.name, e.message)).finally(() => { g.busy = false; }); }
  function tick() {
    const t = now(), jobs = [];
    for (const g of games.values()) {
      if (g.busy) { continue; }
      if (g.phase === 'lobby') { if (t >= g.due) { jobs.push(run(g, lobbyEnd)); } else if (g.dirty && t - g.edited >= 1500) { jobs.push(run(g, lobbyEdit)); } }
      else if (g.phase === 'round') { if (t >= g.due) { jobs.push(run(g, reveal)); } else if (g.round.half && t >= g.round.half) { jobs.push(run(g, counter)); } }
      else if (g.phase === 'pause') { if (t >= g.due) { jobs.push(run(g, afterPause)); } }
      else if (g.phase === 'final') { if (t >= g.due) { jobs.push(run(g, finish)); } }
    }
    jobs.push(...dailyTick(t));
    if (t - lastSave > 30000) {
      lastSave = t;
      for (const grp of groups.values()) { if (grp.dirty) { jobs.push(saveGroup(grp)); } }
      for (const [id, g] of done) { if (t - g.endedAt > 2 * 3600000) { done.delete(id); } }
      if (groups.size > 20000) { for (const [k, grp] of groups) { if (!grp.daily && !grp.dirty && !byChat.has(k)) { groups.delete(k); } } }
    }
    return Promise.all(jobs);
  }

  /** Reads the switch, picks up games a restart interrupted, and starts the timer loop. */
  async function start(autoTick) {
    const s = await q("SELECT key, value FROM settings WHERE key IN ('qb_mode', 'qb_ok')").catch(() => ({ rows: [] }));
    for (const r of s.rows) { if (r.key === 'qb_mode' && ['off', 'test', 'on'].includes(r.value)) { mode = r.value; } if (r.key === 'qb_ok') { for (const x of String(r.value).split(',').filter(Boolean)) { okGroups.add(x); } } }
    await q("DELETE FROM qb_games WHERE updated_at < now() - interval '3 days'").catch(() => {});
    const live = await q("SELECT state FROM qb_games WHERE status='live' AND updated_at > now() - interval '20 minutes'").catch(() => ({ rows: [] }));
    for (const row of live.rows) {
      const g = row.state;
      if (!g || !g.id || g.phase === 'done' || games.has(g.id) || byChat.has(g.chat)) { continue; }
      g.busy = false; games.set(g.id, g); byChat.set(g.chat, g.id);
      for (const p of g.players) { byUser.set(p.id, g.id); }
      if (g.phase === 'lobby') { continue; } // its message and buttons still work as they are
      const interrupted = g.phase === 'round' || g.phase === 'reveal';
      if (interrupted && g.order && g.order.length) { g.mi = (g.mi - 1 + g.order.length) % g.order.length; } // the same mehmon gets the round again
      if (g.phase === 'final') { g.due = now() + 2000; } else { g.phase = 'pause'; g.round = null; g.due = now() + 4000; }
      for (const p of g.players) { p.away = Math.min(p.away, 1); }
      if (g.phase === 'pause' && g.rounds) { api('sendMessage', Object.assign(to(g), { text: T(g.lang).resumed })); }
    }
    const daily = await q('SELECT chat_id, title, lang, daily, data FROM qb_groups WHERE daily').catch(() => ({ rows: [] }));
    for (const r of daily.rows) { const grp = freshGroup(r.chat_id); grp.title = r.title || ''; grp.lang = r.lang || 'uz'; grp.daily = true; Object.assign(grp.d, r.data || {}); groups.set(grp.chat, grp); }
    if (live.rows.length) { console.log(`[qorbobo] resumed ${games.size} games`); }
    if (autoTick !== false && !timer) { timer = setInterval(() => { tick().catch((e) => console.warn('[qorbobo] tick', e.message)); }, 1000); timer.unref(); }
  }
  /** Before the server stops: every live game and changed group goes to the database, so the next start resumes them. */
  async function shutdown() {
    if (timer) { clearInterval(timer); timer = null; }
    await Promise.all([...games.values()].map((g) => snapshot(g)).concat([...saving.values()], [...groups.values()].filter((x) => x.dirty).map(saveGroup)));
  }
  function health() {
    const live = [...games.values()], out = { mode, games: live.filter((g) => g.phase !== 'lobby').length, lobbies: live.filter((g) => g.phase === 'lobby').length, taps: m.taps, worst: m.worst, flood: m.flood };
    m.taps = 0; m.worst = 0; m.flood = 0;
    return out;
  }
  return { maybe, onUpdate, tick, start, shutdown, health, liveCount: () => games.size, setMode, _games: games, _groups: groups, _done: done, config: C, bank: BANK };
}

module.exports = { create, BANK };
