// Trees in channels. Anyone who makes the bot an admin of their channel can post their tree there in one tap:
// a big picture, "how well do you know me?", and two buttons (play, make your own). The post keeps itself up to date:
// whoever plays from it climbs the top 10 under the picture, so the channel watches its own leaderboard grow.
//
// The whole way in from the app: "📢 post to my channel" → Telegram's own channel picker (a startchannel link that asks
// only for posting, editing and deleting) → the bot is added → the tree is posted at once → the bot says "done".
// Added some other way (by hand, for the Qorbobo game): the bot asks the person in its chat, with a "post" button.
//
// Every player who comes in through a post is counted for that channel (opens, new players, games, new trees). The top
// under the post is the tree's own top, the same one anyone who taps "play" sees (5 Dec: showing only the players who came
// through the post left a 5/10 friend off it and the owner took it for a bug). A second try shows with 🔁.
//
// Admin: /channels lists them, biggest and best first. Admins are only pinged for big channels (partner material).
'use strict';

const BIG = 3000; // subscribers: a channel this big adding the bot is worth an admin's look (a paid partner, maybe)

const DM = {
  uz: {
    ask: (ch) => `«${ch}» kanalingga archangni joylaymi? 🎄\n\nobunachilaring o'ynaydi, kim seni yaxshiroq bilsa, tepaga chiqadi. post o'zi yangilanib turadi ;)`,
    noTree: (ch) => `«${ch}» kanalingga archangni joylab beraman 🎄\n\nfaqat avval archang bo'lishi kerak: 1 daqiqada yasaysan, keyin shu yerda «joylash»ni bos ;)`,
    noRight: (ch) => `«${ch}» kanalingga archangni joylashim uchun menga «xabar yuborish» huquqini ber 🙏\n\nkanal → adminlar → Archa → «xabar yuborish». yoqishing bilan o'zim yozaman ;)`,
    posted: (ch) => `joyladim ✅ «${ch}»\n\nkim o'ynasa, post o'zi yangilanadi, kim tepada hammaga ko'rinib turadi ;)`,
    qb: (cmd) => `\n\njonli o'yin ham bor: kanalga <code>${cmd}</code> deb yoz 🎅`,
    bPost: '🎄 joylash', bMake: '🎄 archa yasash', bSee: "👀 ko'rish", bDel: "🗑 o'chirish",
    deleted: "o'chirdim ✅", delFail: "o'chira olmadim, postni o'zing o'chirib qo'y 🙏",
    notAdmin: 'bu kanalda admin emassan', soon: 'hozirgina joyladim, biroz kut ;)', gone: "bot endi bu kanalda admin emas",
    fail: "joylay olmadim 😕 botda «xabar yuborish» huquqi borligini tekshir", makeFirst: 'avval archangni yasa 🎄'
  },
  ru: {
    ask: (ch) => `разместить твою ёлку в канале «${ch}»? 🎄\n\nподписчики играют, кто знает тебя лучше, тот поднимается наверх. пост обновляется сам ;)`,
    noTree: (ch) => `размещу твою ёлку в «${ch}» 🎄\n\nтолько сначала нужна сама ёлка: делается за минуту, потом нажми здесь «разместить» ;)`,
    noRight: (ch) => `чтобы разместить ёлку в «${ch}», дай мне право «публикация сообщений» 🙏\n\nканал → администраторы → Archa → «публикация сообщений». как включишь, сам напишу ;)`,
    posted: (ch) => `разместил ✅ «${ch}»\n\nкто играет, пост обновляется сам, кто на верхушке видно всем ;)`,
    qb: (cmd) => `\n\nесть и живая игра: напиши в канале <code>${cmd}</code> 🎅`,
    bPost: '🎄 разместить', bMake: '🎄 сделать ёлку', bSee: '👀 открыть', bDel: '🗑 удалить',
    deleted: 'удалил ✅', delFail: 'не получилось удалить, удали пост сам 🙏',
    notAdmin: 'ты не админ этого канала', soon: 'только что разместил, подожди немного ;)', gone: 'бот больше не админ этого канала',
    fail: 'не получилось разместить 😕 проверь право «публикация сообщений»', makeFirst: 'сначала сделай свою ёлку 🎄'
  },
  en: {
    ask: (ch) => `post your tree in «${ch}»? 🎄\n\nyour subscribers play, whoever knows you best climbs to the top. the post updates itself ;)`,
    noTree: (ch) => `i'll post your tree in «${ch}» 🎄\n\nyou just need a tree first: takes a minute, then tap «post» here ;)`,
    noRight: (ch) => `to post your tree in «${ch}», give me the «post messages» right 🙏\n\nchannel → admins → Archa → «post messages». once it's on, i'll write ;)`,
    posted: (ch) => `posted ✅ «${ch}»\n\nwhenever someone plays, the post updates itself, and everyone sees who's on top ;)`,
    qb: (cmd) => `\n\nthere's a live game too: post <code>${cmd}</code> in the channel 🎅`,
    bPost: '🎄 post', bMake: '🎄 make my tree', bSee: '👀 open', bDel: '🗑 delete',
    deleted: 'deleted ✅', delFail: "couldn't delete it, please delete the post yourself 🙏",
    notAdmin: "you're not an admin of this channel", soon: 'just posted it, give it a moment ;)', gone: 'the bot is no longer an admin there',
    fail: "couldn't post 😕 check that the bot can post messages", makeFirst: 'make your tree first 🎄'
  }
};

