// The day in numbers, and the morning message.
//
//  · /today in the bot (admins, private chat): today against yesterday at the same hour, where the day is heading,
//    and the steps where people are lost. Sent by itself to the admins at 23:58 every night.
//  · The morning message: at a set time (08:00 by default) every tree owner whose tree was played overnight gets one
//    message: how many friends played, who is on top, a button back to the tree, and one line about what is new
//    (written by the admin the night before). Off until an admin sends /morning on.
//
// Everything it needs comes in through create({...}), so it can be tested without a database or Telegram.
'use strict';

const TEXT = {
  uz: {
    morning: (n, top, sc) => `🌅 Xayrli tong! Kechasi archangga ${n} ta do'sting o'ynadi.` + (top ? `\nEng tepada: ${top} (${sc}/10) 🏆` : '') + `\n\nKim seni eng yaxshi bilishini ko'r 👇`,
    btn: '🎄 Archamni ochish'
  },
  ru: {
    morning: (n, top, sc) => `🌅 Доброе утро! За ночь твою ёлку прошли друзья: ${n}.` + (top ? `\nНа вершине: ${top} (${sc}/10) 🏆` : '') + `\n\nПосмотри, кто знает тебя лучше всех 👇`,
    btn: '🎄 Открыть мою ёлку'
  },
  en: {
    morning: (n, top, sc) => `🌅 Good morning! ${n === 1 ? '1 friend' : n + ' friends'} played your tree overnight.` + (top ? `\nOn top: ${top} (${sc}/10) 🏆` : '') + `\n\nSee who knows you best 👇`,
    btn: '🎄 Open my tree'
  }
};

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pct = (a, b) => (b > 0 ? `${a >= b ? '+' : ''}${Math.round((a / b - 1) * 100)}%` : '');
const ratio = (a, b, d) => (b > 0 ? (a / b).toFixed(d === undefined ? 2 : d) : '-');
const share = (a, b) => (b > 0 ? Math.round((a / b) * 100) + '%' : '-');

// ── the tree recap: one message to every tree owner, about their whole tree, a bit cheeky ──
// s = { n, night, top, topSc, low, lowSc, avg }, pick = a number that chooses among the tips, the same for one person
const RECAP = {
  uz: {
    head: '🎄 archangning hisoboti keldi!',
    played: (s) => `${s.n} ta do'sting o'ynadi` + (s.night && s.night < s.n ? ` (${s.today ? 'bugun' : 'kechasi'} +${s.night})` : ''),
    top: (s) => `seni eng yaxshi biladi: ${s.top}, ${s.topSc}/10`,
    low: (s) => `eng kam biladi: ${s.low}, ${s.lowSc}/10`,
    avg: (s) => `o'rtacha: ${s.avg}/10`,
    one: (s) => `bitta sodiq do'sting bor ekan: ${s.top} ${s.topSc}/10 topdi. endi qolganlarini ham chaqir!`,
    verdict: ["sen juda sirli odamsan, yoki do'stlaring soxta 😅", "hmm, do'stlaring seni yarim-yorti bilishadi 🤔", "yomon emas, lekin hali ochilmagan sirlaring bor ekan 😎", "do'stlaring seni juda zo'r bilishadi, shunday do'stlarni asra 🔥"],
    tipLow: (s) => `maslahat: ${s.low} bilan bir choy ichib, yaxshilab gaplashib ol 😂`,
    tips: ["maslahat: telefonni bir chetga qo'yib, do'stlaring bilan ko'proq vaqt o'tkaz", "maslahat: 10/10 topganlarni qadrla, soxtalaridan uzoqroq yur 😂", "maslahat: shu hafta eng yaqin do'stingga \"rahmat\" deb yoz, xursand bo'ladi", "maslahat: hali o'ynamaganlarga ham tashla, kim seni rostdan bilishini ko'rasan"],
    empty: "🎄 archang hali bo'm-bo'sh turibdi\n\nbirinchi bo'lib kim o'ynar ekan? havolani 2-3 ta do'stingga tashla, kim seni rostdan yaxshi bilishini bilib olasan ;)",
    btn: '🎄 Archamni ochish'
  },
  ru: {
    head: '🎄 отчёт по твоей ёлке готов!',
    played: (s) => `твою ёлку прошли друзья: ${s.n}` + (s.night && s.night < s.n ? ` (${s.today ? 'сегодня' : 'за ночь'} +${s.night})` : ''),
    top: (s) => `лучше всех тебя знает: ${s.top}, ${s.topSc}/10`,
    low: (s) => `хуже всех: ${s.low}, ${s.lowSc}/10`,
    avg: (s) => `в среднем: ${s.avg}/10`,
    one: (s) => `у тебя один верный друг: ${s.top} угадал ${s.topSc}/10. зови остальных!`,
    verdict: ['ты очень загадочный человек, или друзья ненастоящие 😅', 'хмм, друзья знают тебя наполовину 🤔', 'неплохо, но у тебя ещё есть секреты 😎', 'друзья знают тебя отлично, береги таких 🔥'],
    tipLow: (s) => `совет: выпей чаю с ${s.low} и поговорите по душам 😂`,
    tips: ['совет: отложи телефон и проведи больше времени с друзьями', 'совет: цени тех, кто угадал 10/10, а от фейковых держись подальше 😂', 'совет: напиши лучшему другу «спасибо» на этой неделе, ему будет приятно', 'совет: отправь ёлку тем, кто ещё не прошёл, и узнаешь, кто тебя правда знает'],
    empty: '🎄 твоя ёлка пока пустая\n\nкто пройдёт её первым? отправь ссылку 2-3 друзьям и узнай, кто тебя правда знает ;)',
    btn: '🎄 Открыть мою ёлку'
  },
  en: {
    head: '🎄 your tree report is here!',
    played: (s) => `${s.n === 1 ? '1 friend' : s.n + ' friends'} played your tree` + (s.night && s.night < s.n ? ` (+${s.night} ${s.today ? 'today' : 'overnight'})` : ''),
    top: (s) => `knows you best: ${s.top}, ${s.topSc}/10`,
    low: (s) => `knows you least: ${s.low}, ${s.lowSc}/10`,
    avg: (s) => `average: ${s.avg}/10`,
    one: (s) => `one loyal friend so far: ${s.top} got ${s.topSc}/10. now call the rest!`,
    verdict: ['you are a total mystery, or your friends are fake 😅', 'hmm, your friends know you about halfway 🤔', 'not bad, but you still have some secrets 😎', 'your friends know you really well, keep them close 🔥'],
    tipLow: (s) => `tip: grab a tea with ${s.low} and have a real talk 😂`,
    tips: ['tip: put the phone down and spend more time with your friends', 'tip: value the ones who got 10/10, stay away from the fake ones 😂', 'tip: text your closest friend "thank you" this week, it will make their day', 'tip: send your tree to the ones who have not played yet, see who really knows you'],
    empty: '🎄 your tree is still empty\n\nwho plays it first? send the link to 2 or 3 friends and find out who really knows you ;)',
    btn: '🎄 Open my tree'
  }
};
function recapText(lang, s, pick) {
  const t = RECAP[lang] || RECAP.uz;
  if (!s || !s.n) { return t.empty; }
  if (s.n === 1) { return [t.head, '', t.played(s), '', t.one(s)].join('\n'); }
  const lines = [t.head, '', t.played(s), t.top(s)];
  const showLow = s.n >= 3 && s.low && s.lowSc < s.topSc && s.lowSc <= 6; // 8/10 is no reason to tease anyone
  if (showLow) { lines.push(t.low(s)); }
  lines.push(t.avg(s), '');
  const a = Number(s.avg);
  lines.push(t.verdict[a >= 8 ? 3 : a >= 6 ? 2 : a >= 4 ? 1 : 0]);
  lines.push('', showLow && s.lowSc <= 3 ? t.tipLow(s) : t.tips[pick % t.tips.length]);
  return lines.join('\n');
}

