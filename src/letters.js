// Yangi yil maktublari: friends drop letters into your New Year box through your link; nobody, you included, can read
// them before 1 January 00:00 Tashkent. Then the bot tells every box owner "your box is open" and the letters open one
// by one, right in the chat. Letters always carry the writer's name: anonymous letters between teenagers go bad fast.
//
// All in the bot: the 4th button under /start, the link t.me/<bot>?start=ny<id>, buttons nl:*.
'use strict';

const NY_AT = Date.parse(process.env.NY_AT || '2026-12-31T19:00:00Z'); // 1 January 2027, 00:00 Tashkent
const MAX_LEN = 500;
const PER_FRIEND = 3;      // letters one person can drop into the same box
const PER_DAY = 30;        // letters one person can write in a day
const DRAFT_MS = 60 * 60000;
const TELL_AT = new Set([1, 2, 3, 5, 10, 15, 20, 30, 50, 75, 100, 150, 200, 300, 500]); // "a new letter" pings

// Uzbek "to someone": -ga, but -ka after k and -qa after q (Nurbekka, Farruqqa, Malikaga)
const dat = (n) => { const l = String(n).slice(-1).toLowerCase(); return n + (l === 'k' ? 'ka' : l === 'q' ? 'qa' : 'ga'); };
const escH = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const TX = {
  uz: {
    btn: '💌 Yangi yil maktublari',
    box: (n, left) => `💌 <b>Yangi yil qutisi</b>\n\nDo'stlaring senga maktub yozadi, hammasi qutingga tushadi. 1-yanvar 00:00 gacha hech kim o'qiy olmaydi, hatto sen ham 🔒\n\n📬 Qutingda: <b>${n}</b> ta maktub\n⏳ Ochilishiga: ${left}\n\nHavolangni do'stlaringga yubor 👇`,
    boxOpen: (n) => `🎆 <b>Yangi yil muborak!</b>\n\n📬 Qutingda <b>${n}</b> ta maktub. Ochish vaqti keldi 👇`,
    boxEmpty: '🎆 <b>Yangi yil muborak!</b>\n\nQuting hali bo\'sh. Havolangni yubor, do\'stlaring yozsin 💌',
    share: '📤 Do\'stlarga yuborish', app: '📬 Qutimni ochish', shareText: 'Menga Yangi yil maktubi yoz 💌 1-yanvarda ochaman ;)', self: '✍️ O\'zimga maktub yozish', open: '📬 Ochish',
    write: (o) => `💌 <b>${dat(o)}</b> Yangi yil maktubi yoz.\n\nU 1-yanvar 00:00 da ochadi, shu paytgacha hech kim o'qimaydi 🔒\nIsming maktub tagida chiqadi.\n\nMaktubingni shu yerga yoz (${MAX_LEN} belgigacha) 👇`,
    writeSelf: `✍️ <b>Kelgusi yildagi o'zingga maktub</b>\n\nNima orzu qilyapsan? Nimani eslab qolmoqchisan? 1-yanvarda ochasan ;)\n\nShu yerga yoz (${MAX_LEN} belgigacha) 👇`,
    sent: (o) => `✅ Maktubing <b>${o}</b>ning qutisiga tushdi! 🎄\n1-yanvarda ochadi.`, sentSelf: '✅ Maktubing qutingda. 1-yanvarda ochasan 🎄',
    mine: '📬 Menga ham maktub yozishsin',
    got: (n) => `📬 Qutingga yangi maktub tushdi! Endi <b>${n}</b> ta 💌\nKimdan va nima deb yozilgani 1-yanvarda ochiladi 🔒`, more: '📤 Ko\'proq maktub yig\'ish',
    tooLong: `Juda uzun 🙂 ${MAX_LEN} belgigacha yoz.`, enough: 'Bu qutiga yetarlicha yozding ;) 1-yanvarni kut 🎄', daily: 'Bugunga yetarli. Ertaga yana yozasan ;)',
    nobody: 'Bu havola eskirgan 🤷', notText: 'Maktubni matn qilib yoz ✍️',
    letter: (i, n, text, from) => `💌 <b>${i}/${n}</b>\n\n${text}\n\n✍️ <i>${from}</i>`, fromSelf: 'o\'zingdan, bir oy oldin', next: '➡️ Keyingisi', end: '🎄 Hammasi shu! Do\'stlaringga rahmat aytib qo\'y ;)', tree: '🎄 Archamni ochish',
    left: (d, h) => (d ? `${d} kun ` : '') + `${h} soat`
  },
  ru: {
    btn: '💌 Новогодние письма',
    box: (n, left) => `💌 <b>Новогодняя коробка</b>\n\nДрузья пишут тебе письма, и все они падают в твою коробку. До 1 января 00:00 их не прочитает никто, даже ты 🔒\n\n📬 В коробке: <b>${n}</b>\n⏳ До открытия: ${left}\n\nОтправь свою ссылку друзьям 👇`,
    boxOpen: (n) => `🎆 <b>С Новым годом!</b>\n\n📬 Писем в коробке: <b>${n}</b>. Пора открывать 👇`,
    boxEmpty: '🎆 <b>С Новым годом!</b>\n\nКоробка пока пустая. Отправь ссылку, пусть друзья напишут 💌',
    share: '📤 Отправить друзьям', app: '📬 Открыть мою коробку', shareText: 'Напиши мне новогоднее письмо 💌 открою 1 января ;)', self: '✍️ Написать письмо себе', open: '📬 Открыть',
    write: (o) => `💌 Напиши новогоднее письмо: <b>${o}</b>.\n\nОткроется 1 января в 00:00, до этого его не прочитает никто 🔒\nПод письмом будет твоё имя.\n\nПиши прямо сюда (до ${MAX_LEN} символов) 👇`,
    writeSelf: `✍️ <b>Письмо себе в новом году</b>\n\nО чём мечтаешь? Что хочешь запомнить? Откроешь 1 января ;)\n\nПиши сюда (до ${MAX_LEN} символов) 👇`,
    sent: (o) => `✅ Письмо в коробке: <b>${o}</b>! 🎄\nОткроется 1 января.`, sentSelf: '✅ Письмо в твоей коробке. Откроешь 1 января 🎄',
    mine: '📬 Хочу тоже получать письма',
    got: (n) => `📬 В твою коробку упало новое письмо! Теперь их <b>${n}</b> 💌\nОт кого и что внутри, узнаешь 1 января 🔒`, more: '📤 Собрать больше писем',
    tooLong: `Слишком длинно 🙂 до ${MAX_LEN} символов.`, enough: 'Ты уже достаточно написал(а) в эту коробку ;) Жди 1 января 🎄', daily: 'На сегодня хватит. Завтра снова ;)',
    nobody: 'Эта ссылка устарела 🤷', notText: 'Напиши письмо текстом ✍️',
    letter: (i, n, text, from) => `💌 <b>${i}/${n}</b>\n\n${text}\n\n✍️ <i>${from}</i>`, fromSelf: 'от тебя, месяц назад', next: '➡️ Следующее', end: '🎄 Вот и всё! Скажи друзьям спасибо ;)', tree: '🎄 Открыть мою ёлку',
    left: (d, h) => (d ? `${d} дн. ` : '') + `${h} ч.`
  },
  en: {
    btn: '💌 New Year letters',
    box: (n, left) => `💌 <b>Your New Year box</b>\n\nfriends write you letters and they all drop into your box. nobody can read them before 1 January 00:00, not even you 🔒\n\n📬 In your box: <b>${n}</b>\n⏳ Opens in: ${left}\n\nsend your link to friends 👇`,
    boxOpen: (n) => `🎆 <b>Happy New Year!</b>\n\n📬 <b>${n}</b> letters in your box. time to open them 👇`,
    boxEmpty: '🎆 <b>Happy New Year!</b>\n\nyour box is still empty. send your link so friends can write 💌',
    share: '📤 Send to friends', app: '📬 Open my box', shareText: 'write me a New Year letter 💌 I open it on 1 January ;)', self: '✍️ Write a letter to myself', open: '📬 Open',
    write: (o) => `💌 Write a New Year letter to <b>${o}</b>.\n\nit opens on 1 January at 00:00, nobody reads it before that 🔒\nyour name shows under it.\n\nwrite it right here (up to ${MAX_LEN} characters) 👇`,
    writeSelf: `✍️ <b>A letter to yourself next year</b>\n\nwhat are you dreaming of? what do you want to remember? you open it on 1 January ;)\n\nwrite it here (up to ${MAX_LEN} characters) 👇`,
    sent: (o) => `✅ Your letter is in <b>${o}</b>'s box! 🎄\nit opens on 1 January.`, sentSelf: '✅ Your letter is in your box. you open it on 1 January 🎄',
    mine: '📬 I want letters too',
    got: (n) => `📬 A new letter dropped into your box! <b>${n}</b> now 💌\nwho wrote what opens on 1 January 🔒`, more: '📤 Collect more letters',
    tooLong: `too long 🙂 up to ${MAX_LEN} characters.`, enough: 'you\'ve written enough into this box ;) wait for 1 January 🎄', daily: 'that\'s enough for today. more tomorrow ;)',
    nobody: 'this link is old 🤷', notText: 'write the letter as text ✍️',
    letter: (i, n, text, from) => `💌 <b>${i}/${n}</b>\n\n${text}\n\n✍️ <i>${from}</i>`, fromSelf: 'from you, a month ago', next: '➡️ Next', end: '🎄 That\'s all! say thanks to your friends ;)', tree: '🎄 Open my tree',
    left: (d, h) => (d ? `${d}d ` : '') + `${h}h`
  }
};
const tx = (l) => TX[l] || TX.uz;

