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
  const rate = () => (opts.busy && opts.busy() ? 10 : (opts.rate || 20)); // messages a second; half while group games are live
  const extra = opts.extraButton || (() => null); // a second button under the tree one (the Qorbobo game, while it is on)
  const ready = opts.ready || (() => true); // the plays_finished index, without which the overnight list reads the whole table

  let cfg = { on: false, at: '08:00', news: {} };
  let run = null; // { day, from, cut, last, sent, fail, total, done }
  let reportDay = '';
  let running = false;

  const save = (key, v) => q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [key, JSON.stringify(v)]);
  async function load() {
    for (const r of (await q("SELECT key, value FROM settings WHERE key IN ('morning', 'morning_run', 'report_day')")).rows) {
      try {
        if (r.key === 'morning') { cfg = Object.assign(cfg, JSON.parse(r.value)); }
        if (r.key === 'morning_run') { run = JSON.parse(r.value); }
        if (r.key === 'report_day') { reportDay = JSON.parse(r.value); }
      } catch (e) { /* a broken setting is ignored */ }
    }
  }

  // ── the day in numbers ──
  const TYPES = ['new_user', 'tree_create', 'play_start', 'play_finish', 'share', 'copy_link', 'story', 'insta', 'bot_start', 'web_to_tg',
    'join_gate', 'join_ok', 'igf_tap', 'igf_done', 'qb_start', 'qb_finish', 'morning_sent', 'morning_open'];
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

    const ms = D(t.day, 'morning_sent'), mo = D(t.day, 'morning_open');
    if (ms) { lines.push('', `🌅 Morning message: sent ${fmt(ms)}, opened ${fmt(mo)} (${share(mo, ms)})`); }
    const qs = D(t.day, 'qb_start'), qf = D(t.day, 'qb_finish');
    if (qs) { lines.push(`🎅 Group games: started ${fmt(qs)}, finished ${fmt(qf)}`); }

    // the best hour today
    const todayNew = hours.filter((r) => r.day === t.day && r.type === 'new_user').sort((p, r) => Number(r.n) - Number(p.n))[0];
    if (todayNew) { lines.push('', `⏰ Busiest hour today: ${String(todayNew.hour).padStart(2, '0')}:00 (${fmt(todayNew.n)} new accounts)`); }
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

  /** Called every half minute: the nightly report, the morning message, and picking up a morning run after a restart. */
  async function tick() {
    const at = now(), t = tashNow(at);
    if (t.hour === 23 && t.min >= 58 && reportDay !== t.day && admins.size) {
      reportDay = t.day; await save('report_day', t.day);
      await toAdmins(await report());
    }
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

  /** Admin commands in the private chat. Returns true when the message was one of them. */
  async function command(msg) {
    const chat = msg.chat.id, say = (text) => tg.call('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true });
    if (/^\/today(@\w+)?$/.test(msg.text)) { await say(await report().catch((e) => 'Could not count right now: ' + e.message)); return true; }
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
      '/today · the day in numbers'
    ].join('\n'));
    return true;
  }

  return { load, tick, report, command, _overnight: overnight, _state: () => ({ cfg, run, reportDay, running }) };
}

module.exports = { create, TEXT };