function tashNow(at) {
  const d = new Date(at + 5 * 3600000);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), min: d.getUTCMinutes() };
}
const dayBefore = (day) => new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
/** midnight of a Tashkent day, as a moment */
const midnight = (day) => new Date(Date.parse(day + 'T00:00:00Z') - 5 * 3600000);

function create(opts) {
  const q = opts.q, tg = opts.tg, admins = opts.admins || new Set();
  const now = opts.now || (() => Date.now());
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const stat = opts.stat || (() => {});
  const appUrl = opts.appUrl || (() => '');
  // messages a second: full speed, half while many group games run, and a trickle while the database is struggling
  // (every message brings people back into the app, so sending fast at a busy moment makes the busy moment worse)
  const rate = () => { const b = opts.busy ? opts.busy() : 0; return b >= 2 ? 3 : b ? 10 : (opts.rate || 20); };
  const extra = opts.extraButton || (() => null); // a second button under the tree one (the Qorbobo game, while it is on)
  const ready = opts.ready || (() => true); // the plays_finished index, without which the overnight list reads the whole table

  let cfg = { on: false, at: '08:00', news: {} };
  let run = null; // { day, from, cut, last, sent, fail, total, done }
  let reportDay = '';
  let running = false;
  let recap = null; // { at, last, sent, fail, done, stopped }: the one-off tree recap to every owner
  let recapRunning = false;

  const save = (key, v) => q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [key, JSON.stringify(v)]);
  async function load() {
    for (const r of (await q("SELECT key, value FROM settings WHERE key IN ('morning', 'morning_run', 'report_day', 'recap_run')")).rows) {
      try {
        if (r.key === 'morning') { cfg = Object.assign(cfg, JSON.parse(r.value)); }
        if (r.key === 'morning_run') { run = JSON.parse(r.value); }
        if (r.key === 'report_day') { reportDay = JSON.parse(r.value); }
        if (r.key === 'recap_run') { recap = JSON.parse(r.value); if (recap.max === undefined && !recap.sent) { recap.last = 2147483647; recap.max = 0; } }
      } catch (e) { /* a broken setting is ignored */ }
    }
  }

  // ── the day in numbers ──
  const TYPES = ['new_user', 'tree_create', 'play_start', 'play_finish', 'share', 'copy_link', 'story', 'insta', 'bot_start', 'web_to_tg',
    'join_gate', 'join_ok', 'igf_tap', 'igf_done', 'qb_lobby', 'qb_finish', 'morning_sent', 'morning_open', 'recap_sent', 'recap_open',
    'vl1', 'vl2', 'vl3', 'vl4', 'vl5', 'vi1', 'vi2', 'vi3', 'vwl1', 'vwl2', 'vwl3', 'vwl4', 'vwl5', 'vwi1', 'vwi2', 'vwi3'];
  async function report() {
    const t = tashNow(now()), y = dayBefore(t.day), frac = t.min / 60;
    const days = (await q('SELECT day::text AS day, type, n FROM stat_days WHERE day >= $1::date AND type = ANY($2)', [y, TYPES])).rows;
    const hours = (await q('SELECT day::text AS day, hour, type, n FROM stat_hours WHERE day >= $1::date', [y])).rows;
    const D = (day, type) => Number((days.find((r) => r.day === day && r.type === type) || {}).n || 0);
    const H = (day, hour, type) => Number((hours.find((r) => r.day === day && Number(r.hour) === hour && r.type === type) || {}).n || 0);
    // yesterday "by this time": the hours before this one, and the same share of this hour
    const yHours = new Set(hours.filter((r) => r.day === y).map((r) => Number(r.hour)));
    const comparable = yHours.has(0) || yHours.has(1); // hourly numbers for all of yesterday (they started on 2 December)
    const ySoFar = (type) => { let n = 0; for (let h = 0; h < t.hour; h++) { n += H(y, h, type); } return n + H(y, t.hour, type) * frac; };
    // players: the total at the first count of each hour
    const snap = (day, hour) => H(day, hour, 'users');
    const users = opts.users ? opts.users() : 0;
    const todayStart = snap(t.day, 0), yStart = snap(y, 0);
    const lines = [`📊 <b>Archa, ${t.day}</b> · up to ${String(t.hour).padStart(2, '0')}:${String(t.min).padStart(2, '0')}`, ''];

    if (todayStart && users) {
      const today = users - todayStart;
      let l = `👥 Players today: <b>${fmt(today)}</b>`;
      const yAt = snap(y, t.hour), yNext = t.hour < 23 ? snap(y, t.hour + 1) : todayStart;
      if (yStart && yAt && yNext) {
        const at = yAt + (yNext - yAt) * frac;
        const ySame = at - yStart, yFull = todayStart - yStart;
        l += ` · yesterday by now ${fmt(ySame)} (<b>${pct(today, ySame)}</b>)`;
        if (ySame > 0) { lines.push(l, `   yesterday all day ${fmt(yFull)} · today is heading for about <b>${fmt(today * yFull / ySame)}</b>`); }
        else { lines.push(l); }
      } else { lines.push(l, `   (the hour-by-hour comparison with yesterday starts tomorrow)`); }
    } else if (users) { lines.push(`👥 Players in all: ${fmt(users)} (players-today starts at the next midnight)`); }

    const row = (label, type) => {
      const today = D(t.day, type), yAll = D(y, type);
      return comparable ? `${label}: <b>${fmt(today)}</b> · yesterday by now ${fmt(ySoFar(type))} (${pct(today, ySoFar(type))})`
        : `${label}: <b>${fmt(today)}</b> · yesterday all day ${fmt(yAll)}`;
    };
    lines.push('', row('🆕 New accounts', 'new_user'), row('🎄 Trees made', 'tree_create'), row('✅ Friends finished a quiz', 'play_finish'), row('📤 Shared', 'share'));

    // the steps where growth comes from, today against all of yesterday
    const f = (day) => ({ tree: D(day, 'tree_create') / Math.max(1, D(day, 'new_user')), plays: D(day, 'play_finish') / Math.max(1, D(day, 'tree_create')),
      shares: (D(day, 'share') + D(day, 'copy_link')) / Math.max(1, D(day, 'tree_create')) });
    const a = f(t.day), b = f(y);
    lines.push('', '<b>Growth engine</b> (today · yesterday)',
      `· new account makes a tree: ${share(a.tree, 1)} · ${share(b.tree, 1)}`,
      `· shares and links per new tree: ${a.shares.toFixed(2)} · ${b.shares.toFixed(2)}`,
      `· friends finishing per new tree: ${a.plays.toFixed(1)} · ${b.plays.toFixed(1)}`);

    // where people are lost before making a tree
    const gate = D(t.day, 'join_gate'), gateOk = D(t.day, 'join_ok'), igT = D(t.day, 'igf_tap'), igD = D(t.day, 'igf_done');
    const leaks = [];
    if (gate) { leaks.push(`· channel gate: shown ${fmt(gate)}, joined ${fmt(gateOk)}, <b>${fmt(Math.max(0, gate - gateOk))} did not make a tree</b>`); }
    if (igT) { leaks.push(`· Instagram follow: tapped ${fmt(igT)}, came back ${fmt(igD)}, <b>${fmt(Math.max(0, igT - igD))} lost</b>`); }
    if (leaks.length) { lines.push('', '<b>Lost before making a tree</b>', ...leaks); }

    const rs = D(t.day, 'recap_sent'), ro = D(t.day, 'recap_open');
    if (rs) { lines.push('', `🎄 Tree recap: sent ${fmt(rs)}, opened ${fmt(ro)} (${share(ro, rs)})`); }
    const ms = D(t.day, 'morning_sent'), mo = D(t.day, 'morning_open');
    if (ms) { lines.push('', `🌅 Morning message: sent ${fmt(ms)}, opened ${fmt(mo)} (${share(mo, ms)})`); }
    const qs = D(t.day, 'qb_lobby'), qf = D(t.day, 'qb_finish');
    if (qs) { lines.push(`🎅 Group games: opened ${fmt(qs)}, finished ${fmt(qf)}`); }

    // speed on real phones (one open in 50): how soon the tree shows, and taps that took long to answer
    const sp = (pre) => {
      const l = [1, 2, 3, 4, 5].map((i) => D(t.day, pre + 'l' + i)), n = l.reduce((x, v) => x + v, 0);
      const i3 = [1, 2, 3].map((i) => D(t.day, pre + 'i' + i)), ni = i3.reduce((x, v) => x + v, 0);
      return n ? `${share(l[0] + l[1], n)} under 2 s, ${share(l[3] + l[4], n)} over 3 s` + (ni ? `; slow taps ${share(i3[2], ni)}` : '') + ` (${fmt(n)} measured)` : '';
    };
    const spAll = sp('v'), spWeak = sp('vw');
    if (spAll || spWeak) { lines.push('', '⚡ <b>Speed</b> (tree on screen)', ...[spAll && `· phones: ${spAll}`, spWeak && `· weak phones: ${spWeak}`].filter(Boolean)); }

    // the best hour today
    const todayNew = hours.filter((r) => r.day === t.day && r.type === 'new_user').sort((p, r) => Number(r.n) - Number(p.n))[0];
    if (todayNew) { lines.push('', `⏰ Busiest hour today: ${String(todayNew.hour).padStart(2, '0')}:00 (${fmt(todayNew.n)} new accounts)`); }
    return lines.join('\n');
  }

  // ── /funcs: one line per function, Telegram vs Instagram, so the admin panel's heavy overview isn't needed just to
  // check this. All-time totals from stat_days (tiny, bump()'d on every event, never scans the big events table) plus
  // two cheap counts against ny_letters (small table of its own).
  async function funcs() {
    const types = ['share', 'copy_link', 'story', 'insta', 'nl_story', 'nl_story_save', 'nl_story_open'];
    const rows = (await q('SELECT type, sum(n)::bigint AS n FROM stat_days WHERE type = ANY($1) GROUP BY type', [types])).rows;
    const T = (type) => Number((rows.find((r) => r.type === type) || {}).n || 0);
    const letters = (await q(`SELECT count(*)::int AS n, count(*) FILTER (WHERE from_id < 0)::int AS web
                               FROM ny_letters`)).rows[0];
    const lines = ['📊 <b>Functions, all-time</b>', ''];
    lines.push('🎄 <b>Trees</b>',
      `· Shared on Telegram: ${fmt(T('share') + T('copy_link'))} · Telegram Story used: ${fmt(T('story'))}`,
      `· Shared to Instagram Story: ${fmt(T('insta'))}`);
    lines.push('', '💌 <b>Letters</b>',
      `· Written: ${fmt(letters.n)} (${fmt(letters.web)} from web/Instagram visitors)`,
      `· Instagram Story: triggered ${fmt(T('nl_story'))} · saved ${fmt(T('nl_story_save'))} · opened Instagram ${fmt(T('nl_story_open'))}`);
    return lines.join('\n');
  }

  async function toAdmins(text) {
    for (const id of admins) { await tg.call('sendMessage', { chat_id: Number(id), text, parse_mode: 'HTML', disable_web_page_preview: true }).catch(() => {}); }
  }

  // ── the morning message ──
  async function overnight(r) {
    // one lookup per played tree (OFFSET 0 keeps the planner from reading all of users and trees instead)
    return (await q(`WITH night AS MATERIALIZED (
          SELECT tree_id, count(*)::int AS n FROM plays WHERE finished_at IS NOT NULL AND finished_at >= $1 AND finished_at < $2 GROUP BY tree_id)
        SELECT o.owner_id, night.tree_id, o.code, o.lang, night.n
        FROM night CROSS JOIN LATERAL (
          SELECT t.owner_id, t.code, u.lang FROM trees t JOIN users u ON u.id = t.owner_id
          WHERE t.id = night.tree_id AND t.deleted_at IS NULL AND t.owner_id > 0 AND u.can_notify
            -- someone already back in the app this morning does not need calling back
            AND (u.last_seen IS NULL OR u.last_seen < $2::timestamptz - interval '30 minutes')
          OFFSET 0) o
        ORDER BY o.owner_id`, [r.from, r.cut])).rows;
  }
  function message(o, top) {
    const lang = TEXT[o.lang] ? o.lang : 'uz', tx = TEXT[lang];
    let text = tx.morning(o.n, top ? top.name : null, top ? top.score : 0);
    const news = (cfg.news || {})[lang];
    if (news) { text += `\n\n✨ ${news}`; }
    const rows = [[{ text: tx.btn, web_app: { url: `${appUrl()}/?t=${o.code}&from=morning` } }]];
    const b = extra(lang); if (b) { rows.push([b]); }
    return { chat_id: Number(o.owner_id), text, disable_web_page_preview: true, reply_markup: { inline_keyboard: rows } };
  }
  async function topOf(treeId) {
    return (await q('SELECT name, score FROM plays WHERE tree_id=$1 AND finished_at IS NOT NULL ORDER BY score DESC, finished_at ASC LIMIT 1', [treeId])).rows[0] || null;
  }
  async function send(r) {
    if (running) { return; }
    running = true;
    try {
      const list = (await overnight(r)).filter((o) => Number(o.owner_id) > r.last);
      if (!r.total) { r.total = list.length; await save('morning_run', r); }
      let pauseUntil = 0;
      const queue = list.slice();
      while (queue.length) {
        if (!cfg.on) { break; } // switched off halfway: stop, the rest are not sent
        if (pauseUntil > now()) { await sleep(pauseUntil - now()); }
        const wave = queue.splice(0, rate()), t0 = now();
        const res = await Promise.all(wave.map(async (o) => {
          const top = await topOf(o.tree_id).catch(() => null);
          return tg.call('sendMessage', message(o, top)).catch((e) => ({ ok: false, description: e.message }));
        }));
        const gone = [];
        res.forEach((x, k) => {
          const o = wave[k];
          if (x.error_code === 429) { queue.unshift(o); pauseUntil = Math.max(pauseUntil, now() + ((x.parameters && x.parameters.retry_after) || 5) * 1000 + 500); return; }
          if (x.ok) { r.sent++; stat('morning_sent'); } else { r.fail++; if (/blocked|deactivated|chat not found/i.test(x.description || '')) { gone.push(Number(o.owner_id)); } }
        });
        // the next person in line is never before one already done, even when a slow-down put some back
        const doneIds = wave.filter((o, k) => res[k].error_code !== 429).map((o) => Number(o.owner_id));
        const waiting = queue.length ? Number(queue[0].owner_id) : Infinity;
        const safe = doneIds.filter((id) => id < waiting);
        if (safe.length) { r.last = Math.max(r.last, ...safe); }
        if (gone.length) { await q('UPDATE users SET can_notify=FALSE WHERE id = ANY($1::bigint[])', [gone]).catch(() => {}); }
        await save('morning_run', r).catch(() => {});
        const wait = 1000 - (now() - t0);
        if (wait > 0) { await sleep(wait); }
      }
      if (cfg.on) {
        r.done = true; await save('morning_run', r);
        await toAdmins(`🌅 Morning message sent: ${fmt(r.sent)} of ${fmt(r.total)}${r.fail ? ` · ${fmt(r.fail)} could not be reached` : ''}.\nOpens are counted in /today.`);
      }
    } finally { running = false; }
  }

  // ── the tree recap: every tree owner, once, about their whole tree ──
  /**
   * The next trees below tree id `before`, newest first: each owner once (by their newest tree), with their language,
   * only those we may message. Newest first, so "the 200,000 most recent owners" is the first part of the run.
   */
  const TOP = 2147483647;
  async function owners(before, size) {
    const page = (await q(`SELECT t.owner_id, t.id AS tree_id, t.code FROM trees t
        WHERE t.id < $1 AND t.deleted_at IS NULL AND t.owner_id > 0
          AND NOT EXISTS (SELECT 1 FROM trees n WHERE n.owner_id = t.owner_id AND n.id > t.id AND n.deleted_at IS NULL)
        ORDER BY t.id DESC LIMIT $2`, [before, size])).rows;
    if (!page.length) { return { page, list: [] }; }
    const us = new Map((await q('SELECT id, lang FROM users WHERE id = ANY($1::bigint[]) AND can_notify', [page.map((o) => o.owner_id)])).rows.map((u) => [String(u.id), u.lang]));
    return { page, list: page.filter((o) => us.has(String(o.owner_id))).map((o) => Object.assign(o, { lang: us.get(String(o.owner_id)) })) };
  }
  /** Each tree's numbers: friends who finished, the best and the weakest, the average, and how many played since midnight. */
  async function treeStats(ids, since) {
    const rows = ids.length ? (await q(`SELECT tree_id, count(*)::int AS n, round(avg(score)::numeric, 1)::float AS avg,
        (array_agg(name ORDER BY score DESC, finished_at ASC))[1] AS top, max(score)::int AS top_sc,
        (array_agg(name ORDER BY score ASC, finished_at DESC))[1] AS low, min(score)::int AS low_sc,
        (count(*) FILTER (WHERE finished_at >= $2))::int AS night
      FROM plays WHERE tree_id = ANY($1::int[]) AND finished_at IS NOT NULL GROUP BY tree_id`, [ids, since])).rows : [];
    const nm = (x) => String(x || '').trim().slice(0, 32) || '?';
    return new Map(rows.map((r) => [Number(r.tree_id), { n: r.n, night: r.night, top: nm(r.top), topSc: r.top_sc, low: nm(r.low), lowSc: r.low_sc,
      avg: Number(r.avg) % 1 ? Number(r.avg).toFixed(1) : String(Math.round(Number(r.avg))) }]));
  }
  function recapMessage(o) {
    const lang = RECAP[o.lang] ? o.lang : 'uz', t = RECAP[lang], st = o.s;
    let text = recapText(lang, st, Number(o.owner_id) % 997);
    const rows = [[{ text: t.btn, web_app: { url: `${appUrl()}/?t=${o.code}&from=recap` } }]];
    if (st && st.n) { // the news and the game are for people whose friends play; an empty tree first needs its link sent
      const news = (cfg.news || {})[lang];
      if (news) { text += `\n\n${news}`; }
      const b = extra(lang); if (b) { rows.push([b]); }
    }
    return { chat_id: Number(o.owner_id), text, disable_web_page_preview: true, reply_markup: { inline_keyboard: rows } };
  }
  async function sendRecap(r) {
    if (recapRunning) { return; }
    recapRunning = true;
    try {
      const since = midnight(tashNow(now()).day).toISOString();
      // r.last: the run has dealt with every tree from the newest down to (not including) this id
      let cursor = r.last, queue = [], pauseUntil = 0;
      const left = () => (r.max ? r.max - r.sent - r.fail : Infinity);
      while (!r.stopped && left() > 0) {
        if (!queue.length) {
          r.last = Math.min(r.last, cursor); // everyone down to the end of the last page is done or skipped
          const { page, list } = await owners(cursor, 200);
          if (!page.length) { r.end = true; break; }
          cursor = Number(page[page.length - 1].tree_id);
          const st = await treeStats(list.map((o) => o.tree_id), since);
          // plays since midnight: "overnight" for a morning send, "today" for one later in the day
          const today = tashNow(now()).hour >= 12;
          for (const o of list) { o.s = st.get(Number(o.tree_id)) || null; if (o.s) { o.s.today = today; } }
          queue = list;
          if (!queue.length) { continue; }
        }
        if (pauseUntil > now()) { await sleep(pauseUntil - now()); }
        const wave = queue.splice(0, Math.min(rate(), left())), t0 = now();
        const res = await Promise.all(wave.map((o) => tg.call('sendMessage', recapMessage(o)).catch((e) => ({ ok: false, description: e.message }))));
        const again = [], gone = [];
        res.forEach((x, k) => {
          const o = wave[k];
          if (x.error_code === 429) { again.push(o); pauseUntil = Math.max(pauseUntil, now() + ((x.parameters && x.parameters.retry_after) || 5) * 1000 + 500); return; }
          if (x.ok) { r.sent++; stat('recap_sent'); } else { r.fail++; if (/blocked|deactivated|chat not found/i.test(x.description || '')) { gone.push(Number(o.owner_id)); } }
        });
        queue.unshift(...again);
        const pending = queue.length ? Number(queue[0].tree_id) : cursor - 1;
        const safe = wave.filter((o) => !again.includes(o)).map((o) => Number(o.tree_id)).filter((id) => id > pending);
        if (safe.length) { r.last = Math.min(r.last, ...safe); }
        if (gone.length) { await q('UPDATE users SET can_notify=FALSE WHERE id = ANY($1::bigint[])', [gone]).catch(() => {}); }
        await save('recap_run', r).catch(() => {});
        const wait = 1000 - (now() - t0);
        if (wait > 0) { await sleep(wait); }
      }
      if (!r.stopped) {
        r.done = true; await save('recap_run', r);
        await toAdmins(`🎄 Tree recap sent: ${fmt(r.sent)} owners${r.fail ? ` · ${fmt(r.fail)} could not be reached` : ''}${r.end ? ', that is everyone' : ', the newest ones'}.\n`
          + (r.end ? '' : 'To send to the next ones: /recap next 08:00 (or /recap next now), with a number to stop at, like /recap next now 300000.\n') + 'Opens are counted in /today.');
      }
    } finally { recapRunning = false; }
  }

  /** Called every half minute: the nightly report, the morning message, and picking up a morning run after a restart. */
  async function tick() {
    const at = now(), t = tashNow(at);
    if (t.hour === 23 && t.min >= 58 && reportDay !== t.day && admins.size) {
      reportDay = t.day; await save('report_day', t.day);
      await toAdmins(await report());
    }
    if (recap && !recap.done && !recap.stopped && at >= Date.parse(recap.at) && !recapRunning && ready()) {
      sendRecap(recap).catch((e) => console.warn('[recap]', e.message)); // also picks a recap up again after a restart
    }
    // on the recap's day it is the morning message: nobody gets two
    if (recap && !recap.stopped && tashNow(Date.parse(recap.at)).day === t.day) { return; }
    if (!cfg.on || running || !ready()) { return; }
    const hm = String(t.hour).padStart(2, '0') + ':' + String(t.min).padStart(2, '0');
    if (run && run.day === t.day) {
      if (!run.done) { send(run).catch((e) => console.warn('[morning]', e.message)); } // a restart in the middle: carry on
      return;
    }
    if (hm < cfg.at || t.hour >= 12) { return; } // a morning message after noon is not a morning message
    run = { day: t.day, from: midnight(t.day).toISOString(), cut: new Date(at).toISOString(), last: 0, sent: 0, fail: 0, total: 0, done: false };
    await save('morning_run', run);
    send(run).catch((e) => console.warn('[morning]', e.message));
  }

  /** /recap: the one-off tree recap to every owner. */
  async function recapCommand(msg, arg) {
    const chat = msg.chat.id, say = (text) => tg.call('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true });
    const low = arg.toLowerCase();
    if (low === 'test') {
      const own = (await q('SELECT t.id AS tree_id, t.code, u.lang FROM trees t JOIN users u ON u.id = t.owner_id WHERE t.owner_id=$1 AND t.deleted_at IS NULL ORDER BY t.id DESC LIMIT 1', [msg.from.id])).rows[0];
      const base = { owner_id: msg.from.id, code: own ? own.code : 'demo' };
      const mine = own ? (await treeStats([own.tree_id], midnight(tashNow(now()).day).toISOString())).get(Number(own.tree_id)) || null : null;
      const samples = [
        ['your own tree', mine],
        ['many friends, one weak', { n: 18, night: 5, top: 'Aziz', topSc: 10, low: 'Jasur', lowSc: 3, avg: '7.2' }],
        ['low average', { n: 6, night: 0, top: 'Madina', topSc: 6, low: 'Sardor', lowSc: 2, avg: '3.8' }],
        ['one friend', { n: 1, night: 1, top: 'Dilnoza', topSc: 9, low: 'Dilnoza', lowSc: 9, avg: '9' }],
        ['empty tree', null]];
      for (const lang of ['uz', 'ru', 'en']) {
        for (const [label, st] of samples) {
          if (lang !== 'uz' && label !== 'your own tree' && label !== 'many friends, one weak') { continue; }
          const m = recapMessage(Object.assign({}, base, { lang, s: st }));
          m.text = `[test · ${lang} · ${label}]\n\n` + m.text; m.chat_id = chat;
          await tg.call('sendMessage', m);
        }
      }
      return true;
    }
    if (low === 'stop') {
      if (!recap || recap.done) { await say('No recap is sending.'); return true; }
      recap.stopped = true; await save('recap_run', recap);
      await say(`Stopped. ${fmt(recap.sent)} sent so far. /recap now starts again from where it stopped.`); return true;
    }
    // "/recap 08:00 200000": newest owners first, stop after that many; "/recap next ...": the ones after the last run
    const m = /^(next\s+)?(now|\d{1,2}:\d{2})?(?:\s+(\d[\d\s,]*))?$/i.exec(arg);
    if (arg && (!m || !m[2])) { await say('I did not get that. Send /recap to see what it does.'); return true; }
    let at = null;
    if (m && m[2]) {
      if (/now/i.test(m[2])) { at = now(); }
      else {
        const [h, mi] = m[2].split(':').map(Number);
        if (h > 23 || mi > 59) { await say('Write the time like /recap 08:00'); return true; }
        const t = tashNow(now()); at = midnight(t.day).getTime() + (h * 60 + mi) * 60000;
        if (at <= now()) { at += 86400000; } // already past today: tomorrow
      }
    }
    if (at !== null) {
      if (recapRunning) { await say('A recap is sending right now. /recap stop first.'); return true; }
      const max = m[3] ? Number(m[3].replace(/[\s,]/g, '')) : 0;
      const next = !!m[1];
      if (next && !(recap && (recap.done || recap.stopped))) { await say('There is no finished or stopped recap to carry on from. /recap 08:00 200000 starts with the newest owners.'); return true; }
      if (next && recap.end) { await say('The last recap already reached everyone.'); return true; }
      // /recap now after a stop carries on from where it stopped; "next" carries on after the last run; anything else starts over
      const resume = !next && /now/i.test(m[2]) && !max && recap && recap.stopped && !recap.done;
      recap = resume ? Object.assign(recap, { at: new Date(at).toISOString(), stopped: false })
        : { at: new Date(at).toISOString(), last: next ? recap.last : TOP, sent: 0, fail: 0, max, done: false, stopped: false, end: false };
      await save('recap_run', recap);
    }
    const when = recap ? (() => { const t = tashNow(Date.parse(recap.at)); return `${t.day} ${String(t.hour).padStart(2, '0')}:${String(t.min).padStart(2, '0')}`; })() : '';
    await say([
      '🎄 <b>Tree recap</b> · one message to every tree owner, once: how many friends played, who knows them best and least, the average, a cheeky verdict and a tip. Owners of an empty tree get a push to send their link.',
      '',
      !recap ? 'Not planned yet.'
        : recap.done ? `Done (${when}): ${fmt(recap.sent)} sent${recap.fail ? `, ${fmt(recap.fail)} not reached` : ''}${recap.end ? ', everyone reached' : '. /recap next 08:00 sends to the next ones'}.`
          : recap.stopped ? `Stopped: ${fmt(recap.sent)} sent so far.`
            : at !== null || Date.parse(recap.at) > now() ? `Planned for ${when} Tashkent time${recap.max ? `, to the ${fmt(recap.max)} newest owners${recap.last < TOP ? ' after the last run' : ''}` : recap.last < TOP ? ', to everyone after the last run' : ', to every owner'}. That day the morning message is skipped, so nobody gets two.`
              : `Sending: ${fmt(recap.sent)} so far${recap.max ? ` of ${fmt(recap.max)}` : ''}${recap.fail ? `, ${fmt(recap.fail)} not reached` : ''}.`,
      '',
      '/recap test · see it yourself (your own tree and examples)',
      '/recap 08:00 200000 · plan it for the 200,000 newest owners (today, or tomorrow if that time has passed; no number: everyone)',
      '/recap now 200000 · start now',
      '/recap next 08:00 · the owners after the last run (also with a number)',
      '/recap stop'
    ].join('\n'));
    return true;
  }

  /** Admin commands in the private chat. Returns true when the message was one of them. */
  async function command(msg) {
    const chat = msg.chat.id, say = (text) => tg.call('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true });
    if (/^\/today(@\w+)?$/.test(msg.text)) { await say(await report().catch((e) => 'Could not count right now: ' + e.message)); return true; }
    if (/^\/funcs(@\w+)?$/.test(msg.text)) { await say(await funcs().catch((e) => 'Could not count right now: ' + e.message)); return true; }
    const rc = /^\/recap(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(msg.text);
    if (rc) { return recapCommand(msg, (rc[1] || '').trim()); }
    const m = /^\/morning(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(msg.text);
    if (!m) { return false; }
    const arg = (m[1] || '').trim(), low = arg.toLowerCase();
    if (low === 'on' || low === 'off') { cfg.on = low === 'on'; await save('morning', cfg); }
    else if (/^\d{1,2}:\d{2}$/.test(arg)) {
      const [h, mi] = arg.split(':').map(Number);
      if (h > 11 || mi > 59) { await say('Pick a time before noon, like /morning 08:00'); return true; }
      cfg.at = String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0'); await save('morning', cfg);
    } else if (/^news\b/i.test(arg)) {
      const n = /^news\s+(uz|ru|en)\s+([\s\S]+)$/i.exec(arg);
      if (/^news\s+off$/i.test(arg)) { cfg.news = {}; await save('morning', cfg); }
      else if (n) { cfg.news = Object.assign({}, cfg.news, { [n[1].toLowerCase()]: n[2].trim().slice(0, 300) }); await save('morning', cfg); }
      else { await say('Write it like this:\n/morning news uz Bugun yangi: ...\n/morning news ru Сегодня новое: ...\n/morning news en New today: ...\n/morning news off'); return true; }
    } else if (low === 'test') {
      const own = (await q('SELECT t.id AS tree_id, t.code, u.lang FROM trees t JOIN users u ON u.id = t.owner_id WHERE t.owner_id=$1 AND t.deleted_at IS NULL LIMIT 1', [msg.from.id])).rows[0];
      const o = { owner_id: msg.from.id, code: own ? own.code : 'demo', lang: own ? own.lang : 'uz', n: 7, tree_id: own ? own.tree_id : 0 };
      const top = own ? await topOf(own.tree_id) : { name: 'Aziz', score: 9 };
      for (const lang of ['uz', 'ru', 'en']) { await tg.call('sendMessage', message(Object.assign({}, o, { lang }), top)); }
      return true;
    } else if (arg) { await say('I did not get that. Send /morning to see what it does.'); return true; }
    const r = run && run.day === tashNow(now()).day ? run : null;
    await say([
      `🌅 <b>Morning message: ${cfg.on ? 'ON' : 'OFF'}</b> · every day at ${cfg.at} Tashkent time`,
      'Tree owners whose tree was played overnight get one message: how many friends played, who is on top, a button back to their tree.',
      '',
      `News line: ${['uz', 'ru', 'en'].map((l) => cfg.news && cfg.news[l] ? `${l}: ${cfg.news[l]}` : `${l}: none`).join(' · ')}`,
      r ? `Today: ${r.done ? 'sent' : 'sending'} ${fmt(r.sent)} of ${fmt(r.total)}${r.fail ? `, ${fmt(r.fail)} not reached` : ''}` : 'Today: not sent yet',
      '',
      '/morning on · /morning off',
      '/morning 08:00 · the time',
      '/morning news uz Bugun yangi: ... · one line about what you shipped (also ru, en; /morning news off)',
      '/morning test · see it yourself, in three languages',
      '/today · the day in numbers',
      '/funcs · Trees and Letters, Telegram vs Instagram, all-time'
    ].join('\n'));
    return true;
  }

  return { load, tick, report, funcs, command, _overnight: overnight, _state: () => ({ cfg, run, reportDay, running, recap, recapRunning }) };
}

module.exports = { create, TEXT, RECAP, recapText };