const POST = {
  uz: { head: '<b>meni qanchalik yaxshi bilasizlar?</b> 🎄', sub: (k) => `${k} ta savol, men haqimda. kim ko'p topsa, archamning tepasida turadi ;)`,
    top: '🏆 <b>kim tepada</b>', played: (n) => `👥 ${n} kishi o'ynadi`, empty: "hali hech kim o'ynamadi. birinchi bo'ling ;)", play: "🎄 o'ynash", own: "✨ o'z archamni yasash" },
  ru: { head: '<b>насколько хорошо вы меня знаете?</b> 🎄', sub: (k) => `${k} вопросов обо мне. кто угадает больше всех, тот на верхушке моей ёлки ;)`,
    top: '🏆 <b>на верхушке</b>', played: (n) => `👥 сыграли: ${n}`, empty: 'пока никто не играл. будьте первыми ;)', play: '🎄 играть', own: '✨ сделать свою ёлку' },
  en: { head: '<b>how well do you know me?</b> 🎄', sub: (k) => `${k} questions about me. whoever gets the most sits at the top of my tree ;)`,
    top: '🏆 <b>top of the tree</b>', played: (n) => `👥 ${n} played`, empty: 'nobody played yet. be the first ;)', play: '🎄 play', own: '✨ make my own tree' }
};

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

