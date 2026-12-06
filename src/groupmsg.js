// One message from Archa to every group the bot plays Qorbobo in, and to every channel with a tree posted.
//
// Groups get a button that starts a Qorbobo game right there (the game's own "again" button, so nothing new on the
// game side) and one that opens the app. Channels get the owner's own tree: "how well do you know <owner>?" with the
// play button counted for that channel, so the message works for the channel owner too.
//
// Groups that use the bot most go first (daily question on, then the most recently active). A group that removed the
// bot, or no longer lets it write, is marked and never messaged again. Each chat gets a run's message once, even
// across restarts and stops (gmsg_sends). Speed: 12 a second, 6 while many games are live, and Telegram's own
// "slow down" is obeyed.
//
// Admin, in the private chat: /groupmsg (status) · /groupmsg test · /groupmsg go [groups|channels] · /groupmsg stop
// · /groupmsg text <your own words> (instead of the built-in text; /groupmsg text off)
'use strict';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const short = (s, n) => { const a = [...String(s || '').replace(/[\u0000-\u001f]/g, '').trim()]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };

const TEXT = {
  uz: {
    gYes: "🎉 <b>archa 3 000 000 kishiga yetdi!</b>\n\nrahmat hammaga ;) shu sharafiga bitta qorbobo o'yini? kim kimni yaxshiroq bilarkan, ko'ramiz 🎅\n\npastdagi tugmani bosing, o'yin shu yerda boshlanadi",
    gNo: "🎄 <b>archa 3 000 000 kishiga yetay deb qoldi!</b>\n\nshu sharafiga bitta qorbobo o'yini? kim kimni yaxshiroq bilarkan, ko'ramiz 🎅\n\npastdagi tugmani bosing, o'yin shu yerda boshlanadi",
    cYes: (n) => `🎉 <b>archa 3 000 000 kishiga yetdi!</b>\n\nbu kanalda ham archa bor 🎄 ${n ? `<b>${n}</b>ni qanchalik yaxshi bilasiz? 10 ta savol, 1 daqiqa ;)` : "o'z archangizni yasang, do'stlaringiz o'ynasin ;)"}`,
    cNo: (n) => `🎄 <b>archa 3 000 000 kishiga yetay deb qoldi!</b>\n\nbu kanalda ham archa bor 🎄 ${n ? `<b>${n}</b>ni qanchalik yaxshi bilasiz? 10 ta savol, 1 daqiqa ;)` : "o'z archangizni yasang, do'stlaringiz o'ynasin ;)"}`,
    bGame: "🎅 o'yinni boshlash", bMake: '🎄 archa yasash', bPlay: "🎄 o'ynash", bOwn: "✨ o'z archamni yasash"
  },
  ru: {
    gYes: '🎉 <b>в archa уже 3 000 000 игроков!</b>\n\nспасибо всем ;) по такому поводу одна игра в qorbobo? посмотрим, кто кого знает лучше 🎅\n\nжмите кнопку ниже, игра начнётся прямо здесь',
    gNo: '🎄 <b>в archa почти 3 000 000 игроков!</b>\n\nпо такому поводу одна игра в qorbobo? посмотрим, кто кого знает лучше 🎅\n\nжмите кнопку ниже, игра начнётся прямо здесь',
    cYes: (n) => `🎉 <b>в archa уже 3 000 000 игроков!</b>\n\nв этом канале тоже есть ёлка 🎄 ${n ? `насколько хорошо вы знаете <b>${n}</b>? 10 вопросов, 1 минута ;)` : 'сделайте свою, пусть друзья сыграют ;)'}`,
    cNo: (n) => `🎄 <b>в archa почти 3 000 000 игроков!</b>\n\nв этом канале тоже есть ёлка 🎄 ${n ? `насколько хорошо вы знаете <b>${n}</b>? 10 вопросов, 1 минута ;)` : 'сделайте свою, пусть друзья сыграют ;)'}`,
    bGame: '🎅 начать игру', bMake: '🎄 сделать ёлку', bPlay: '🎄 играть', bOwn: '✨ сделать свою ёлку'
  },
  en: {
    gYes: "🎉 <b>archa just hit 3,000,000 players!</b>\n\nthank you all ;) one qorbobo game to celebrate? let's see who knows who best 🎅\n\ntap the button below, the game starts right here",
    gNo: "🎄 <b>archa is almost at 3,000,000 players!</b>\n\none qorbobo game to celebrate? let's see who knows who best 🎅\n\ntap the button below, the game starts right here",
    cYes: (n) => `🎉 <b>archa just hit 3,000,000 players!</b>\n\nthis channel has a tree too 🎄 ${n ? `how well do you know <b>${n}</b>? 10 questions, 1 minute ;)` : 'make your own and let your friends play ;)'}`,
    cNo: (n) => `🎄 <b>archa is almost at 3,000,000 players!</b>\n\nthis channel has a tree too 🎄 ${n ? `how well do you know <b>${n}</b>? 10 questions, 1 minute ;)` : 'make your own and let your friends play ;)'}`,
    bGame: '🎅 start the game', bMake: '🎄 make a tree', bPlay: '🎄 play', bOwn: '✨ make my own tree'
  }
};
// the chat is gone for good: never message it again
const GONE = /kicked|not a member|bot was blocked|chat not found|CHAT_WRITE_FORBIDDEN|not enough rights|have no rights|CHANNEL_PRIVATE|group chat was deactivated|USER_BANNED_IN_CHANNEL|need administrator rights|CHAT_RESTRICTED|TOPIC_CLOSED/i;

