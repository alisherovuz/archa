// Qorbobo: a live game for Telegram groups. One idea: a question about one of you, that person marks the truth,
// everyone else guesses. One row of buttons under one message per question.
//
// How it stays light on the server (the tree quiz shares this process):
//  · every tap is answered from memory: no database query on a tap, ever
//  · a game is saved once per question (one small row), so a restart or deploy resumes it
//  · one timer loop for all games (tick), no timer per game
// Everything it needs comes in through create({...}), so it can be moved to its own bot and process later.
'use strict';
const Base = require('../public/questions.js');
const Extra = require('./qorbobo-questions.js');
const TEXT = require('./qorbobo-text.js');

const BANK = Base.list.filter((x) => x.id !== 17 && x.id !== 196).concat(Extra); // 17 and 196 are about money: not for groups with teachers and parents
const QBY = new Map(BANK.map((x) => [x.id, x]));
const LETTERS = ['A', 'B', 'C', 'D'];

// lobby: open five minutes, and once enough people are in it starts a minute later; a question: 30 seconds
// Numbers set after the first day of real games (2 December 2026):
//   min 2        63% of lobbies died, and 83 of them had exactly two people. Two can play: it is a duel.
//   lobbyMs 15'  a group is rarely online together within five minutes
//   soonMs 30"   lobbies that waited two minutes started to an empty room: one game in five died with no answers
//   growMs/soonMaxMs: someone joining during the countdown gets 10 more seconds, but the wait never passes a minute
// After the evening of 2 December: 46% of two-player games died with nobody answering (6% with three or more).
//   firstWaitMs 10'  the first question stays open until somebody taps, up to ten minutes: whoever opened the lobby
//                    has often left the chat by the time a second person joins
//   wakeMs 2'        after two silent minutes, one short message calls the players by name again
const DEF = { lobbyMs: 15 * 60000, soonMs: 30000, growMs: 10000, soonMaxMs: 60000, roundMs: 30000, graceMs: 3000, pauseMs: 6000, firstWaitMs: 10 * 60000, wakeMs: 2 * 60000, min: 2, max: 10, cap: 20, goal: 31, maxRounds: 12, chRounds: 10, chCap: 2000, chTop: 10, rate: Number(process.env.QB_RATE || 25) };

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
  const groups = new Map();  // chat id → what we remember about a group (tree, ranking, seen questions, daily question)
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
  const enabled = (chat) => mode === 'on' || (mode === 'test' && okGroups.has(String(chat)));
  // who is offered the game in the bot's private chat and in the app: everyone when it is on, only Archa admins while testing
  const isOpen = (uid) => mode === 'on' || (mode === 'test' && admins.has(String(uid)));
  const groupLink = () => `https://t.me/${botName()}?startgroup=qb`; // Telegram asks which group, adds the bot if needed, and sends /start qb there
  // In the private chat the button is a tap the bot hears (so it can be counted), and the answer carries the link three ways:
  // a link button, the same link in the text, and the command to type. A link button alone does nothing in Telegram for macOS
  // when it points at the bot's own "add to group" link (bugs.telegram.org/c/47140), and a tap on it can't be counted either.
  const groupButton = (lang) => ({ text: T(lang).bGroup, callback_data: 'qb|0|P|go' });
  const pickButton = (lang) => ({ text: T(lang).bPick, url: groupLink() });
  async function sendIntro(from) {
    stat('qb_open');
    const u = await q('SELECT lang FROM users WHERE id=$1', [from.id]).catch(() => ({ rows: [] }));
    const lang = (u.rows[0] && u.rows[0].lang) || langOf(from.language_code), t = T(lang);
    return tg.call('sendMessage', { chat_id: from.id, text: t.intro + '\n\n' + t.introMore(groupLink(), '/qorbobo@' + botName()), parse_mode: 'HTML',
      disable_web_page_preview: true, reply_markup: { inline_keyboard: [[pickButton(lang)]] } });
  }
  const P = (g, id) => g.players.find((p) => p.id === id);
  // In a channel the questions are all about one host (a channel admin) and the subscribers guess; lists are cut to the top
  const guessers = (g) => (g.ch ? g.players.filter((p) => p.id !== g.host) : g.players);
  const cut = (g, names) => (g.ch && names.length > 20 ? names.slice(0, 20).join(', ') + T(g.lang).more(names.length - 20) : names.join(', '));
  const active = (g) => g.players.filter((p) => p.away < 2);
  const to = (x) => (x.thread ? { chat_id: x.chat, message_thread_id: x.thread } : { chat_id: x.chat }); // forum groups: stay in the topic the game started in

  /**
   * Telegram lets a bot send about 30 messages a second in all. Hundreds of games at once would go past that, and then
   * Telegram refuses messages and games stall or never open. So every game message takes a place in one shared line,
   * about `rate` a second (some room is left for the rest of the bot): when it is busy, games simply go a little slower.
   * The "who answered so far" count and lobby name updates are extras: when the line is full they are skipped, not queued.
   */
  let tat = 0;
  function place(optional) {
    const t = now(), iv = 1000 / C.rate, start = Math.max(t, tat), wait = start - t - 1000; // up to one second's worth at once
    if (wait > 0 && optional) { m.skipped = (m.skipped || 0) + 1; return -1; }
    tat = start + iv;
    return Math.max(0, wait);
  }
  /** Telegram call that waits for its place, and waits out a "too many requests" answer instead of dropping a game message. */
  async function api(method, body, optional) {
    const counted = method === 'sendMessage' || method === 'editMessageText';
    for (let i = 0; i < (optional ? 1 : 3); i++) {
      if (counted) { const w = place(optional); if (w < 0) { return { ok: false, skipped: true }; } if (w) { m.waited = Math.max(m.waited || 0, w); await sleep(w); } }
      const r = await tg.call(method, body);
      if (r && r.ok) { return r; }
      if (r && r.error_code === 429 && !optional && i < 2) { m.flood++; await sleep(Math.min(20, (r.parameters && r.parameters.retry_after) || 3) * 1000 + 200); continue; }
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
  const freshGroup = (chat) => ({ chat: Number(chat), title: '', lang: 'uz', daily: false, dirty: false, d: { games: 0, orn: 0, day: '', today: 0, streak: 0, used: [], members: {}, di: 0, ds: null, ignored: 0 } });
  async function group(chat) {
    const k = Number(chat);
    if (groups.has(k)) { return groups.get(k); }
    const grp = freshGroup(k);
    try {
      const r = (await q('SELECT title, lang, daily, data FROM qb_groups WHERE chat_id=$1', [k])).rows[0];
      if (r) { grp.title = r.title || ''; grp.lang = r.lang || 'uz'; grp.daily = !!r.daily; Object.assign(grp.d, r.data || {}); } else { grp.isNew = true; }
    } catch (e) { console.warn('[qorbobo] group', e.message); }
    if (!groups.has(k)) { groups.set(k, grp); }
    return groups.get(k);
  }
  async function saveGroup(grp) {
    grp.dirty = false;
    await q(`INSERT INTO qb_groups (chat_id, title, lang, daily, data, updated_at) VALUES ($1,$2,$3,$4,$5, now())
             ON CONFLICT (chat_id) DO UPDATE SET title=$2, lang=$3, daily=$4, data=$5, updated_at=now(), gone_at=NULL`,
    [grp.chat, grp.title, grp.lang, grp.daily, JSON.stringify(grp.d)]).catch((e) => { grp.dirty = true; console.warn('[qorbobo] save group', e.message); });
  }
  /** One ornament on the group's tree, two a day at most. Days in a row with an ornament make the streak. */
  function hang(grp) {
    const d = grp.d, today = dayOf(now());
    if (d.day !== today) {
      d.streak = d.day === dayOf(now() - 86400000) ? (d.streak || 0) + 1 : 1;
      d.day = today; d.today = 0;
    }
    if (d.today >= 2) { return false; }
    d.orn++; d.today++; return true;
  }
  const streakOf = (grp) => (grp.d.day === dayOf(now()) || grp.d.day === dayOf(now() - 86400000) ? grp.d.streak || 0 : 0);
  /** People who took part in this group: the daily question picks its mehmon among them, and their right guesses add up to the group ranking. */
  function member(grp, id, name, pts) {
    const ms = grp.d.members;
    if (!ms[id]) { if (Object.keys(ms).length >= 60) { return; } ms[id] = { n: name, p: 0 }; }
    ms[id].n = name; ms[id].p = (ms[id].p || 0) + (pts || 0); grp.dirty = true;
  }
  const rankLine = (grp, t) => { const top = Object.values(grp.d.members).filter((x) => x.p).sort((a, b) => b.p - a.p).slice(0, 3); return top.length >= 2 ? t.rank(top.map((x) => `${esc(x.n)} ${x.p}`).join(' · ')) : null; };
  function treeLines(grp, t, hung) { return [t.tree(grp.d.orn, C.goal, hung, streakOf(grp)), t.treeHint(hung, grp.d.orn >= C.goal)]; }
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

  // ── lobby: two buttons, join and start ──
  const kbLobby = (g) => { const t = T(g.lang); return { inline_keyboard: [[{ text: t.bJoin, callback_data: `qb|${g.id}|L|join` }], [{ text: g.ch ? t.bHost : t.bGo, callback_data: `qb|${g.id}|L|go` }]] }; };
  const lobbyText = (g) => g.ch ? T(g.lang).chLobby(esc(g.title || ''), g.players.length, g.players.slice(-12).map((p) => esc(p.name))) : T(g.lang).lobby(g.players.map((p) => esc(p.name)), C.min, Math.max(5, Math.round((g.due - now()) / 5000) * 5), Math.round(C.lobbyMs / 60000));
  const newPlayer = (u) => ({ id: u.id, name: nameOf(u), lang: langOf(u.language_code), pts: 0, right: 0, asked: 0, away: 0, tapped: false });

  /**
   * A person can be in one game at a time. Waiting in a lobby somewhere else must not lock them out, though, now that a
   * lobby stays open for a quarter of an hour: they simply leave that lobby (and if they were alone in it, it closes).
   * Only a game that is really running keeps them.
   */
  function freeFromLobby(uid) {
    const g = games.get(byUser.get(uid));
    if (!g) { byUser.delete(uid); return true; }
    if (g.phase !== 'lobby' || g.busy) { return false; }
    g.players = g.players.filter((p) => p.id !== uid); byUser.delete(uid);
    if (!g.players.length && !g.ch) { g.busy = true; closeLobby(g, T(g.lang).tooFew()).catch(() => {}).finally(() => { g.busy = false; }); return true; }
    if (g.starter === uid && g.players.length) { g.starter = g.players[0].id; }
    if (g.players.length < C.min) { g.minAt = null; g.due = Math.max(now() + 60000, g.created + C.lobbyMs); } // back to waiting for people
    g.dirty = true;
    return true;
  }
  async function openLobby(chat, from, title, lang, thread) {
    if (byChat.has(chat)) { return api('sendMessage', Object.assign(to({ chat, thread }), { text: T(lang || 'uz').busyChat })); }
    if (byUser.has(from.id) && !freeFromLobby(from.id)) { return api('sendMessage', Object.assign(to({ chat, thread }), { text: T(lang || langOf(from.language_code)).elsewhere })); }
    const id = Math.floor(rnd() * 2176782336).toString(36).padStart(6, '0') + (games.size % 36).toString(36);
    const g = { id, chat, thread: thread || null, lang: lang || 'uz', phase: 'lobby', due: now() + C.lobbyMs, starter: from.id, players: [newPlayer(from)], order: [], mi: 0, r: 0, rounds: 0, msg: null, round: null, used: [], know: {}, seen: {}, dirty: false, edited: now(), created: now() };
    games.set(id, g); byChat.set(chat, id); byUser.set(from.id, id); // taken at once, so two quick /qorbobo make one lobby
    const grp = await group(chat);
    if (grp.isNew) { grp.isNew = false; stat('qb_group_new'); } // the first lobby this group has ever opened
    if (title) { grp.title = String(title).slice(0, 80); }
    if (!lang) {
      const u = await q('SELECT lang FROM users WHERE id=$1', [from.id]).catch(() => ({ rows: [] }));
      g.lang = (u.rows[0] && u.rows[0].lang) || langOf(from.language_code);
    }
    grp.lang = g.lang; grp.dirty = true; // its name and language are written with the next save
    member(grp, from.id, nameOf(from), 0); // known to the group from the lobby on (Kun savoli picks its guest among them)
    const r = await api('sendMessage', Object.assign(to(g), { text: lobbyText(g), parse_mode: 'HTML', reply_markup: kbLobby(g) }));
    if (!r.ok) { forget(g); return r; }
    g.msg = r.result.message_id;
    stat('qb_lobby');
    snapshot(g);
    return r;
  }
  /** A lobby in a channel: nobody is its starter yet; the first channel admin to tap "I'm the host" starts it and is asked about. */
  async function openChannelLobby(chat, title, lang) {
    if (byChat.has(chat)) { return { ok: false }; }
    const id = Math.floor(rnd() * 2176782336).toString(36).padStart(6, '0') + (games.size % 36).toString(36);
    const g = { id, chat, thread: null, ch: true, title: String(title || '').slice(0, 60), host: null, lang: lang || 'uz', phase: 'lobby', due: now() + C.lobbyMs, starter: 0, players: [], order: [], mi: 0, r: 0, rounds: 0, msg: null, round: null, used: [], know: {}, seen: {}, dirty: false, edited: now(), created: now() };
    games.set(id, g); byChat.set(chat, id);
    const grp = await group(chat);
    if (grp.isNew) { grp.isNew = false; stat('qb_group_new'); stat('qb_channel_new'); }
    if (title) { grp.title = String(title).slice(0, 80); }
    grp.lang = g.lang; grp.dirty = true;
    const r = await api('sendMessage', { chat_id: chat, text: lobbyText(g), parse_mode: 'HTML', reply_markup: kbLobby(g) });
    if (!r.ok) { forget(g); return r; }
    g.msg = r.result.message_id;
    stat('qb_lobby'); stat('qb_channel_lobby');
    snapshot(g);
    return r;
  }
  function join(g, cb, t) {
    const from = cb.from;
    if (P(g, from.id)) { return toast(cb, t.already); }
    if (g.players.length >= (g.ch ? C.chCap : C.max)) { return toast(cb, t.full); }
    if (byUser.has(from.id) && !freeFromLobby(from.id)) { return toast(cb, t.elsewhere); }
    g.players.push(newPlayer(from)); byUser.set(from.id, g.id); g.dirty = true; stat('qb_join');
    if (g.ch) { return toast(cb, t.joined); } // a channel waits for its host, there is no countdown
    const grp = groups.get(g.chat); if (grp) { member(grp, from.id, nameOf(from), 0); }
    if (g.players.length === C.min) { g.minAt = now(); g.due = Math.min(g.due, now() + C.soonMs); } // enough people: a short countdown instead of the long wait
    else if (g.minAt) { g.due = Math.min(g.minAt + C.soonMaxMs, Math.max(g.due, now() + C.growMs)); } // people are still coming: a little more time, never more than a minute in all
    return toast(cb, t.joined);
  }
  async function lobbyEdit(g) {
    g.dirty = false; g.edited = now();
    if (g.phase !== 'lobby') { return; }
    const r = await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: lobbyText(g), parse_mode: 'HTML', reply_markup: kbLobby(g) }, true);
    if (r.skipped) { g.dirty = true; return; } // the line is full: the next tick tries again with the newest names
    snapshot(g);
  }
  async function closeLobby(g, text) {
    g.phase = 'done'; forget(g);
    done.set(g.id, g); g.endedAt = now(); // so "once more" under the closed lobby knows the language
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text, reply_markup: { inline_keyboard: [[{ text: T(g.lang).bAgain, callback_data: `qb|${g.id}|E|again` }]] } });
    snapshot(g, 'cancelled');
    stat('qb_cancel');
  }
  async function lobbyEnd(g) {
    if (g.ch) { return closeLobby(g, T(g.lang).chNoHost); } // the host never came
    if (g.players.length >= C.min) { return startGame(g); }
    return closeLobby(g, T(g.lang).tooFew());
  }
  async function startGame(g) {
    if (g.phase !== 'lobby') { return; }
    g.phase = 'pause'; g.due = now() + 3000;
    if (g.ch) {
      const h = P(g, g.host);
      g.order = [g.host]; g.rounds = C.chRounds;
      await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: T(g.lang).chStarted(esc(h.name), guessers(g).length), parse_mode: 'HTML' });
      stat('qb_start'); stat('qb_channel_start'); stat('qb_players', g.players.length);
      snapshot(g);
      return;
    }
    g.order = shuffle(g.players.map((p) => p.id));
    // everybody is mehmon the same number of times: twice in a small group, once in a big one; two people get three turns each
    g.rounds = g.players.length <= 5 ? Math.max(6, g.players.length * 2) : g.players.length;
    g.ping = g.players.map((p) => p.id); // called by name in the first question, so whoever joined early and looked away is back
    if (g.players.length === 2) { stat('qb_duel'); }
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: T(g.lang).started(g.players.map((p) => esc(p.name))), parse_mode: 'HTML' });
    stat('qb_start'); stat('qb_players', g.players.length);
    snapshot(g);
  }

  // ── a question ──
  const kbRound = (g) => ({ inline_keyboard: [LETTERS.slice(0, g.round.n).map((L, i) => ({ text: L, callback_data: `qb|${g.id}|${g.r}|a${i}` }))] });
  const answered = (g) => (g.round.ans !== null ? 1 : 0) + Object.keys(g.round.picks).length;
  function roundText(g, count) {
    const t = T(g.lang), mh = P(g, g.round.m), qq = qText(g.round.qid, g.lang, esc(mh.name));
    const lines = [t.roundHead(g.r + 1, g.rounds, esc(mh.name)), '', `<b>${qq.q}</b>`, '', ...qq.o.map((o, i) => `${LETTERS[i]}) ${esc(o)}`), '', t.roundHint(esc(mh.name), Math.round(C.roundMs / 1000))];
    // a mention makes Telegram notify the person even in a muted group: the cure for games that started to an empty room
    if (g.r === 0 && g.ping && g.ping.length) { lines.unshift(t.ping(g.ping.map((id) => P(g, id)).filter(Boolean).map((p) => `<a href="tg://user?id=${p.id}">${esc(p.name)}</a>`).join(', ')), ''); }
    if (count) { lines.push(t.count(answered(g), active(g).length)); }
    return lines.join('\n');
  }
  async function nextRound(g) {
    if (g.ch) { const h = P(g, g.host); if (!h || h.away >= 2) { return finish(g, 'empty'); } } // in a channel only the host's absence ends it
    else if (active(g).length < 2) { return finish(g, 'empty'); }
    let mh = null;
    for (let i = 0; i < g.order.length && !mh; i++) { const p = P(g, g.order[(g.mi + i) % g.order.length]); if (p && p.away < 2) { mh = p; g.mi = (g.mi + i + 1) % g.order.length; } }
    if (!mh) { return finish(g, 'empty'); }
    for (const p of g.players) { p.tapped = false; }
    const grp = await group(g.chat);
    const qid = pickQuestion(grp, g.used);
    g.used.push(qid);
    g.round = { m: mh.id, qid, n: qText(qid, g.lang, '').o.length, ans: null, picks: {}, half: 0 };
    const r = await api('sendMessage', Object.assign(to(g), { text: roundText(g, false), parse_mode: 'HTML', reply_markup: kbRound(g) }));
    if (!r.ok) { if (gone(r)) { forget(g); snapshot(g, 'cancelled'); return; } g.phase = 'pause'; g.due = now() + 5000; g.fail = (g.fail || 0) + 1; if (g.fail > 3) { forget(g); snapshot(g, 'cancelled'); } return; }
    g.fail = 0; g.msg = r.result.message_id; g.phase = 'round';
    if (g.r === 0 && !g.waitFrom) { g.waitFrom = now(); }
    g.due = now() + C.roundMs; g.round.half = now() + Math.floor(C.roundMs / 2); // the clock starts when the message is really there
  }
  async function counter(g) {
    g.round.half = 0;
    if (g.phase !== 'round' || g.due - now() < 5000 || !answered(g)) { return; }
    await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: roundText(g, true), parse_mode: 'HTML', reply_markup: kbRound(g) }, true);
  }
  function earlyEnd(g) {
    if (g.round.ans === null) { return; }
    if (active(g).every((p) => p.id === g.round.m || g.round.picks[p.id] !== undefined)) { g.due = Math.min(g.due, now() + C.graceMs); }
  }
  const mentions = (g) => g.players.map((p) => `<a href="tg://user?id=${p.id}">${esc(p.name)}</a>`).join(', ');
  async function reveal(g) {
    if (g.phase !== 'round') { return; }
    // the first question and not one tap yet: the room is empty, not the players asleep. Keep the question open
    // (half a minute at a time, up to ten), call everyone by name once after two minutes, and count nobody as away
    const rd0 = g.round;
    if (g.r === 0 && rd0.ans === null && !Object.keys(rd0.picks).length && g.waitFrom && now() - g.waitFrom < C.firstWaitMs) {
      if (!g.waited) { g.waited = true; stat('qb_wait'); }
      g.due = now() + C.roundMs; rd0.half = 0;
      if (!g.woke && now() - g.waitFrom >= C.wakeMs) {
        g.woke = true;
        const h = g.ch ? P(g, g.host) : null;
        const w = await api('sendMessage', Object.assign(to(g), { text: g.ch ? T(g.lang).chWake(`<a href="tg://user?id=${h.id}">${esc(h.name)}</a>`) : T(g.lang).wake(mentions(g)), parse_mode: 'HTML', reply_parameters: { message_id: g.msg, allow_sending_without_reply: true } }));
        if (!w.ok && gone(w)) { forget(g); snapshot(g, 'cancelled'); return; } // removed from the group meanwhile
      }
      snapshot(g);
      return;
    }
    if (g.waited && g.r === 0 && (rd0.ans !== null || Object.keys(rd0.picks).length)) { stat('qb_wait_ok'); } // somebody came after all
    g.phase = 'reveal'; // taps from here on are too late
    const t = T(g.lang), rd = g.round, mh = P(g, rd.m), qq = qText(rd.qid, g.lang, esc(mh.name));
    for (const p of g.players) { if (p.tapped) { p.away = 0; } else { p.away++; } }
    const lines = [t.roundHead(g.r + 1, g.rounds, esc(mh.name)), `<b>${qq.q}</b>`, ''];
    if (rd.ans === null) {
      // skipped as mehmon until they tap something again. Not in a duel: there it ended the game on the spot,
      // so one missed question gets a second chance (two in a row and they are away, like anyone else)
      if (g.players.length >= 3 && !g.ch) { mh.away = 2; }
      lines.push(t.noAnswer(esc(mh.name)));
    } else {
      lines.push(t.answer(esc(mh.name), `${LETTERS[rd.ans]}) ${esc(qq.o[rd.ans])}`));
      const knew = [];
      for (const p of g.players) {
        const pick = rd.picks[p.id];
        if (p.id === mh.id || pick === undefined) { continue; }
        const k = p.id + ':' + mh.id; g.know[k] = g.know[k] || [0, 0]; g.know[k][1]++; p.asked++;
        if (pick === rd.ans) { p.pts++; p.right++; g.know[k][0]++; knew.push(esc(p.name)); } // guess right: 1 point
      }
      const s = g.seen[mh.id] = g.seen[mh.id] || [0, 0]; s[0] += knew.length; s[1] += Object.keys(rd.picks).length;
      lines.push(knew.length ? t.knew(cut(g, knew)) : t.nobody);
      // and the mehmon gets 1 for everyone who knew. Not in a duel: there both would score on every right guess and the game could only end level.
      if (knew.length && g.players.length >= 3 && !g.ch) { mh.pts += knew.length; lines.push(t.mehmonPts(esc(mh.name), knew.length)); }
      const guesses = Object.keys(rd.picks).length;
      if (guesses) { stat('qqg_' + rd.qid, guesses); if (knew.length) { stat('qqr_' + rd.qid, knew.length); } } // per question: how often it is guessed right
    }
    if (rd.ans === null) { stat('qqn_' + rd.qid); } // per question: how often the guest leaves it unanswered
    const board = guessers(g).slice().sort((a, b) => b.pts - a.pts).slice(0, g.ch ? C.chTop : 99);
    if (board.length) { lines.push('', t.score(board.map((p) => `${esc(p.name)} ${p.pts}`).join(' · '))); }
    g.r++; g.round = null;
    g.phase = 'pause'; g.due = now() + C.pauseMs;
    let r = await api('editMessageText', { chat_id: g.chat, message_id: g.msg, text: lines.join('\n'), parse_mode: 'HTML' });
    if (!r.ok && gone(r)) { forget(g); snapshot(g, 'cancelled'); return; }
    // a channel where the bot may post but not edit: the answer comes as a new post instead
    if (!r.ok && g.ch) { r = await api('sendMessage', { chat_id: g.chat, text: lines.join('\n'), parse_mode: 'HTML', reply_parameters: { message_id: g.msg, allow_sending_without_reply: true } }); }
    g.due = now() + C.pauseMs;
    snapshot(g);
  }
  const afterPause = (g) => (g.r < g.rounds ? nextRound(g) : finish(g));

  // ── the end: the winner, Qorbobo's gifts, the group's tree ──
  function awards(g, t) {
    const out = [];
    const knower = g.players.filter((p) => p.asked >= 2).sort((a, b) => b.right / b.asked - a.right / a.asked || b.right - a.right)[0];
    if (knower && knower.right) { out.push(t.awKnower(esc(knower.name), knower.right, knower.asked)); }
    const seen = Object.entries(g.seen).filter(([, v]) => v[1] >= 2).map(([id, v]) => ({ p: P(g, Number(id)), share: v[0] / v[1] })).filter((x) => x.p).sort((a, b) => b.share - a.share);
    if (seen.length >= 2 && seen[0].share > seen[seen.length - 1].share) { out.push(t.awOpen(esc(seen[0].p.name)), t.awSecret(esc(seen[seen.length - 1].p.name))); }
    let pair = null;
    for (let i = 0; i < g.players.length; i++) {
      for (let j = i + 1; j < g.players.length; j++) {
        const a = g.players[i], b = g.players[j], ab = g.know[a.id + ':' + b.id], ba = g.know[b.id + ':' + a.id];
        if (!ab || !ba || !ab[0] || !ba[0]) { continue; }
        const sc = ab[0] + ba[0];
        if (!pair || sc > pair.sc) { pair = { a, b, sc }; }
      }
    }
    if (pair && g.players.length >= 4) { out.push(t.awPair(esc(pair.a.name), esc(pair.b.name))); }
    return out;
  }
  async function finish(g, why) {
    if (g.phase === 'done') { return; }
    g.phase = 'done';
    const t = T(g.lang);
    forget(g);
    if (!g.rounds || g.r === 0) { snapshot(g, 'cancelled'); stat('qb_cancel'); return api('sendMessage', Object.assign(to(g), { text: t.stopped })); }
    if (why === 'empty' && guessers(g).every((p) => !p.pts)) {
      // it fizzled out before anyone scored: no scoreboard of zeros, just a way to start again when people are really here
      done.set(g.id, g); g.endedAt = now();
      snapshot(g, 'cancelled'); stat('qb_cancel'); stat('qb_dead');
      return api('sendMessage', Object.assign(to(g), { text: t.nobodyHere, reply_markup: { inline_keyboard: [[{ text: t.bAgain, callback_data: `qb|${g.id}|E|again` }]] } }));
    }
    const board = guessers(g).slice().sort((a, b) => b.pts - a.pts || b.right - a.right);
    if (!board.length) { done.set(g.id, g); g.endedAt = now(); snapshot(g, 'cancelled'); stat('qb_cancel'); return api('sendMessage', Object.assign(to(g), { text: t.nobodyHere })); }
    const winners = board.filter((p) => p.pts === board[0].pts);
    const grp = await group(g.chat);
    const full = g.r >= g.rounds;
    const hung = full ? hang(grp) : false;
    if (full) { grp.d.games++; }
    grp.d.used = (grp.d.used || []).concat(g.used).slice(-400);
    if (!g.ch) { for (const p of g.players) { member(grp, p.id, p.name, p.right); } } // a channel's subscribers are not "the group's people"
    const lines = [why ? t.stoppedEarly : t.over, '', winners.length > 1 ? t.winners(cut(g, winners.map((p) => esc(p.name))), board[0].pts) : t.winner(esc(board[0].name), board[0].pts), ''];
    lines.push(...board.slice(0, g.ch ? C.chTop : 99).map((p, i) => `${i + 1}. ${esc(p.name)} · ${p.pts}`));
    if (winners.length === 1 && board[1] && board[0].pts - board[1].pts === 1) { lines.push('', t.close(esc(board[1].name))); }
    const aw = full && !g.ch ? awards(g, t) : [];
    if (aw.length) { lines.push('', t.awardsHead, ...aw); }
    if (full) { lines.push('', ...treeLines(grp, t, hung)); const rk = grp.d.games >= 2 ? rankLine(grp, t) : null; if (rk) { lines.push(rk); } }
    const d = (a) => `qb|${g.id}|E|${a}`;
    const kb = [[{ text: t.bAgain, callback_data: d('again') }, { text: t.bMine, callback_data: d('me') }]];
    if (full && !grp.daily && !g.ch) { kb.push([{ text: t.bDailyOn, callback_data: 'qd|on|x' }]); } // the easiest moment to ask: right after a good game
    kb.push([{ text: t.bAdd, url: groupLink() }]);
    if (appLink()) { kb[kb.length - 1].push({ text: t.bTree, url: appLink() }); }
    await api('sendMessage', Object.assign(to(g), { text: lines.join('\n'), parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } }));
    g.board = board.map((p) => p.id); g.endedAt = now();
    if (g.ch) { stat('qb_channel_finish'); }
    done.set(g.id, g);
    stat(full ? 'qb_finish' : 'qb_cancel');
    snapshot(g, full ? 'done' : 'cancelled');
    saveGroup(grp);
  }
  function mine(g, uid, lang) {
    const p = P(g, uid), t = T(p ? p.lang : lang);
    if (!p) { return t.old; }
    const best = (pairs) => { let top = null; for (const [who, v] of pairs) { if (v[1] && v[0] && (!top || v[0] / v[1] > top.v[0] / top.v[1] || (v[0] / v[1] === top.v[0] / top.v[1] && v[0] > top.v[0]))) { top = { who, v }; } } return top ? `${P(g, top.who).name} (${top.v[0]}/${top.v[1]})` : '—'; };
    const others = g.players.filter((x) => x.id !== uid);
    return t.mine(best(others.map((x) => [x.id, g.know[x.id + ':' + uid] || [0, 0]])), best(others.map((x) => [x.id, g.know[uid + ':' + x.id] || [0, 0]])), (g.board || []).indexOf(uid) + 1, g.players.length, p.pts);
  }

  // ── taps ──
  async function onTap(cb) {
    m.taps++;
    const [, id, where, act] = String(cb.data).split('|'), from = cb.from, lang = langOf(from.language_code), t = T(lang);
    const g = games.get(id);
    if (where === 'P') { // "play in a group", tapped in the private chat
      if (!isOpen(from.id)) { return toast(cb, t.old); }
      toast(cb);
      return sendIntro(from);
    }
    if (where === 'E') {
      const old = done.get(id);
      if (act === 'me') { return toast(cb, old ? mine(old, from.id, lang) : t.old, true); }
      const chat = cb.message && cb.message.chat.id;
      if (!chat || !enabled(chat)) { return toast(cb, t.old); }
      const cur = games.get(byChat.get(chat));
      if (cur && cur.phase === 'lobby') { return join(cur, cb, t); }
      if (cur) { return toast(cb, t.busyChat); }
      if (cb.message.chat.type === 'channel') { // in a channel only an admin opens the next game, and it waits for its host again
        if (!(await isGroupAdmin(chat, from.id))) { return toast(cb, t.onlyAdmin); }
        toast(cb); stat('qb_again');
        return openChannelLobby(chat, cb.message.chat.title, old ? old.lang : null);
      }
      if (byUser.has(from.id) && !freeFromLobby(from.id)) { return toast(cb, t.elsewhere); }
      toast(cb); stat('qb_again');
      // "gm_<lang>": the button under Archa's message to every group (src/groupmsg.js), in that group's language
      const gmLang = (/^gm_(uz|ru|en)$/.exec(id) || [])[1] || null;
      return openLobby(chat, from, cb.message.chat.title, old ? old.lang : gmLang, cb.message.is_topic_message ? cb.message.message_thread_id : null);
    }
    if (!g) { return toast(cb, t.old); }
    if (where === 'L') {
      if (g.phase !== 'lobby') { return toast(cb, t.old); }
      if (act === 'join') { return join(g, cb, t); }
      if (g.ch) {
        if (!(await isGroupAdmin(g.chat, from.id))) { return toast(cb, t.onlyAdmin); }
        if (g.phase !== 'lobby' || g.busy) { return toast(cb); }
        if (byUser.has(from.id) && byUser.get(from.id) !== g.id && !freeFromLobby(from.id)) { return toast(cb, t.elsewhere); }
        if (!P(g, from.id)) { g.players.push(newPlayer(from)); byUser.set(from.id, g.id); }
        g.host = from.id; g.starter = from.id;
        toast(cb); g.busy = true; return startGame(g).finally(() => { g.busy = false; });
      }
      if (from.id !== g.starter && !(await isGroupAdmin(g.chat, from.id))) { return toast(cb, t.onlyStarter); }
      if (g.phase !== 'lobby' || g.busy) { return toast(cb); }
      if (g.players.length < C.min) { return toast(cb, t.need(C.min)); }
      toast(cb); g.busy = true; return startGame(g).finally(() => { g.busy = false; });
    }
    // an answer button
    if (g.phase !== 'round' || Number(where) !== g.r) { return toast(cb, t.late); }
    const rd = g.round, i = Number(String(act).slice(1));
    if (act[0] !== 'a' || !(i >= 0 && i < rd.n)) { return toast(cb); }
    let p = P(g, from.id), fresh = false;
    if (!p) { // late? answering is joining: they guess from now on, and are mehmon in the next game
      if (byUser.has(from.id) && !freeFromLobby(from.id)) { return toast(cb, t.elsewhere); }
      if (g.players.length >= (g.ch ? C.chCap : C.cap)) { return toast(cb, t.full); }
      p = newPlayer(from); g.players.push(p); byUser.set(from.id, g.id); fresh = true; stat('qb_late');
      const grp = groups.get(g.chat); if (grp && !g.ch) { member(grp, from.id, nameOf(from), 0); }
      // a small game grows with its latecomers: they get their own turns as mehmon, and the game gets the rounds for it
      if (!g.ch && g.order.length < 6 && g.rounds < C.maxRounds) { g.order.push(p.id); g.rounds = Math.min(C.maxRounds, g.rounds + 2); }
    }
    const tp = T(p.lang), opt = `${LETTERS[i]}) ${qText(rd.qid, p.lang, '').o[i]}`;
    p.tapped = true; p.away = 0; stat('qb_answer');
    if (rd.m === p.id) { rd.ans = i; earlyEnd(g); return toast(cb, g.ch ? tp.chHostDone(opt) : tp.mehmonPicked(opt)); }
    rd.picks[p.id] = i; earlyEnd(g);
    return toast(cb, fresh ? tp.joinedLate(opt) : tp.picked(opt));
  }

  // ── Kun savoli: one question a day, nobody has to be online together ──
  const kbDaily = (n, day) => ({ inline_keyboard: [LETTERS.slice(0, n).map((L, i) => ({ text: L, callback_data: `qd|${day}|a${i}` }))] });
  async function dailyPost(grp, day) {
    const ids = Object.keys(grp.d.members);
    if (ids.length < C.min) { return; }
    const t = T(grp.lang), mid = ids[grp.d.di % ids.length], mn = grp.d.members[mid].n;
    const qid = pickQuestion(grp), qq = qText(qid, grp.lang, esc(mn));
    grp.d.ds = { day, msg: null, qid, m: Number(mid), mn, ans: null, picks: {}, done: false }; // set before sending, so a slow send is never posted twice
    const text = [t.dailyHead(esc(mn)), '', `<b>${qq.q}</b>`, '', ...qq.o.map((o, i) => `${LETTERS[i]}) ${esc(o)}`), '', t.dailyHint(esc(mn))].join('\n');
    const r = await api('sendMessage', Object.assign(to({ chat: grp.chat, thread: grp.d.thread }), { text, parse_mode: 'HTML', reply_markup: kbDaily(qq.o.length, day) }));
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
      for (const [uid, v] of knew) { member(grp, uid, v.n, 1); }
      lines.push(t.answer(esc(ds.mn), `${LETTERS[ds.ans]}) ${esc(qq.o[ds.ans])}`), knew.length ? t.knew(knew.map(([, v]) => esc(v.n)).join(', ')) : t.nobody);
    }
    if (taps >= C.min) { const hung = hang(grp); lines.push('', ...treeLines(grp, t, hung)); }
    const rk = rankLine(grp, t); if (rk) { lines.push(rk); }
    grp.d.ignored = taps ? 0 : (grp.d.ignored || 0) + 1;
    const stop = grp.d.ignored >= 2;
    if (stop) { grp.daily = false; grp.d.ignored = 0; lines.push('', t.dailyStopped); }
    // the evening answer is when people are around: one tap from here starts a game
    const body = { chat_id: grp.chat, message_id: ds.msg, text: lines.join('\n'), parse_mode: 'HTML' };
    if (!stop && taps && enabled(grp.chat)) { body.reply_markup = { inline_keyboard: [[{ text: t.bPlay, callback_data: 'qb|0|E|again' }]] }; }
    await api('editMessageText', body);
    saveGroup(grp);
  }
  async function dailySwitch(grp, on, t, thread) {
    grp.daily = on; grp.d.ignored = 0; grp.d.thread = thread || null;
    if (on) { stat('qb_daily_on'); }
    if (!on) { await api('sendMessage', Object.assign(to({ chat: grp.chat, thread }), { text: t.dailyOff })); } else {
      const few = Object.keys(grp.d.members).length < C.min;
      await api('sendMessage', Object.assign(to({ chat: grp.chat, thread }), { text: t.dailyOn + (few ? '\n\n' + t.dailyNeed(C.min) : ''), reply_markup: { inline_keyboard: [[{ text: t.bDailyJoin, callback_data: 'qd|join|x' }]] } }));
    }
    await saveGroup(grp);
  }
  async function onDailyTap(cb) {
    m.taps++;
    const [, day, act] = String(cb.data).split('|'), from = cb.from, lang = langOf(from.language_code), t = T(lang);
    const chat = cb.message && cb.message.chat.id;
    if (!chat) { return toast(cb); }
    const grp = await group(chat), name = nameOf(from);
    if (day === 'join') { member(grp, from.id, name, 0); stat('qb_daily_join'); return toast(cb, t.dailyJoined(Math.max(0, C.min - Object.keys(grp.d.members).length))); }
    if (day === 'on') { // the button under a finished game
      if (!enabled(chat)) { return toast(cb, t.old); }
      if (grp.daily) { return toast(cb, t.dailyAlready); }
      if (!(await isGroupAdmin(chat, from.id))) { return toast(cb, t.onlyAdmin); }
      toast(cb);
      return dailySwitch(grp, true, T(grp.lang || lang), cb.message.is_topic_message ? cb.message.message_thread_id : null);
    }
    const ds = grp.d.ds;
    if (!ds || ds.done || ds.day !== day) { return toast(cb, t.dailyClosed); }
    const i = Number(String(act).slice(1)), o = qText(ds.qid, lang, '').o;
    if (!(i >= 0 && i < o.length)) { return toast(cb); }
    member(grp, from.id, name, 0);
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
      if (Object.keys(grp.d.members).length < C.min) { continue; } // still waiting for players: must not use up the budget of groups that are ready
      if (hour >= 12 && hour < 21 && (!ds || ds.day !== day)) { budget--; jobs.push(dailyPost(grp, day).catch((e) => console.warn('[qorbobo] daily', e.message))); }
    }
    return jobs;
  }

  // ── messages: commands in groups, the switch for admins ──
  const CMD = /^\/(qorbobo_stop|qorbobo|kunsavoli|qstats|start)(?:@(\w+))?(?:\s+(\S+))?\s*$/i;
  function maybe(u) {
    if (u.callback_query) { return /^q[bd]\|/.test(u.callback_query.data || ''); }
    const msg = u.message;
    if (!msg || !msg.text || !msg.from || msg.text[0] !== '/') { return false; }
    const c = CMD.exec(msg.text);
    if (!c) { return false; }
    const cmd = c[1].toLowerCase(), grp = msg.chat.type === 'group' || msg.chat.type === 'supergroup';
    // a start with our "qb" parameter anywhere, and in a group also a bare /start@<this bot>: Telegram apps sometimes
    // drop the parameter of an "add to group" link, and a start addressed to the bot in a group can only mean the game
    if (cmd === 'start') { return c[3] === 'qb' ? (grp || msg.chat.type === 'private') : (grp && !c[3] && !!c[2]); }
    return grp || (msg.chat.type === 'private' && (cmd === 'qorbobo' || cmd === 'qstats'));
  }
  async function setMode(v) {
    mode = v;
    await q("INSERT INTO settings (key, value) VALUES ('qb_mode', $1) ON CONFLICT (key) DO UPDATE SET value=$1", [v]).catch((e) => console.warn('[qorbobo]', e.message));
    if (v === 'on') {
      for (const lg of ['uz', 'ru', 'en']) { const body = { scope: { type: 'all_group_chats' }, commands: T(lg).commands }; if (lg !== 'uz') { body.language_code = lg; } await tg.call('setMyCommands', body); }
    } else { for (const lg of [null, 'ru', 'en']) { await tg.call('deleteMyCommands', Object.assign({ scope: { type: 'all_group_chats' } }, lg ? { language_code: lg } : {})); } }
    if (opts.onMode) { Promise.resolve().then(() => opts.onMode(v)).catch((e) => console.warn('[qorbobo]', e.message)); } // the private menu shows or hides the game
  }
  async function onMessage(msg) {
    const c = CMD.exec(msg.text), cmd = c[1].toLowerCase(), arg = (c[3] || '').toLowerCase(), from = msg.from, chat = msg.chat.id;
    if (c[2] && botName() && c[2].toLowerCase() !== String(botName()).toLowerCase()) { return false; } // a command for another bot
    if (cmd === 'start' && arg !== 'qb' && !(msg.chat.type !== 'private' && !arg && c[2])) { return false; } // "start qb", or /start@<this bot> in a group
    const isArcha = admins.has(String(from.id));
    if (cmd === 'qstats' && msg.chat.type !== 'private') { return true; }
    if (msg.chat.type === 'private') {
      if (cmd === 'start') { if (!isOpen(from.id)) { return false; } await sendIntro(from); return true; } // t.me/<bot>?start=qb: the same answer as the button
      if (cmd === 'qstats' || (cmd === 'qorbobo' && arg === 'stats')) {
        if (!isArcha) { return false; }
        await tg.call('sendMessage', { chat_id: chat, text: await statsText(), parse_mode: 'HTML', disable_web_page_preview: true });
        return true;
      }
      if (isArcha && ['off', 'test', 'on'].includes(arg)) { await setMode(arg); }
      if (isArcha) {
        await tg.call('sendMessage', { chat_id: chat, text: `Qorbobo is ${mode.toUpperCase()}.\n\n/qorbobo off: nobody can play\n/qorbobo test: only groups where an Archa admin sends /qorbobo@${botName()}\n/qorbobo on: every group\n/qstats: the game's numbers\n\nLive now: ${[...games.values()].filter((g) => g.phase !== 'lobby').length} games, ${[...games.values()].filter((g) => g.phase === 'lobby').length} lobbies. Test groups: ${okGroups.size}.`,
          reply_markup: mode === 'off' ? undefined : { inline_keyboard: [[groupButton(langOf(from.language_code))]] } });
        return true;
      }
      if (mode !== 'on') { return false; }
      await sendIntro(from);
      return true;
    }
    if (mode === 'test' && isArcha && !okGroups.has(String(chat))) {
      okGroups.add(String(chat));
      await q("INSERT INTO settings (key, value) VALUES ('qb_ok', $1) ON CONFLICT (key) DO UPDATE SET value=$1", [[...okGroups].join(',')]).catch(() => {});
    }
    if (!enabled(chat)) { return true; } // switched off: stay silent in groups
    const lang = langOf(from.language_code), t = T(lang);
    const thread = msg.is_topic_message ? msg.message_thread_id : null;
    if (cmd === 'qorbobo' || cmd === 'start') { await openLobby(chat, from, msg.chat.title, null, thread); return true; }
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
      await dailySwitch(grp, !grp.daily, T(grp.lang || lang), thread);
      return true;
    }
    return true;
  }
  /** A post in a channel where the bot is an admin: "/qorbobo" (or "/start qb") opens a game there. Returns true when it was ours. */
  async function onChannelPost(post) {
    if (!post || !post.chat || post.chat.type !== 'channel' || !post.text) { return false; }
    const c = CMD.exec(post.text);
    if (!c) { return false; }
    const cmd = c[1].toLowerCase();
    if (c[2] && botName() && c[2].toLowerCase() !== String(botName()).toLowerCase()) { return false; }
    if (!(cmd === 'qorbobo' || (cmd === 'start' && (c[3] || '').toLowerCase() === 'qb'))) { return false; }
    if (!enabled(post.chat.id)) { return true; }
    if (byChat.has(post.chat.id)) { return true; } // one game at a time; the open one is right there
    const grp = await group(post.chat.id);
    await openChannelLobby(post.chat.id, post.chat.title, grp.isNew ? null : grp.lang);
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
  function run(g, fn) { g.busy = true; return Promise.resolve().then(() => fn(g)).catch((e) => console.warn('[qorbobo]', fn.name, e.message)).finally(() => { g.busy = false; }); }
  function tick() {
    const t = now(), jobs = [];
    for (const g of games.values()) {
      if (g.busy) { continue; }
      if (g.phase === 'lobby') { if (t >= g.due) { jobs.push(run(g, lobbyEnd)); } else if (g.dirty && t - g.edited >= 1500) { jobs.push(run(g, lobbyEdit)); } }
      else if (g.phase === 'round') { if (t >= g.due) { jobs.push(run(g, reveal)); } else if (g.round.half && t >= g.round.half) { jobs.push(run(g, counter)); } }
      else if (g.phase === 'pause') { if (t >= g.due) { jobs.push(run(g, afterPause)); } }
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
      if ((g.phase === 'round' || g.phase === 'reveal') && g.order && g.order.length) { g.mi = (g.mi - 1 + g.order.length) % g.order.length; } // the same mehmon gets the question again
      g.phase = 'pause'; g.round = null; g.due = now() + 4000;
      for (const p of g.players) { p.away = Math.min(p.away, 1); }
      if (g.rounds) { api('sendMessage', Object.assign(to(g), { text: T(g.lang).resumed })); }
    }
    const daily = await q('SELECT chat_id, title, lang, daily, data FROM qb_groups WHERE daily').catch(() => ({ rows: [] }));
    for (const r of daily.rows) { const grp = freshGroup(r.chat_id); grp.title = r.title || ''; grp.lang = r.lang || 'uz'; grp.daily = true; Object.assign(grp.d, r.data || {}); groups.set(grp.chat, grp); }
    if (games.size) { console.log(`[qorbobo] resumed ${games.size} games`); }
    if (autoTick !== false && !timer) { timer = setInterval(() => { tick().catch((e) => console.warn('[qorbobo] tick', e.message)); }, 1000); timer.unref(); }
  }
  /** Before the server stops: every live game and changed group goes to the database, so the next start resumes them. */
  async function shutdown() {
    if (timer) { clearInterval(timer); timer = null; }
    await Promise.all([...games.values()].map((g) => snapshot(g)).concat([...saving.values()], [...groups.values()].filter((x) => x.dirty).map(saveGroup)));
  }
  // ── /qstats: the game's own numbers, for Archa admins in the private chat ──
  // Daily counters live in stat_days (written by the server every 30 s); groups come from qb_groups; "live" is this process.
  async function statsText() {
    const d0 = dayOf(now()), d1 = dayOf(now() - 86400000);
    const rows = (await q("SELECT day::text AS day, type, n FROM stat_days WHERE type LIKE 'qb%' AND day >= $1::date", [d1]).catch(() => ({ rows: [] }))).rows;
    const v = (k, d) => { const r = rows.find((x) => x.type === k && String(x.day).slice(0, 10) === d); return r ? Number(r.n) : 0; };
    const two = (k) => `${v(k, d0)} (${v(k, d1)})`, pct = (a, b) => (b ? ' ' + Math.round(a / b * 100) + '%' : '');
    const gr = (await q(`SELECT count(*)::int AS total, count(*) FILTER (WHERE (data->>'games')::int >= 1)::int AS played,
        count(*) FILTER (WHERE (data->>'games')::int >= 2)::int AS back, count(*) FILTER (WHERE daily)::int AS daily,
        count(*) FILTER (WHERE (data->>'streak')::int >= 2 AND data->>'day' >= $1)::int AS streak,
        count(*) FILTER (WHERE daily AND (SELECT count(*) FROM jsonb_object_keys(data->'members')) < $2)::int AS waiting FROM qb_groups /* totals */`, [d1, C.min]).catch(() => ({ rows: [] }))).rows[0] || {};
    const top = (await q(`SELECT title, data FROM qb_groups /* top */ WHERE (data->>'games')::int >= 1 ORDER BY (data->>'games')::int DESC, updated_at DESC LIMIT 5`).catch(() => ({ rows: [] }))).rows;
    const live = [...games.values()], n = (x) => Number(x || 0);
    const lines = [
      `🎅 <b>Qorbobo</b> · mode ${mode.toUpperCase()}`,
      '<i>today, with yesterday in brackets (Tashkent time). Counts are up to 30 s behind.</i>',
      '',
      '<b>Private chat</b>',
      `opened "Guruhda o'ynash": ${two('qb_open')}`,
      '',
      '<b>Games</b>',
      `lobbies: ${two('qb_lobby')} · started: ${two('qb_start')}${pct(v('qb_start', d0), v('qb_lobby', d0))} · finished: ${two('qb_finish')}${pct(v('qb_finish', d0), v('qb_start', d0))}`,
      `two-player games: ${two('qb_duel')} · started but nobody answered: ${two('qb_dead')}`,
      `first question waited for players: ${two('qb_wait')} · got going after the wait: ${two('qb_wait_ok')}`,
      `lobbies nobody joined, or stopped: ${two('qb_cancel')}`,
      `joined a lobby: ${two('qb_join')} · joined mid-game: ${two('qb_late')}`,
      `players in started games: ${two('qb_players')} · answers tapped: ${two('qb_answer')}`,
      `"play again" taps: ${two('qb_again')} · opened Archa from the game: ${two('qb_tree')}`,
      '',
      '<b>Groups</b>',
      `new: ${two('qb_group_new')} · all time: ${n(gr.total)} · finished a game: ${n(gr.played)} · came back for 2+: ${n(gr.back)}`,
      `playing on a second day in a row or longer: ${n(gr.streak)}`,
      `Kun savoli: on in ${n(gr.daily)} (${n(gr.waiting)} still waiting for players) · switched on: ${two('qb_daily_on')} · posted: ${two('qb_daily')}`,
      '',
      `<b>Live now</b>: ${live.filter((g) => g.phase !== 'lobby').length} games, ${live.filter((g) => g.phase === 'lobby').length} lobbies${mode === 'test' ? ` · test groups: ${okGroups.size}` : ''}`
    ];
    // questions, over all days: which are guessed most and least, and which the guest most often leaves unanswered
    const qq = (await q("SELECT type, sum(n)::int AS n FROM stat_days WHERE type LIKE 'qq%' GROUP BY type").catch(() => ({ rows: [] }))).rows;
    const per = new Map();
    for (const r of qq) { const mm = /^qq([grn])_(\d+)$/.exec(r.type); if (mm) { const o = per.get(mm[2]) || { g: 0, r: 0, n: 0 }; o[mm[1]] = Number(r.n); per.set(mm[2], o); } }
    const name = (id) => { const x = QBY.get(Number(id)); return x ? esc(x.uz[0].split('{n}').join('…').slice(0, 42)) : '#' + id; };
    const rated = [...per].filter(([, o]) => o.g >= 20).map(([id, o]) => ({ id, share: o.r / o.g, g: o.g })).sort((a, b) => b.share - a.share);
    if (rated.length >= 6) {
      const row = (x) => `${Math.round(x.share * 100)}% · ${name(x.id)} (${x.g})`;
      lines.push('', '<b>Questions</b> (guessed right · question · guesses)', 'easiest:', ...rated.slice(0, 3).map(row), 'hardest:', ...rated.slice(-3).reverse().map(row));
      const skipped = [...per].filter(([, o]) => o.n >= 3).sort((a, b) => b[1].n - a[1].n).slice(0, 3);
      if (skipped.length) { lines.push('left unanswered by the guest most often:', ...skipped.map(([id, o]) => `${o.n}× · ${name(id)}`)); }
    }
    if (top.length) {
      lines.push('', '<b>Top groups</b>');
      top.forEach((r, i) => { const d = r.data || {}; lines.push(`${i + 1}. ${esc(r.title || 'no name')} · ${n(d.games)} games · tree ${n(d.orn)}/${C.goal}${n(d.streak) >= 2 ? ` · 🔥 ${n(d.streak)}` : ''}`); });
    }
    return lines.join('\n');
  }
  function health() {
    const live = [...games.values()], out = { mode, games: live.filter((g) => g.phase !== 'lobby').length, lobbies: live.filter((g) => g.phase === 'lobby').length, taps: m.taps, worst: m.worst, flood: m.flood, waited: m.waited || 0, skipped: m.skipped || 0 };
    m.taps = 0; m.worst = 0; m.flood = 0; m.waited = 0; m.skipped = 0;
    return out;
  }
  return { maybe, onUpdate, onChannelPost, channelIntro: (lang, title) => T(lang).chIntro(esc(title || ''), '/qorbobo@' + botName()), tick, start, shutdown, health, liveCount: () => games.size, setMode, isOpen, groupLink, groupButton, statsText,
    privateCommand: (lang) => (mode === 'on' ? { command: 'qorbobo', description: T(lang).cmdPrivate } : null), _games: games, _groups: groups, _done: done, config: C, bank: BANK };
}

module.exports = { create, BANK };