function create({ q, tg, sendUser = (b) => tg.call('sendMessage', b), botName = () => 'archa_ai', appUrl = '', adminIds = new Set(), log = () => {}, now = () => Date.now(), nyAt = NY_AT, ready = () => true, rate = 20, inline = () => false }) {
  const drafts = new Map(); // writer id → { to, at }: the next text they send is the letter
  let push = { on: true, last: 0, sent: 0, fail: 0, done: false };
  let pushing = false;

  const isOpen = () => now() >= nyAt;
  const link = (id) => `https://t.me/${botName()}?start=ny${id}`;
  const shareUrl = (id, l) => `https://t.me/share/url?url=${encodeURIComponent(link(id))}&text=${encodeURIComponent(tx(l).shareText)}`;
  /** Share my box: with inline mode, Telegram's chat picker drops in the picture of the box with its buttons (server.js boxResult). */
  const shareBtn = (id, l, text) => (inline()
    ? { text: text || tx(l).share, switch_inline_query_chosen_chat: { query: 'quti', allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true } }
    : { text: text || tx(l).share, url: shareUrl(id, l) });
  const appBtn = (l) => ({ text: tx(l).app, web_app: { url: `${appUrl}/?letters=1` } });
  function left(l) {
    const ms = Math.max(0, nyAt - now()), h = Math.floor(ms / 3600000);
    return tx(l).left(Math.floor(h / 24), h % 24);
  }
  const say = (chat, text, rows) => sendUser({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: rows ? { inline_keyboard: rows } : undefined });
  const langOf = async (id) => ((await q('SELECT lang FROM users WHERE id=$1', [id])).rows[0] || {}).lang || 'uz';
  const count = async (id) => (await q('SELECT count(*)::int AS n FROM ny_letters WHERE to_id=$1', [id])).rows[0].n;

  async function start() {
    const r = await q("SELECT key, value FROM settings WHERE key='ny_push'");
    if (r.rows[0]) { try { push = Object.assign(push, JSON.parse(r.rows[0].value)); } catch (e) { /* defaults */ } }
    for (const d of (await q("SELECT user_id, to_id, at FROM ny_drafts WHERE at > now() - interval '1 hour'")).rows) {
      drafts.set(Number(d.user_id), { to: Number(d.to_id), at: Date.parse(d.at) });
    }
    const t = setInterval(() => { tick().catch((e) => console.warn('[letters]', e.message)); }, 30000);
    if (t.unref) { t.unref(); }
  }
  const savePush = () => q("INSERT INTO settings (key, value) VALUES ('ny_push', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(push)]);

  /** The 4th /start button: your box, with the count and how long until it opens. */
  const button = (l) => ({ text: tx(l).btn, callback_data: 'nl:box' });

  async function showBox(chat, userId, l) {
    const n = await count(userId), t = tx(l);
    if (isOpen()) {
      return say(chat, n ? t.boxOpen(n) : t.boxEmpty, n ? [[{ text: t.open, callback_data: 'nl:o:0' }], [appBtn(l)]] : [[shareBtn(userId, l)]]);
    }
    return say(chat, t.box(n, left(l)), [[appBtn(l)], [shareBtn(userId, l)]]);
  }

  async function setDraft(userId, to) {
    drafts.set(userId, { to, at: now() });
    await q('INSERT INTO ny_drafts (user_id, to_id) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET to_id=EXCLUDED.to_id, at=now()', [userId, to]);
  }
  function cancel(userId) {
    if (drafts.delete(userId)) { q('DELETE FROM ny_drafts WHERE user_id=$1', [userId]).catch(() => {}); }
  }

  /** /start ny<id>: someone opened a friend's link (or their own). */
  async function startWrite(chat, writer, ownerId, l) {
    const t = tx(l);
    if (ownerId === writer.id) { await setDraft(writer.id, writer.id); return say(chat, t.writeSelf); }
    const o = (await q('SELECT first_name FROM users WHERE id=$1', [ownerId])).rows[0];
    if (!o) { return say(chat, t.nobody); }
    await setDraft(writer.id, ownerId);
    log({ id: writer.id }, 'ny_write_open', null, { to: ownerId });
    return say(chat, t.write(escH(o.first_name)));
  }

  const fail = (code, status = 400) => { const e = new Error(code); e.code = code; e.status = status; return e; };
  /** One letter into a box (from the bot or the app). writer: { id, first_name }. Tells the box owner on 1, 2, 3, 5, 10... */
  async function write(writer, to, text) {
    text = String(text || '').trim();
    if (!text) { throw fail('empty'); }
    if (text.length > MAX_LEN) { throw fail('long'); }
    const owner = (await q('SELECT first_name, lang FROM users WHERE id=$1', [to])).rows[0];
    if (!owner) { throw fail('nobody', 404); }
    const lim = (await q(`SELECT count(*) FILTER (WHERE to_id=$2)::int AS here, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS day
                          FROM ny_letters WHERE from_id=$1`, [writer.id, to])).rows[0];
    if (lim.here >= PER_FRIEND) { throw fail('enough', 429); }
    if (lim.day >= PER_DAY) { throw fail('daily', 429); }
    const from = String(writer.first_name || writer.name || 'Do\'st').slice(0, 40);
    await q('INSERT INTO ny_letters (to_id, from_id, from_name, text) VALUES ($1,$2,$3,$4)', [to, writer.id, from, text]);
    const self = Number(to) === Number(writer.id);
    log({ id: writer.id }, 'ny_letter', null, { to, self, len: text.length });
    const n = await count(to);
    if (!self && TELL_AT.has(n) && Number(to) > 0) {
      const ot = tx(owner.lang);
      if (isOpen()) { await say(to, ot.boxOpen(n), [[{ text: ot.open, callback_data: 'nl:o:0' }]]).catch(() => {}); }
      else { await say(to, ot.got(n), [[appBtn(owner.lang)], [shareBtn(to, owner.lang, ot.more)]]).catch(() => {}); }
    }
    return { ok: true, self, owner: owner.first_name };
  }
  /** Your box for the app: before New Year only how many and when (never who or what), after it everything. */
  async function box(userId) {
    const open = isOpen();
    const rows = (await q('SELECT from_id, from_name, text, created_at FROM ny_letters WHERE to_id=$1 ORDER BY id', [userId])).rows;
    if (open && rows.length) { q('UPDATE ny_letters SET opened_at=now() WHERE to_id=$1 AND opened_at IS NULL', [userId]).catch(() => {}); }
    return { open, at: new Date(nyAt).toISOString(), now: new Date(now()).toISOString(), n: rows.length, link: link(userId),
      list: rows.map((r) => (open ? { name: r.from_name, text: r.text, self: Number(r.from_id) === Number(userId), at: r.created_at }
        : { self: Number(r.from_id) === Number(userId), at: r.created_at })) };
  }

  /** A private message: the letter, if they are writing one. Returns true when it was used. */
  async function onText(msg) {
    const d = drafts.get(msg.from.id);
    if (!d) { return false; }
    if (now() - d.at > DRAFT_MS) { cancel(msg.from.id); return false; }
    const text = String(msg.text || '').trim();
    if (!text || /^\//.test(text)) { return false; }
    const l = await langOf(msg.from.id), t = tx(l);
    let r;
    try { r = await write(msg.from, d.to, text); } catch (e) {
      if (e.code === 'long') { await say(msg.chat.id, t.tooLong); return true; }
      cancel(msg.from.id);
      await say(msg.chat.id, e.code === 'enough' ? t.enough : e.code === 'daily' ? t.daily : t.nobody);
      return true;
    }
    cancel(msg.from.id);
    if (r.self) { await say(msg.chat.id, t.sentSelf); return true; }
    await say(msg.chat.id, t.sent(escH(r.owner)), [[{ text: t.mine, callback_data: 'nl:box' }]]);
    return true;
  }

  /** Letter i of the box, edited into the same message as they tap through. */
  async function openLetter(cb, i) {
    const uid = cb.from.id, l = await langOf(uid), t = tx(l);
    const chat = cb.message ? cb.message.chat.id : uid, mid = cb.message ? cb.message.message_id : null;
    const all = (await q('SELECT id, from_id, from_name, text FROM ny_letters WHERE to_id=$1 ORDER BY id', [uid])).rows;
    if (!all.length) { return showBox(chat, uid, l); }
    if (i >= all.length) {
      const rows = [[{ text: t.tree, web_app: { url: `${appUrl}/` } }], [shareBtn(uid, l)]];
      return tg.call('editMessageText', { chat_id: chat, message_id: mid, text: t.end, reply_markup: { inline_keyboard: rows } });
    }
    const x = all[i];
    const from = Number(x.from_id) === uid ? t.fromSelf : escH(x.from_name);
    const body = { chat_id: chat, text: t.letter(i + 1, all.length, escH(x.text), from), parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: i + 1 < all.length ? t.next : '🎄', callback_data: 'nl:o:' + (i + 1) }]] } };
    if (i === 0) { q('UPDATE ny_letters SET opened_at=now() WHERE to_id=$1 AND opened_at IS NULL', [uid]).catch(() => {}); log({ id: uid }, 'ny_open', null, { n: all.length }); }
    const r = mid ? await tg.call('editMessageText', Object.assign({ message_id: mid }, body)) : { ok: false };
    if (!r.ok) { await tg.call('sendMessage', body); }
  }

  async function onCallback(cb) {
    const d = cb.data || '';
    if (!/^nl:/.test(d)) { return false; }
    await tg.call('answerCallbackQuery', { callback_query_id: cb.id });
    const uid = cb.from.id, chat = cb.message ? cb.message.chat.id : uid;
    if (d === 'nl:box') { cancel(uid); await showBox(chat, uid, await langOf(uid)); return true; }
    if (d === 'nl:self') { await setDraft(uid, uid); await say(chat, tx(await langOf(uid)).writeSelf); return true; }
    const o = /^nl:o:(\d{1,4})$/.exec(d);
    if (o) {
      if (!isOpen() && !(cb.preview && adminIds.has(String(uid)))) { await showBox(chat, uid, await langOf(uid)); return true; }
      await openLetter(cb, Number(o[1]));
    }
    return true;
  }

  /** New Year's midnight: every box with letters hears "it's open", a few a second, picked up again after a restart. */
  async function tick() {
    if (!isOpen() || !push.on || push.done || pushing || !ready()) { return; }
    pushing = true;
    try {
      for (;;) {
        const batch = (await q(`SELECT l.to_id, count(*)::int AS n, u.lang FROM ny_letters l JOIN users u ON u.id=l.to_id
                                WHERE l.to_id > $1 AND u.can_notify GROUP BY l.to_id, u.lang ORDER BY l.to_id LIMIT 200`, [push.last])).rows;
        if (!batch.length) { push.done = true; await savePush(); break; }
        for (let k = 0; k < batch.length; k += rate) {
          if (!push.on) { return; }
          const wave = batch.slice(k, k + rate), t0 = now();
          const res = await Promise.all(wave.map((b) => { const t = tx(b.lang); return say(Number(b.to_id), t.boxOpen(b.n), [[{ text: t.open, callback_data: 'nl:o:0' }]]).catch(() => ({ ok: false })); }));
          res.forEach((r) => { if (r && r.ok) { push.sent++; } else { push.fail++; } });
          push.last = Number(wave[wave.length - 1].to_id);
          await savePush();
          const wait = 1000 - (now() - t0);
          if (wait > 0) { await new Promise((r) => setTimeout(r, wait)); }
        }
      }
      for (const a of adminIds) { tg.call('sendMessage', { chat_id: a, text: `🎆 New Year letters: told ${push.sent} boxes they are open${push.fail ? ` · ${push.fail} could not be reached` : ''}.` }).catch(() => {}); }
    } finally { pushing = false; }
  }

  /** /letters for admins: the numbers, the midnight message on or off, and a preview of opening a box. */
  async function command(msg) {
    const arg = String(msg.text || '').replace(/^\/letters(@\w+)?\s*/, '').trim().toLowerCase();
    if (arg === 'on' || arg === 'off') { push.on = arg === 'on'; await savePush(); }
    if (arg === 'test') {
      // what opening looks like, with your own letters (or a sample), whatever the date
      const n = await count(msg.from.id);
      if (!n) { await q('INSERT INTO ny_letters (to_id, from_id, from_name, text) VALUES ($1,$1,$2,$3)', [msg.from.id, msg.from.first_name || 'Admin', 'Test letter to myself ✨']); }
      const t = tx(await langOf(msg.from.id));
      return say(msg.chat.id, t.boxOpen(n || 1), [[{ text: t.open, callback_data: 'nl:o:0' }]]).then(() => { previewers.add(msg.from.id); });
    }
    const s = (await q(`SELECT count(*)::int AS letters, count(DISTINCT to_id)::int AS boxes, count(DISTINCT from_id)::int AS writers,
        count(*) FILTER (WHERE from_id = to_id)::int AS self, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS day,
        count(*) FILTER (WHERE opened_at IS NOT NULL)::int AS opened FROM ny_letters`)).rows[0];
    const when = new Date(nyAt + 5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
    return tg.call('sendMessage', { chat_id: msg.chat.id, parse_mode: 'HTML', text: [
      '💌 <b>New Year letters</b>',
      `${s.letters} letters in ${s.boxes} boxes, from ${s.writers} people${s.self ? ` (${s.self} to themselves)` : ''} · ${s.day} in the last 24h`,
      isOpen() ? `Open since ${when} Tashkent · ${s.opened} letters read · midnight message: ${push.done ? `sent to ${push.sent} boxes` : push.on ? `sending (${push.sent} so far)` : 'off'}`
        : `Opens ${when} Tashkent (in ${left('en')}). At that moment every box owner gets "your box is open": ${push.on ? 'on' : 'OFF'}`,
      '',
      '/letters test · see opening a box yourself, now',
      '/letters off · no midnight message (/letters on)'
    ].join('\n') });
  }
  const previewers = new Set(); // admins who ran /letters test may open their box before New Year
  const onCallbackOuter = (cb) => onCallback(Object.assign({}, cb, { preview: previewers.has(cb.from && cb.from.id) }));

  return { start, button, onText, onCallback: onCallbackOuter, startWrite, cancel, command, showBox, tick, link, isOpen, write, box, count, nyAt: () => nyAt, TX };
}

module.exports = { create, NY_AT, TX };