function create(opts) {
  const q = opts.q, tg = opts.tg, stat = opts.stat || (() => {});
  const now = opts.now || (() => Date.now());
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const deepLink = opts.deepLink, reached = opts.reached || (() => false), busy = opts.busy || (() => false);
  const RATE = opts.rate || 12;

  let run = null;      // { id, at, what, sent, fail, gone, done, stopped, phase }
  let custom = null;   // the admin's own words instead of the built-in text
  let running = false;

  const save = (k, v) => q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [k, JSON.stringify(v)]);
  async function load() {
    for (const r of (await q("SELECT key, value FROM settings WHERE key IN ('gmsg_run', 'gmsg_text')")).rows) {
      try { if (r.key === 'gmsg_run') { run = JSON.parse(r.value); } else { custom = JSON.parse(r.value); } } catch (e) {}
    }
    // carry on after a restart, once the old server is surely gone: a deploy runs both side by side for a few seconds,
    // and both carrying on would send the same chats twice
    if (run && !run.done && !run.stopped) { setTimeout(() => { if (!running && run && !run.done && !run.stopped) { go().catch((e) => console.warn('[groupmsg]', e.message)); } }, opts.resumeMs == null ? 45000 : opts.resumeMs).unref?.(); }
    // and a run that is meant to be sending but isn't (it fell over for any reason) picks itself up within a minute
    if (opts.watch !== false) { setInterval(() => { if (run && !run.done && !run.stopped && !running) { console.warn('[groupmsg] carrying on a run that had stopped by itself'); go().catch((e) => console.warn('[groupmsg]', e.message)); } }, 60000).unref?.(); }
  }

  const L = (lang) => (TEXT[lang] ? lang : 'uz');
  function groupMessage(lang, test) {
    const t = TEXT[L(lang)];
    const text = custom ? esc(custom) : reached() ? t.gYes : t.gNo;
    // the game's own "again" button: a lobby opens in that group for whoever taps it (src/qorbobo.js, onTap 'E').
    // In the admin's preview it is the "play in a group" button instead, which explains how
    return { text, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: t.bGame, callback_data: test ? 'qb|gm|P|x' : `qb|gm_${L(lang)}|E|go` }], [{ text: t.bMake, url: deepLink('g_m') }]] } };
  }
  function channelMessage(c) {
    const t = TEXT[L(c.lang)], name = c.code ? esc(short(c.owner_name, 40)) : '';
    const text = custom ? esc(custom) : reached() ? t.cYes(name) : t.cNo(name);
    const rows = [];
    if (c.code) { rows.push([{ text: t.bPlay, url: deepLink(`${c.code}_k${c.id}`) }]); }
    rows.push([{ text: t.bOwn, url: deepLink(`ch_${c.id}`) }]);
    return { text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: rows } };
  }

  // the next chats of this run that haven't had its message yet, best first
  async function nextGroups(n) {
    return (await q(`SELECT g.chat_id, g.lang FROM qb_groups g
        WHERE g.gone_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM gmsg_sends s WHERE s.run = $1 AND s.chat_id = g.chat_id)
          AND NOT EXISTS (SELECT 1 FROM channels c WHERE c.chat_id = g.chat_id)
          AND NOT EXISTS (SELECT 1 FROM qb_games x WHERE x.chat_id = g.chat_id AND x.state->>'ch' = 'true')
        ORDER BY g.daily DESC, g.updated_at DESC LIMIT $2`, [run.id, n])).rows.map((r) => ({ kind: 'g', chat: Number(r.chat_id), lang: r.lang }));
  }
  async function nextChannels(n) {
    return (await q(`SELECT c.id, c.chat_id, p.lang, t.code, t.owner_name FROM channels c
        LEFT JOIN LATERAL (SELECT p.lang, p.tree_id FROM channel_posts p WHERE p.channel_id = c.id ORDER BY p.id DESC LIMIT 1) p ON TRUE
        LEFT JOIN trees t ON t.id = p.tree_id AND t.deleted_at IS NULL
        WHERE c.gone_at IS NULL AND c.can_post
          AND NOT EXISTS (SELECT 1 FROM gmsg_sends s WHERE s.run = $1 AND s.chat_id = c.chat_id)
        ORDER BY c.members DESC NULLS LAST LIMIT $2`, [run.id, n])).rows.map((r) => ({ kind: 'c', chat: Number(r.chat_id), id: Number(r.id), lang: r.lang, code: r.code, owner_name: r.owner_name }));
  }

  async function sendOne(x) {
    const body = x.kind === 'g' ? groupMessage(x.lang) : channelMessage(x);
    let r = await tg.call('sendMessage', Object.assign({ chat_id: x.chat }, body));
    // a group that became a supergroup: Telegram says where it went
    if (!r.ok && r.parameters && r.parameters.migrate_to_chat_id) {
      const to = Number(r.parameters.migrate_to_chat_id);
      await q('UPDATE qb_groups SET gone_at=now() WHERE chat_id=$1', [x.chat]).catch(() => {});
      r = await tg.call('sendMessage', Object.assign({ chat_id: to }, body));
      x.chat2 = to;
    }
    return r;
  }

  async function go() {
    if (running) { return; }
    running = true;
    const r = run;
    let errors = 0;
    try {
      while (!r.stopped) {
        // one slow moment in the database (a 15 s timeout) used to end the whole run quietly at 10:23 on 4 December:
        // now it waits a little and tries again, and only gives up (and says so) after several failures in a row
        let list;
        try {
          const left = r.what === 'channels' ? [] : await nextGroups(200);
          list = left.length ? left : r.what === 'groups' ? [] : await nextChannels(200);
          errors = 0;
        } catch (e) {
          console.warn('[groupmsg] next', e.message);
          if (++errors >= 8) {
            r.stopped = true; await save('gmsg_run', r).catch(() => {});
            if (opts.tell) { await opts.tell(`📣 Group message paused after ${fmt(r.sent)}: the database kept failing (${e.message}). /groupmsg go carries on.`); }
            break;
          }
          await sleep(15000 * errors); continue;
        }
        if (!list.length) { break; }
        r.phase = list[0].kind === 'g' ? 'groups' : 'channels';
        while (list.length && !r.stopped) {
          const rate = busy() ? Math.ceil(RATE / 2) : RATE, wave = list.splice(0, rate), t0 = now();
          const res = await Promise.all(wave.map((x) => sendOne(x).catch((e) => ({ ok: false, description: e.message }))));
          let wait = 0;
          const rows = [];
          res.forEach((x, i) => {
            const c = wave[i];
            const ra = !x.ok && x.parameters && x.parameters.retry_after;
            // a short wait is Telegram slowing the bot down: pause, then try the same chat again. A long one (on 4
            // December one group answered "retry after 2892", 48 minutes) is that one chat being limited: skip it,
            // never hold everyone else for it
            if (ra && ra <= 60) { wait = Math.max(wait, ra * 1000); list.push(c); return; }
            if (x.ok) { r.sent++; stat(c.kind === 'g' ? 'gmsg_group' : 'gmsg_channel'); }
            else { r.fail++; if (ra) { r.limited = (r.limited || 0) + 1; } else if (GONE.test(x.description || '')) { r.gone++; c.gone = true; } }
            rows.push([c.chat, !!x.ok, x.ok ? null : String(x.description || '').slice(0, 200)]);
            if (c.chat2) { rows.push([c.chat2, !!x.ok, null]); }
          });
          if (rows.length) {
            const vals = rows.map((_, i) => `($1, $${i * 3 + 2}, $${i * 3 + 3}, $${i * 3 + 4})`).join(',');
            await q(`INSERT INTO gmsg_sends (run, chat_id, ok, error) VALUES ${vals} ON CONFLICT DO NOTHING`, [r.id, ...rows.flat()]).catch((e) => console.warn('[groupmsg] save', e.message));
            const gone = wave.filter((c) => c.gone && c.kind === 'g').map((c) => c.chat);
            if (gone.length) { await q('UPDATE qb_groups SET gone_at=now() WHERE chat_id = ANY($1::bigint[])', [gone]).catch(() => {}); }
            await save('gmsg_run', r).catch(() => {});
          }
          await sleep(Math.max(wait, 1000 - (now() - t0)));
        }
      }
      if (!r.stopped) {
        r.done = true; r.end = now(); await save('gmsg_run', r);
        if (opts.tell) { await opts.tell(`📣 Group message done: ${fmt(r.sent)} chats got it${r.fail ? ` · ${fmt(r.fail)} could not (${fmt(r.gone)} removed the bot or don't let it write, skipped from now on${r.limited ? `; ${fmt(r.limited)} were limited by Telegram for a while` : ''})` : ''}.`); }
      }
    } finally { running = false; }
  }

  async function counts() {
    const g = (await q(`SELECT count(*) FILTER (WHERE gone_at IS NULL)::int AS live, count(*) FILTER (WHERE gone_at IS NULL AND daily)::int AS daily,
        count(*) FILTER (WHERE gone_at IS NOT NULL)::int AS gone FROM qb_groups g
        WHERE NOT EXISTS (SELECT 1 FROM channels c WHERE c.chat_id = g.chat_id)
          AND NOT EXISTS (SELECT 1 FROM qb_games x WHERE x.chat_id = g.chat_id AND x.state->>'ch' = 'true')`)).rows[0];
    const c = (await q('SELECT count(*) FILTER (WHERE gone_at IS NULL AND can_post)::int AS live FROM channels')).rows[0];
    return { groups: g.live, daily: g.daily, gone: g.gone, channels: c.live };
  }

  /** /groupmsg … in the admin's private chat. */
  async function command(msg, arg) {
    const say = (text, extra) => tg.call('sendMessage', Object.assign({ chat_id: msg.chat.id, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
    const a = String(arg || '').trim(), word = a.split(/\s+/)[0].toLowerCase();
    if (word === 'test') {
      const lang = 'uz';
      await say('Groups get this (the 🎅 button starts a Qorbobo game in that group):');
      await tg.call('sendMessage', Object.assign({ chat_id: msg.chat.id }, groupMessage(lang, true)));
      const c = (await q(`SELECT c.id, c.chat_id, p.lang, t.code, t.owner_name FROM channels c
          JOIN LATERAL (SELECT p.lang, p.tree_id FROM channel_posts p WHERE p.channel_id = c.id ORDER BY p.id DESC LIMIT 1) p ON TRUE
          JOIN trees t ON t.id = p.tree_id WHERE c.gone_at IS NULL ORDER BY c.members DESC NULLS LAST LIMIT 1`).catch(() => ({ rows: [] }))).rows[0];
      await say('Channels get this, with the channel owner\'s own tree:');
      await tg.call('sendMessage', Object.assign({ chat_id: msg.chat.id }, channelMessage(c ? { id: Number(c.id), lang: c.lang, code: c.code, owner_name: c.owner_name } : { id: 0, lang, code: 'Example1', owner_name: 'Nurbek' })));
      return true;
    }
    if (word === 'text') {
      const rest = a.slice(4).trim();
      if (!rest) { await say(custom ? `Own text now:\n\n${esc(custom)}\n\n/groupmsg text off goes back to the built-in one.` : 'Built-in text now (it says 2 million, in each group\'s language). Send /groupmsg text and your words to use your own.'); return true; }
      if (rest.toLowerCase() === 'off') { custom = null; await q("DELETE FROM settings WHERE key='gmsg_text'"); await say('Back to the built-in text ✅ /groupmsg test to see it.'); return true; }
      custom = rest.slice(0, 1500); await save('gmsg_text', custom);
      await say('Saved ✅ Every group and channel gets your words (same buttons). /groupmsg test to see it.'); return true;
    }
    if (word === 'stop') {
      if (!run || run.done || run.stopped) { await say('Nothing is sending.'); return true; }
      run.stopped = true; await save('gmsg_run', run);
      await say(`Stopped. ${fmt(run.sent)} sent so far. /groupmsg go carries on with the rest (nobody gets it twice).`); return true;
    }
    if (word === 'go') {
      if (running) { await say('Already sending. /groupmsg to see how far, /groupmsg stop to stop.'); return true; }
      const what = /channels/i.test(a) ? 'channels' : /groups/i.test(a) ? 'groups' : 'all';
      if (run && !run.done && !/again/i.test(a)) { // stopped, or fell over: carry on, nobody twice
        run.stopped = false; await save('gmsg_run', run);
        await say(`Carrying on: ${fmt(run.sent)} sent before the stop.`);
      } else {
        if (run && run.done && now() - (run.end || 0) < 6 * 3600000 && !/again/i.test(a)) {
          await say('The last one finished less than 6 hours ago. To message everyone again anyway: /groupmsg go again'); return true;
        }
        const id = (run ? Number(run.id) || 0 : 0) + 1;
        run = { id, at: now(), what, sent: 0, fail: 0, gone: 0, done: false, stopped: false, phase: what === 'channels' ? 'channels' : 'groups' };
        await save('gmsg_run', run);
        const n = await counts();
        await say(`📣 Sending to ${what === 'channels' ? '' : fmt(n.groups) + ' groups (the ' + fmt(n.daily) + ' with the daily question first)'}${what === 'all' ? ' and ' : ''}${what === 'groups' ? '' : fmt(n.channels) + ' channels'}. About ${Math.ceil(((what === 'channels' ? 0 : n.groups) + (what === 'groups' ? 0 : n.channels)) / RATE / 60)} min. /groupmsg stop stops it.`);
      }
      go().catch((e) => console.warn('[groupmsg]', e.message));
      return true;
    }
    const n = await counts();
    const state = !run ? 'Never sent.'
      : run.done ? `Last one: done, ${fmt(run.sent)} chats got it${run.fail ? `, ${fmt(run.fail)} could not` : ''}.`
        : run.stopped ? `Stopped: ${fmt(run.sent)} sent so far.`
          : `Sending (${run.phase}): ${fmt(run.sent)} sent${run.fail ? `, ${fmt(run.fail)} could not (${fmt(run.gone)} removed the bot)` : ''}.`;
    await say([
      '📣 <b>Message to groups and channels</b>',
      `The bot can write to ${fmt(n.groups)} groups (${fmt(n.daily)} with the daily question) and ${fmt(n.channels)} channels. ${fmt(n.gone)} groups removed it and are skipped.`,
      state, custom ? 'Text: your own (/groupmsg text to see it).' : 'Text: built-in, says 2 million, in each chat\'s language.', '',
      '/groupmsg test · see it yourself first',
      '/groupmsg go · send to all (groups, then channels)',
      '/groupmsg go groups · or go channels · only those',
      '/groupmsg text your words · your own text instead (off: back to built-in)',
      '/groupmsg stop'
    ].join('\n'));
    return true;
  }

  return { load, command, groupMessage, channelMessage, _state: () => ({ run, custom, running }), _go: go };
}

module.exports = { create, TEXT };