// the nudge to the owner when their tree's third friend finishes (the picture above it is their own channel post)
const NUDGE = {
  uz: { btn: '📢 kanalimga joylash',
    text: (n, ch, pl) => `👆 kanalingda shunaqa chiqadi\n\n🔥 archangni ${n} kishi o'ynab bo'ldi! endi kanalingga joyla: obunachilaring ham o'ynaydi, kim seni eng yaxshi bilsa, postda tepaga chiqadi. post o'zi yangilanib turadi ;)\n\n📢 hozir ${ch} ta kanalda archa bor, ularda ${pl} kishi o'ynadi\n\npastdagi tugmani bos, kanalingni tanla, qolganini o'zim qilaman` },
  ru: { btn: '📢 разместить в канале',
    text: (n, ch, pl) => `👆 так будет выглядеть в твоём канале\n\n🔥 твою ёлку уже прошли ${n} человека! теперь размести её в канале: подписчики тоже сыграют, кто знает тебя лучше всех, будет на верхушке поста. пост обновляется сам ;)\n\n📢 ёлки уже в ${ch} каналах, там сыграли ${pl} человек\n\nжми кнопку ниже, выбери канал, остальное сделаю сам` },
  en: { btn: '📢 post to my channel',
    text: (n, ch, pl) => `👆 this is how it looks in your channel\n\n🔥 ${n} people already played your tree! now post it in your channel: your subscribers play too, whoever knows you best sits at the top of the post. it updates itself ;)\n\n📢 trees are already in ${ch} channels, ${pl} people played them\n\ntap the button below, pick your channel, i'll do the rest` }
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const short = (s, n) => { const a = [...String(s || '').replace(/[\u0000-\u001f]/g, '').trim()]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
const MEDALS = ['🥇', '🥈', '🥉'];

function create(opts) {
  const q = opts.q, tg = opts.tg, stat = opts.stat || (() => {}), admins = opts.admins || new Set();
  const now = opts.now || (() => Date.now());
  const botName = () => (typeof opts.botName === 'function' ? opts.botName() : opts.botName);
  const appUrl = () => (typeof opts.appUrl === 'function' ? opts.appUrl() : opts.appUrl);
  const deepLink = opts.deepLink;           // (startapp param) → t.me link that opens the app
  const draw = opts.draw || null;           // ({ name, lang }) → Promise<JPEG buffer>; null: text posts only
  const qbCmd = opts.qbCmd || (() => null); // the channel command of the live game, when the game is on

  const chans = new Map();      // channel id (ours) → row
  const byChat = new Map();     // telegram chat id → channel id
  const posts = new Map();      // post id → { id, cid, chat, msg, tree, code, lang, photo, name, last, dirty, at, fails }
  const byTree = new Map();     // tree id → Set of post ids
  const intents = new Map();    // user id → { until, src }: they tapped "post to my channel" (app) or got the nudge: post at once when the bot lands
  const arrivals = new Map();   // user id → { cid, at }: came in through a channel post (counted when they make a tree)
  const asked = new Map();      // "user|chat" → time we last wrote to them about it (Telegram sends two updates per rights change)
  const posting = new Set();    // channel ids with a post on its way
  const lastPost = new Map();   // "cid|tree" → time of the last post (no double posts from double taps)
  const counts = new Map();     // channel id → { o, n, p, t } since the last write
  const photoIds = new Map();   // tree id → { id: Telegram file id, name } so a repost doesn't draw and upload again
  const m = { edits: 0, posts: 0 };

  const L = (lang) => (DM[lang] ? lang : 'uz');
  const count = (cid, k) => { if (!chans.has(cid)) { return; } const c = counts.get(cid) || { o: 0, n: 0, p: 0, t: 0 }; c[k]++; counts.set(cid, c); };
  const live = (cid) => { const c = chans.get(cid); return !!(c && !c.gone_at); };
  const postUrl = (c, msg) => (c.username ? `https://t.me/${c.username}/${msg}` : `https://t.me/c/${String(c.chat_id).replace(/^-100/, '')}/${msg}`);
  const addLink = () => `https://t.me/${botName()}?startchannel&admin=post_messages+edit_messages+delete_messages`;

  function remember(row) {
    row.id = Number(row.id); row.chat_id = Number(row.chat_id);
    chans.set(row.id, row); byChat.set(row.chat_id, row.id);
    return row;
  }
  function track(p) {
    posts.set(p.id, p);
    if (!byTree.has(p.tree)) { byTree.set(p.tree, new Set()); }
    byTree.get(p.tree).add(p.id);
  }
  function untrack(p) {
    posts.delete(p.id);
    const s = byTree.get(p.tree); if (s) { s.delete(p.id); if (!s.size) { byTree.delete(p.tree); } }
  }

  let nudgesOn = false;
  async function load() {
    for (const r of (await q('SELECT * FROM channels')).rows) { remember(r); }
    const rows = (await q(`SELECT p.id, p.channel_id, p.chat_id, p.msg_id, p.tree_id, p.lang, p.photo, p.last_text, p.at, t.code, t.owner_name
      FROM channel_posts p JOIN trees t ON t.id = p.tree_id AND t.deleted_at IS NULL
      WHERE NOT p.dead AND p.at > now() - interval '45 days'`)).rows;
    for (const r of rows) {
      if (posts.has(Number(r.id))) { continue; } // posted after a start whose load failed: keep what is in memory
      track({ id: Number(r.id), cid: Number(r.channel_id), chat: Number(r.chat_id), msg: Number(r.msg_id), tree: Number(r.tree_id), code: r.code, lang: r.lang,
        photo: r.photo, name: r.owner_name, last: r.last_text || '', dirty: false, at: Date.parse(r.at), fails: 0 });
    }
    console.log(`[channels] ${chans.size} channels, ${posts.size} live posts`);
    if (opts.nudges !== false && !nudgesOn) { nudgesOn = true; startNudges(); }
  }

  // ── the post ──
  async function board(p) {
    const r = await q(`SELECT name, score, retried, count(*) OVER () AS n FROM plays
        WHERE tree_id = $1 AND finished_at IS NOT NULL ORDER BY score DESC, finished_at ASC LIMIT 10`, [p.tree]);
    // how many questions the tree has (10 for every tree before 6 Dec; 10-30 since), read once per post
    if (!p.qn) { p.qn = Number((await q('SELECT jsonb_array_length(questions) AS k FROM trees WHERE id=$1', [p.tree])).rows[0]?.k) || 10; }
    return { rows: r.rows, n: r.rows.length ? Number(r.rows[0].n) : 0, of: p.qn };
  }
  function caption(p, b, withName) {
    const t = POST[p.lang] || POST.uz;
    const lines = [];
    if (withName) { lines.push(`🎄 <b>${esc(short(p.name, 40))}</b>`, ''); }
    lines.push(t.head, '', t.sub((b && b.of) || p.qn || 10), '');
    if (b.n) {
      lines.push(t.top);
      b.rows.forEach((r, i) => lines.push(`${MEDALS[i] || (i + 1) + '.'} ${esc(short(r.name, 20))} · ${r.score}/${b.of || 10}${r.retried ? ' 🔁' : ''}`));
      lines.push('', t.played(fmt(b.n)));
    } else { lines.push(t.empty); }
    return lines.join('\n');
  }
  const buttons = (p) => {
    const t = POST[p.lang] || POST.uz;
    return { inline_keyboard: [[{ text: t.play, url: deepLink(`${p.code}_k${p.cid}`) }], [{ text: t.own, url: deepLink(`ch_${p.cid}`) }]] };
  };

  /** Posts a tree in a channel. Returns { ok, post } or { ok: false, why }. */
  async function postTree(cid, tree, by) {
    const c = chans.get(cid);
    if (!c || c.gone_at) { return { ok: false, why: 'gone' }; }
    const key = cid + '|' + tree.id;
    if (posting.has(cid) || now() - (lastPost.get(key) || 0) < 10 * 60000) { return { ok: false, why: 'soon' }; }
    posting.add(cid);
    try {
      const p = { id: 0, cid, chat: c.chat_id, msg: 0, tree: Number(tree.id), code: tree.code, lang: POST[tree.lang] ? tree.lang : 'uz', photo: true, name: tree.owner_name, last: '', dirty: false, at: now(), fails: 0 };
      p.qn = Number((await q('SELECT jsonb_array_length(questions) AS k FROM trees WHERE id=$1', [p.tree]).catch(() => ({ rows: [] }))).rows[0]?.k) || 10;
      const text = caption(p, { rows: [], n: 0 }, false);
      let r = null;
      const kept = photoIds.get(p.tree);
      if (kept && kept.name === p.name) {
        r = await tg.sendPhotoTo(c.chat_id, kept.id, { caption: text, parse_mode: 'HTML', reply_markup: buttons(p) });
      } else if (draw) {
        const jpg = await draw({ name: p.name, lang: p.lang }).catch((e) => { console.warn('[channels] draw', e.message); return null; });
        if (jpg) { r = await tg.sendPhotoTo(c.chat_id, jpg, { caption: text, parse_mode: 'HTML', reply_markup: buttons(p) }); }
      }
      if (r && r.ok && r.result.photo) { const ph = r.result.photo; photoIds.set(p.tree, { id: ph[ph.length - 1].file_id, name: p.name }); }
      if (!r || !r.ok) {
        if (r && /rights|not enough|CHAT_WRITE_FORBIDDEN|chat not found|kicked|not a member/i.test(r.description || '')) { return { ok: false, why: 'rights' }; }
        // no picture (worker down, upload trouble): the same post as text
        p.photo = false;
        const tt = caption(p, { rows: [], n: 0 }, true);
        r = await tg.call('sendMessage', { chat_id: c.chat_id, text: tt, parse_mode: 'HTML', reply_markup: buttons(p), disable_web_page_preview: true });
        if (!r.ok) { return { ok: false, why: /rights|not enough|CHAT_WRITE_FORBIDDEN/i.test(r.description || '') ? 'rights' : 'fail' }; }
      }
      p.msg = r.result.message_id;
      p.last = p.photo ? text : caption(p, { rows: [], n: 0 }, true);
      const ins = await q(`INSERT INTO channel_posts (channel_id, chat_id, msg_id, tree_id, lang, photo, by_user, last_text) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [cid, c.chat_id, p.msg, p.tree, p.lang, p.photo, by || null, p.last]);
      p.id = Number(ins.rows[0].id);
      track(p);
      lastPost.set(key, now());
      q('UPDATE channels SET posts = posts + 1 WHERE id=$1', [cid]).catch(() => {});
      c.posts = (Number(c.posts) || 0) + 1;
      stat('ch_post'); m.posts++;
      return { ok: true, post: p, url: postUrl(c, p.msg) };
    } finally { posting.delete(cid); }
  }

  /** Keeps every changed post up to date: at most one edit a minute per post, and a few dozen a minute in all. */
  async function refresh() {
    const due = [...posts.values()].filter((p) => p.dirty && now() - (p.editedAt || 0) >= 60000).slice(0, 15);
    for (const p of due) {
      p.dirty = false; p.editedAt = now();
      const b = await board(p).catch(() => null);
      if (!b) { p.dirty = true; continue; }
      const text = caption(p, b, !p.photo);
      if (text === p.last) { continue; }
      const r = p.photo
        ? await tg.call('editMessageCaption', { chat_id: p.chat, message_id: p.msg, caption: text, parse_mode: 'HTML', reply_markup: buttons(p) })
        : await tg.call('editMessageText', { chat_id: p.chat, message_id: p.msg, text, parse_mode: 'HTML', reply_markup: buttons(p), disable_web_page_preview: true });
      m.edits++;
      if (r.ok || /not modified/i.test(r.description || '')) {
        p.last = text; p.fails = 0;
        q('UPDATE channel_posts SET last_text=$2 WHERE id=$1', [p.id, text]).catch(() => {});
      } else if (/not found|MESSAGE_ID_INVALID|chat not found|kicked|rights|CHANNEL_PRIVATE/i.test(r.description || '') || ++p.fails >= 5) {
        untrack(p); // deleted by the channel, or the bot lost the channel: stop trying
        await q('UPDATE channel_posts SET dead=TRUE WHERE id=$1', [p.id]).catch(() => {});
      } else if (r.parameters && r.parameters.retry_after) { p.dirty = true; p.editedAt = now() + r.parameters.retry_after * 1000; break; }
      else { p.dirty = true; }
    }
  }

  async function flush() {
    if (!counts.size) { return; }
    const ids = [], o = [], n = [], p = [], t = [];
    for (const [cid, c] of counts) { ids.push(cid); o.push(c.o); n.push(c.n); p.push(c.p); t.push(c.t); const r = chans.get(cid); if (r) { r.opens = Number(r.opens || 0) + c.o; r.new_users = Number(r.new_users || 0) + c.n; r.plays = Number(r.plays || 0) + c.p; r.trees = Number(r.trees || 0) + c.t; } }
    counts.clear();
    await q(`UPDATE channels c SET opens = c.opens + x.o, new_users = c.new_users + x.n, plays = c.plays + x.p, trees = c.trees + x.t
      FROM unnest($1::int[], $2::int[], $3::int[], $4::int[], $5::int[]) AS x(id, o, n, p, t) WHERE c.id = x.id`, [ids, o, n, p, t]);
  }
  function tick() {
    const t = now();
    for (const [k, v] of intents) { if (t > v.until) { intents.delete(k); } }
    for (const [k, v] of arrivals) { if (t - v.at > 24 * 3600000) { arrivals.delete(k); } }
    for (const [k, v] of asked) { if (t - v > 10 * 60000) { asked.delete(k); } }
    return Promise.all([refresh().catch((e) => console.warn('[channels] refresh', e.message)), flush().catch((e) => console.warn('[channels] flush', e.message))]);
  }

  // ── the bot added to a channel ──
  const ownTree = (uid) => q('SELECT id, code, lang, owner_name FROM trees WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', [uid]).then((r) => r.rows[0] || null);
  const langOfUser = (uid, code) => q('SELECT lang FROM users WHERE id=$1', [uid]).then((r) => (r.rows[0] && r.rows[0].lang) || (/^ru/.test(code || '') ? 'ru' : /^uz/.test(code || '') || !code ? 'uz' : 'en')).catch(() => 'uz');

  /** my_chat_member for a channel, by someone who is not an Archa admin. Returns true when handled. */
  async function onBotMember(cm) {
    if (!cm || !cm.chat || cm.chat.type !== 'channel' || !cm.from) { return false; }
    const st = cm.new_chat_member || {}, chat = Number(cm.chat.id);
    if (st.status !== 'administrator') {
      const cid = byChat.get(chat);
      if (cid && ['left', 'kicked', 'member', 'restricted'].includes(st.status)) {
        const c = chans.get(cid); c.gone_at = new Date().toISOString();
        await q('UPDATE channels SET gone_at=now() WHERE id=$1', [cid]).catch(() => {});
        for (const p of [...posts.values()].filter((x) => x.cid === cid)) { untrack(p); }
        await q('UPDATE channel_posts SET dead=TRUE WHERE channel_id=$1 AND NOT dead', [cid]).catch(() => {});
      }
      return true;
    }
    const can = { post: st.can_post_messages !== false, edit: st.can_edit_messages !== false, invite: !!st.can_invite_users };
    const members = await tg.call('getChatMemberCount', { chat_id: chat }).then((r) => (r.ok ? r.result : null)).catch(() => null);
    const isNew = !byChat.has(chat);
    const row = (await q(`INSERT INTO channels (chat_id, title, username, added_by, can_post, can_edit, can_invite, members)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (chat_id) DO UPDATE SET title=EXCLUDED.title, username=EXCLUDED.username, added_by=EXCLUDED.added_by, can_post=EXCLUDED.can_post,
          can_edit=EXCLUDED.can_edit, can_invite=EXCLUDED.can_invite, members=COALESCE(EXCLUDED.members, channels.members), gone_at=NULL
        RETURNING *`, [chat, String(cm.chat.title || '').slice(0, 120), cm.chat.username || null, cm.from.id, can.post, can.edit, can.invite, members])).rows[0];
    const c = remember(row);
    if (isNew) { stat('ch_add'); }
    // a big channel: worth an admin's look
    if (isNew && members >= BIG) {
      const who = [cm.from.first_name, cm.from.last_name].filter(Boolean).join(' ') + (cm.from.username ? ' (@' + cm.from.username + ')' : '');
      const text = `📢 A big channel added the bot: «${esc(c.title)}»${c.username ? ' @' + c.username : ' (private)'} · ${fmt(members)} subscribers, by ${esc(who)}.`
        + (can.invite ? `\nAs a partner: <code>/partner ${chat} 70000 limit 20000</code>` : '\n(no invite right, so not a partner yet)') + '\nAll channels: /channels';
      for (const a of admins) { tg.call('sendMessage', { chat_id: Number(a), text, parse_mode: 'HTML' }).catch(() => {}); }
    }
    const uid = cm.from.id, key = uid + '|' + chat;
    const lang = await langOfUser(uid, cm.from.language_code), t = DM[L(lang)];
    const title = esc(short(c.title || '', 60));
    if (!can.post) {
      if (now() - (asked.get(key) || 0) < 120000) { return true; }
      asked.set(key, now());
      await tg.call('sendMessage', { chat_id: uid, text: t.noRight(title), parse_mode: 'HTML' }).catch(() => {});
      return true;
    }
    const tree = await ownTree(uid);
    // straight from the app's "post to my channel": post at once, no second question
    const it = intents.get(uid);
    if (tree && it && it.until > now()) {
      intents.delete(uid);
      const r = await postTree(c.id, tree, uid);
      if (r.ok) { if (it.src === 'nudge') { stat('ch_nudge_post'); } await tellPosted(uid, lang, c, r.post); return true; }
    }
    if (now() - (asked.get(key) || 0) < 120000) { return true; }
    asked.set(key, now());
    const cmd = can.edit ? qbCmd() : null;
    const rows = tree ? [[{ text: t.bPost, callback_data: `kp:p:${c.id}` }]]
      : [[{ text: t.bMake, web_app: { url: `${appUrl()}/?make=1` } }], [{ text: t.bPost, callback_data: `kp:p:${c.id}` }]];
    await tg.call('sendMessage', { chat_id: uid, text: (tree ? t.ask(title) : t.noTree(title)) + (cmd ? t.qb(cmd) : ''), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }).catch(() => {});
    return true;
  }

  function tellPosted(uid, lang, c, p, editMsg) {
    const t = DM[L(lang)];
    const body = { text: t.posted(esc(short(c.title || '', 60))), parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: t.bSee, url: postUrl(c, p.msg) }, { text: t.bDel, callback_data: `kp:d:${p.id}` }]] } };
    return (editMsg ? tg.call('editMessageText', Object.assign({ chat_id: uid, message_id: editMsg }, body)) : tg.call('sendMessage', Object.assign({ chat_id: uid }, body))).catch(() => {});
  }

  async function isAdminOf(chat, uid) {
    const r = await tg.call('getChatMember', { chat_id: chat, user_id: uid }).catch(() => null);
    return !!(r && r.ok && ['creator', 'administrator'].includes(r.result.status));
  }

  /** The "post" and "delete" buttons in the bot's chat. Returns true when it was ours. */
  async function onCallback(cb) {
    const d = /^kp:(p|d):(\d+)$/.exec(cb.data || '');
    if (!d) { return false; }
    const uid = cb.from.id, lang = await langOfUser(uid, cb.from.language_code), t = DM[L(lang)];
    const say = (text) => tg.call('answerCallbackQuery', { callback_query_id: cb.id, text, show_alert: false }).catch(() => {});
    if (d[1] === 'p') {
      const cid = Number(d[2]), c = chans.get(cid);
      if (!c || c.gone_at) { return say(t.gone).then(() => true); }
      const tree = await ownTree(uid);
      if (!tree) { return say(t.makeFirst).then(() => true); }
      if (!(await isAdminOf(c.chat_id, uid))) { return say(t.notAdmin).then(() => true); }
      const r = await postTree(cid, tree, uid);
      if (!r.ok) { return say(r.why === 'soon' ? t.soon : r.why === 'gone' ? t.gone : t.fail).then(() => true); }
      await say('✅');
      await tellPosted(uid, lang, c, r.post, cb.message && cb.message.message_id);
      return true;
    }
    const pid = Number(d[2]);
    const row = (await q('SELECT p.id, p.chat_id, p.msg_id, p.by_user, p.dead FROM channel_posts p WHERE p.id=$1', [pid])).rows[0];
    if (!row) { return say(t.delFail).then(() => true); }
    if (Number(row.by_user) !== uid && !(await isAdminOf(row.chat_id, uid))) { return say(t.notAdmin).then(() => true); }
    const r = await tg.call('deleteMessage', { chat_id: Number(row.chat_id), message_id: Number(row.msg_id) });
    const p = posts.get(pid); if (p) { untrack(p); }
    await q('UPDATE channel_posts SET dead=TRUE WHERE id=$1', [pid]).catch(() => {});
    await say(r.ok ? t.deleted : t.delFail);
    if (cb.message) { await tg.call('editMessageText', { chat_id: uid, message_id: cb.message.message_id, text: r.ok ? t.deleted : t.delFail }).catch(() => {}); }
    return true;
  }

  // ── the app ──
  /** The person's channels where the bot can post, and the link that adds the bot to another one. */
  function mine(uid) {
    const list = [...chans.values()].filter((c) => !c.gone_at && Number(c.added_by) === uid)
      .map((c) => ({ id: c.id, title: c.title, can: !!c.can_post, posted: [...posts.values()].some((p) => p.cid === c.id) }));
    stat('ch_sheet');
    return { channels: list, add: addLink() };
  }
  /** The app is about to open Telegram's channel picker: when the bot lands in a channel within 20 minutes, post at once. */
  function intent(uid) { intents.set(uid, { until: now() + 20 * 60000, src: 'app' }); stat('ch_intent'); return { ok: true, add: addLink() }; }
  /** "post" next to one of their channels in the app. */
  async function postFromApp(uid, cid) {
    const c = chans.get(Number(cid));
    if (!c || c.gone_at || Number(c.added_by) !== uid) { return { ok: false, why: 'gone' }; }
    const tree = await ownTree(uid);
    if (!tree) { return { ok: false, why: 'tree' }; }
    if (!(await isAdminOf(c.chat_id, uid))) { return { ok: false, why: 'admin' }; }
    const r = await postTree(c.id, tree, uid);
    if (r.ok) { tellPosted(uid, await langOfUser(uid), c, r.post); }
    return r.ok ? { ok: true, url: r.url, title: c.title } : { ok: false, why: r.why };
  }

  // ── players coming in from a post ──
  /** "<code>_k<id>" (play) or "ch_<id>" (make your own): which channel, and the tree code if any. */
  function parse(raw) {
    const x = /^(?:([A-Za-z0-9]{4,12})_k|ch_)(\d{1,9})$/.exec(String(raw || ''));
    return x ? { code: x[1] || null, cid: Number(x[2]) } : null;
  }
  /** Someone opened the app from a channel post (fresh: they are new to Archa). */
  function arrive(uid, cid, fresh) {
    if (!chans.has(cid)) { return; }
    count(cid, 'o'); stat('ch_open');
    if (fresh) { count(cid, 'n'); stat('ch_new'); arrivals.set(uid, { cid, at: now() }); if (arrivals.size > 300000) { arrivals.clear(); } }
  }
  /** A game started on a tree; cid: the channel they came from (sent by the app). Only new games are counted. */
  async function playStarted(treeId, uid, cid) {
    if (!cid || !chans.has(cid)) { return; }
    const r = await q('INSERT INTO channel_plays (channel_id, tree_id, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [cid, treeId, uid]);
    if (r.rowCount) { count(cid, 'p'); stat('ch_play'); }
  }
  /** A game finished: posts of that tree show the new top 10 at their next turn. */
  function playFinished(treeId) {
    const s = byTree.get(Number(treeId)); if (!s) { return; }
    for (const id of s) { const p = posts.get(id); if (p) { p.dirty = true; } }
  }
  function treeMade(uid) {
    const a = arrivals.get(uid); if (!a) { return; }
    arrivals.delete(uid); count(a.cid, 't'); stat('ch_tree');
  }

  // ── admin ──
  async function command(msg) {
    await flush().catch(() => {});
    const all = [...chans.values()], on = all.filter((c) => !c.gone_at);
    const day = (await q(`SELECT type, n FROM stat_days WHERE day = (now() AT TIME ZONE 'Asia/Tashkent')::date AND type LIKE 'ch\\_%'`).catch(() => ({ rows: [] }))).rows;
    const D = (k) => Number((day.find((r) => r.type === k) || {}).n || 0);
    const sum = (k) => on.reduce((a, c) => a + Number(c[k] || 0), 0);
    const line = (c, i) => `${i + 1}. «${esc(short(c.title, 34))}»${c.username ? ' @' + c.username : ''} · ${fmt(c.members)} subs · ${fmt(c.new_users)} new · ${fmt(c.plays)} played`
      + (c.can_invite ? `\n    <code>/partner ${c.chat_id} 70000 limit 20000</code>` : '');
    const best = on.filter((c) => Number(c.new_users) || Number(c.plays)).sort((a, b) => Number(b.new_users) - Number(a.new_users) || Number(b.plays) - Number(a.plays)).slice(0, 10);
    const big = on.filter((c) => !best.includes(c)).sort((a, b) => Number(b.members || 0) - Number(a.members || 0)).slice(0, 10);
    const text = [
      `📢 <b>Channels</b> · the bot is admin in ${fmt(on.length)} · ${fmt(on.filter((c) => Number(c.posts)).length)} have a tree posted · ${fmt(posts.size)} live posts`,
      `Today: ${fmt(D('ch_add'))} added the bot · ${fmt(D('ch_post'))} posts · ${fmt(D('ch_open'))} opened · ${fmt(D('ch_new'))} new players · ${fmt(D('ch_play'))} games · ${fmt(D('ch_tree'))} new trees`,
      `All time: ${fmt(sum('opens'))} opened · ${fmt(sum('new_users'))} new players · ${fmt(sum('plays'))} games · ${fmt(sum('trees'))} new trees`,
      best.length ? '\n<b>Bringing the most players</b>\n' + best.map(line).join('\n') : '',
      big.length ? '\n<b>Biggest</b>\n' + big.map(line).join('\n') : '',
      `\nPartner material is pinged when a channel over ${fmt(BIG)} subscribers adds the bot.`
    ].filter(Boolean).join('\n');
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true });
    return true;
  }

  function health() { const h = { channels: [...chans.values()].filter((c) => !c.gone_at).length, posts: posts.size, edits: m.edits, posted: m.posts }; m.edits = 0; m.posts = 0; return h; }

  const hasIntent = (uid) => { const it = intents.get(uid); return !!(it && it.until > now()); };

  // ── the nudge: when a tree's third friend finishes, the owner sees their own channel post (their name on the picture)
  // and one button that opens Telegram's channel picker. Once per owner, ever. Adding the bot within 3 hours posts at
  // once, with no second question. Two a second at most; when many trees fill at once, the rest are skipped, not queued
  // for hours.
  const nudgeQ = [];
  let nudgeTimer = null;
  function nudge(tree) {
    const uid = Number(tree && tree.owner_id);
    if (!uid || uid < 0 || nudgeQ.length >= 2000 || nudgeQ.some((x) => x.uid === uid)) { return; }
    nudgeQ.push({ uid, tree });
  }
  async function nudgeOne(x) {
    const uid = x.uid, tree = x.tree;
    // already one of ours: the bot is in a channel they added, or they posted
    if ([...chans.values()].some((c) => Number(c.added_by) === uid && !c.gone_at)) { return; }
    const fresh = await q('INSERT INTO ch_nudges (user_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING user_id', [uid]);
    if (!fresh.rowCount) { return; }
    const u = (await q('SELECT lang, can_notify FROM users WHERE id=$1', [uid])).rows[0];
    if (!u || !u.can_notify) { return; }
    const lang = L(tree.lang || u.lang), t = NUDGE[lang];
    const live = [...chans.values()].filter((c) => !c.gone_at), played = live.reduce((a, c) => a + Number(c.plays || 0), 0);
    const caption = t.text(3, fmt(live.length), fmt(played));
    const kb = { inline_keyboard: [[{ text: t.btn, url: addLink() }]] };
    let r = null;
    if (draw) {
      const jpg = await draw({ name: tree.owner_name, lang }).catch(() => null);
      if (jpg) { r = await tg.sendPhotoTo(uid, jpg, { caption, parse_mode: 'HTML', reply_markup: kb }); }
    }
    if (!r || !r.ok) {
      if (r && /blocked|deactivated|chat not found|can't initiate/i.test(r.description || '')) { return; }
      r = await tg.call('sendMessage', { chat_id: uid, text: caption.replace(/^👆[^\n]*\n\n/, ''), parse_mode: 'HTML', reply_markup: kb });
    }
    if (r && r.ok) { intents.set(uid, { until: now() + 3 * 3600000, src: 'nudge' }); stat('ch_nudge'); }
  }
  function startNudges() {
    if (nudgeTimer) { return; }
    let busyN = false;
    nudgeTimer = setInterval(() => {
      if (busyN || !nudgeQ.length) { return; }
      busyN = true;
      const x = nudgeQ.shift();
      nudgeOne(x).catch((e) => console.warn('[channels] nudge', e.message)).finally(() => { busyN = false; });
    }, opts.nudgeMs || 500);
    if (nudgeTimer.unref) { nudgeTimer.unref(); }
  }

  return { load, tick, hasIntent, nudge, nudgeOne, startNudges, onBotMember, onCallback, mine, intent, postFromApp, parse, arrive, playStarted, playFinished, treeMade, command, health,
    caption, _state: () => ({ chans, posts, byTree, intents, arrivals, counts }) };
}

module.exports = { create, DM, POST };
