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
// Clues: a sealed letter would be one more 🔒 in a list of twenty identical ones. So each letter (when its writer was told,
// see peek in ny_letters) shows the first letter of the writer's name, its emojis and, from the day it was written, one
// word. More words open at midnight Tashkent, spread evenly until 31 December (a word a day ran out
// within 4 days and then nothing changed for 3 weeks); each letter has its own rhythm, so a box with several letters
// has news most days. Never more than a quarter of the letter. The rest stays a scribble of the same length. Only the
// box owner sees clues, and the words that are not open never leave the server.
// ── safety (Dec 2026): many writers and readers are children ──
// A letter with swearing (Uzbek, Russian, English; Latin and Cyrillic) is not sent: the writer is asked to rewrite it.
// Words are matched from their start ("сука", "сучка") so ordinary words that merely contain the letters
// ("корабля", "страхует") pass. Look-alike tricks are undone first: 0→o, @→a, 3→e, repeated letters, ʻ/’ → '.
// The box owner can hide a letter or report it (hidden too, and the admins are told); after 3 reported letters a
// writer can't write letters any more.
const RUDE_START = [
  // Uzbek (Latin and Cyrillic)
  'jalab', 'qanjiq', 'qonjiq', 'siktir', 'sikay', 'sikam', 'sikaman', 'sikib', 'sikdim', 'sikish', 'sikvor', "qo'taq", 'qotaq', 'kotak',
  'dalbayob', 'dalbayop', 'dolboyob', 'dalbayeb', 'itvachcha', 'amingni', 'amingga', 'pidaraz', 'pidaras', 'pidor', 'gandon',
  'жалаб', 'қанжиқ', 'канжик', 'сиктир', 'сикай', 'сикаман', 'сикиб', 'қўтақ', 'кутак', 'далбаёб', 'итвачча',
  // Russian (and the same written in Latin letters)
  'хуй', 'хуе', 'хуё', 'хуя', 'хуи', 'нахуй', 'нахуя', 'похуй', 'пизд', 'распизд', 'ебан', 'ебат', 'ебал', 'ебл', 'ёб', 'уеб', 'уёб', 'выеб', 'заеб', 'заёб',
  'отъеб', 'долбоеб', 'долбоёб', 'бля', 'сука', 'суки', 'суке', 'сучк', 'сучар', 'мудак', 'мудил', 'пидор', 'пидар', 'педик', 'гандон', 'гондон',
  'шлюх', 'залуп', 'дерьм', 'говн', 'чмошн', 'blyat', 'blyad', 'blya', 'suka', 'pizd', 'ebat', 'yeban', 'eban', 'naxuy', 'nahuy', 'nahui', 'xuyesos',
  // English
  'fuck', 'fuk', 'motherf', 'shit', 'bitch', 'cunt', 'asshole', 'bastard', 'slut', 'whore', 'nigg', 'faggot'
];
const RUDE_WORD = new Set(['чмо', 'dick', 'dicks', 'xuy', 'huy', 'xui', 'хер', 'sik', 'сик']);
const LEET = { '0': 'o', '@': 'a', '$': 's', '3': 'e', '1': 'i', '4': 'a', '6': 'b' };
/** True when the text has a swear word in it. */
function rude(text) {
  const t = String(text || '').normalize('NFKC').toLowerCase()
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[0@$3146]/g, (c) => LEET[c])
    .replace(/(\p{L})\1{2,}/gu, '$1'); // "suuuka" → "suka"
  for (const w of t.split(/[^\p{L}']+/u)) {
    if (!w) { continue; }
    const v = w.replace(/^'+|'+$/g, '');
    if (RUDE_WORD.has(v) || RUDE_START.some((r) => v.startsWith(r))) { return true; }
  }
  return false;
}
const REPORTS_MAX = 3;     // reported letters after which a writer can't write any more

const TZ_MS = 5 * 3600000;
const dayNo = (ms) => Math.floor((ms + TZ_MS) / 86400000);
const PIC = /\p{Extended_Pictographic}/u, LETTER = /\p{L}/u;
const MAX_TOKENS = 60;
function hash(a, b) { let h = 2166136261 ^ a; h = Math.imul(h ^ b, 16777619); h ^= h >>> 13; h = Math.imul(h, 2246822507); return (h ^ (h >>> 16)) >>> 0; }
/** "A•••••": the writer's first letter, the rest as dots (2 to 7 of them). */
function initial(name) {
  const c = [...String(name || '').trim()].filter((ch) => LETTER.test(ch));
  return c.length ? c[0].toUpperCase() + '•'.repeat(Math.min(7, Math.max(2, c.length - 1))) : '?••';
}
/** What the box owner may see of letter `id` today: words open (strings), emojis, and the length of every other word.
 *  { t: [..tokens: string = shown, number = hidden word of that length], open, max, words, more } */
const LAST_DAY = dayNo(NY_AT) - 1;                        // 31 December: the last word opens
const DRIP_FROM = dayNo(Date.parse('2026-12-05T12:00:00Z')); // until this day it was a word a day: never close what was open
/** How many words of a letter are open on day `d`: 1 on the day it was written, `max` on 31 December, evenly in between,
 *  shifted per letter (phase) so different letters open their words on different days. */
function openOn(d, c, max, phase) {
  const span = Math.max(1, LAST_DAY - c), done = Math.max(0, Math.min(span, d - c));
  const spread = 1 + Math.floor((done * (max - 1) + phase % span) / span);
  const before = 1 + Math.max(0, Math.min(d, DRIP_FROM) - c);
  return Math.min(max, Math.max(spread, before));
}
function peekOf(id, text, createdMs, nowMs) {
  const toks = String(text || '').split(/\s+/).filter(Boolean);
  const cand = [];
  toks.forEach((w, i) => { const core = w.replace(/[^\p{L}'ʻʼ‘’`-]/gu, ''); if (core.length >= 3 && !/\d/.test(w)) { cand.push(i); } });
  const max = Math.max(1, Math.floor(cand.length / 4));
  const d = dayNo(nowMs), c = dayNo(createdMs), phase = hash(id, 7);
  const open = Math.min(cand.length, openOn(d, c, max, phase));
  let next = null; // days until the next word, for "next word in 3 days"
  if (open < Math.min(cand.length, max)) { for (let k = 1; k <= 40; k++) { if (openOn(d + k, c, max, phase) > open) { next = k; break; } } }
  cand.sort((a, b) => hash(id, a) - hash(id, b));
  const shown = new Set(cand.slice(0, open));
  const t = toks.slice(0, MAX_TOKENS).map((w, i) => (shown.has(i) || (PIC.test(w) && !LETTER.test(w) && !/\d/.test(w)) ? w : Math.min(14, [...w].length)));
  return { t, open, max, next, words: toks.length, more: toks.length > MAX_TOKENS };
}
/** The same clue as one line of text for the bot: hidden words as ▒▒▒, a dozen tokens around the first open word. */
function peekLine(p) {
  const w = p.t.findIndex((x) => typeof x === 'string' && LETTER.test(x));
  const from = Math.max(0, Math.min(w - 4, p.t.length - 12));
  const t = p.t.slice(from, from + 12).map((x) => (typeof x === 'number' ? '▒'.repeat(Math.min(5, Math.max(2, Math.round(x / 2)))) : escH(x)));
  return (from > 0 ? '… ' : '') + t.join(' ') + (from + 12 < p.t.length || p.more ? ' …' : '');
}

const dat = (n) => { const l = String(n).slice(-1).toLowerCase(); return n + (l === 'k' ? 'ka' : l === 'q' ? 'qa' : 'ga'); };
const escH = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const TX = {
  uz: {
    btn: '💌 Yangi yil maktublari',
    box: (n, left) => `💌 <b>Yangi yil qutisi</b>\n\nDo'stlaring senga maktub yozadi, hammasi qutingga tushadi. 1-yanvar 00:00 da ochiladi 🔒 Ungacha faqat ishoralar: kim yozgani bosh harfi va vaqti-vaqti bilan bittadan so'z 👀\n\n📬 Qutingda: <b>${n}</b> ta maktub\n⏳ Ochilishiga: ${left}\n\nHavolangni do'stlaringga yubor 👇`,
    boxOpen: (n) => `🎆 <b>Yangi yil muborak!</b>\n\n📬 Qutingda <b>${n}</b> ta maktub. Ochish vaqti keldi 👇`,
    boxEmpty: '🎆 <b>Yangi yil muborak!</b>\n\nQuting hali bo\'sh. Havolangni yubor, do\'stlaring yozsin 💌',
    share: '📤 Do\'stlarga yuborish', app: '📬 Qutimni ochish', shareText: 'Menga Yangi yil maktubi yoz 💌 1-yanvarda ochaman ;)', self: '✍️ O\'zimga maktub yozish', open: '📬 Ochish',
    write: (o) => `💌 <b>${dat(o)}</b> Yangi yil maktubi yoz.\n\nU 1-yanvar 00:00 da ochadi 🔒 Isming maktub tagida chiqadi.\n👀 Ungacha u faqat ishora ko'radi: ismingning bosh harfi va Yangi yilgacha bittadan ochiladigan bir nechta so'z.\n\nMaktubingni shu yerga yoz (${MAX_LEN} belgigacha) 👇`,
    writeSelf: `✍️ <b>Kelgusi yildagi o'zingga maktub</b>\n\nNima orzu qilyapsan? Nimani eslab qolmoqchisan? 1-yanvarda ochasan ;)\n\nShu yerga yoz (${MAX_LEN} belgigacha) 👇`,
    sent: (o) => `✅ Maktubing <b>${o}</b>ning qutisiga tushdi! 🎄\n1-yanvarda ochadi.`, sentSelf: '✅ Maktubing qutingda. 1-yanvarda ochasan 🎄',
    mine: '📬 Menga ham maktub yozishsin', noPeek: '🙈 Ishorasiz yozaman', noPeekOk: '🙈 Ishorasiz: 1-yanvargacha hech narsa ko\'rinmaydi. Yozaver 👇',
    got: (n, c) => `📬 Qutingga yangi maktub tushdi! Endi <b>${n}</b> ta 💌\n` + (c ? `\n👀 Ishora: <b>${c.who}</b> · ${c.line}\n\nYangi yilgacha yana bir nechta so'z ochiladi. Hammasi 1-yanvarda 🔒` : 'Kimdan va nima deb yozilgani 1-yanvarda ochiladi 🔒'), more: '📤 Ko\'proq maktub yig\'ish',
    tooLong: `Juda uzun 🙂 ${MAX_LEN} belgigacha yoz.`, enough: 'Bu qutiga yetarlicha yozding ;) 1-yanvarni kut 🎄', daily: 'Bugunga yetarli. Ertaga yana yozasan ;)',
    nobody: 'Bu havola eskirgan 🤷', notText: 'Maktubni matn qilib yoz ✍️',
    nudge: (n, l) => `👀 <b>${n} kishi</b> qutingni ochdi, lekin hali maktub yozmadi.\n\nHavolangni yana bir bor yubor, eslatib qo'y ;) 1-yanvargacha ${l} qoldi`,
    letter: (i, n, text, from) => `💌 <b>${i}/${n}</b>\n\n${text}\n\n✍️ <i>${from}</i>`, fromSelf: 'o\'zingdan, bir oy oldin', next: '➡️ Keyingisi', end: '🎄 Hammasi shu! Do\'stlaringga rahmat aytib qo\'y ;)', tree: '🎄 Archamni ochish',
    left: (d, h) => (d ? `${d} kun ` : '') + `${h} soat`
  },
  ru: {
    btn: '💌 Новогодние письма',
    box: (n, left) => `💌 <b>Новогодняя коробка</b>\n\nДрузья пишут тебе письма, и все они падают в твою коробку. Откроются 1 января в 00:00 🔒 До этого только подсказки: первая буква имени и время от времени по слову 👀\n\n📬 В коробке: <b>${n}</b>\n⏳ До открытия: ${left}\n\nОтправь свою ссылку друзьям 👇`,
    boxOpen: (n) => `🎆 <b>С Новым годом!</b>\n\n📬 Писем в коробке: <b>${n}</b>. Пора открывать 👇`,
    boxEmpty: '🎆 <b>С Новым годом!</b>\n\nКоробка пока пустая. Отправь ссылку, пусть друзья напишут 💌',
    share: '📤 Отправить друзьям', app: '📬 Открыть мою коробку', shareText: 'Напиши мне новогоднее письмо 💌 открою 1 января ;)', self: '✍️ Написать письмо себе', open: '📬 Открыть',
    write: (o) => `💌 Напиши новогоднее письмо: <b>${o}</b>.\n\nОткроется 1 января в 00:00 🔒 Под письмом будет твоё имя.\n👀 До этого видны только подсказки: первая буква твоего имени и несколько слов, по одному до Нового года.\n\nПиши прямо сюда (до ${MAX_LEN} символов) 👇`,
    writeSelf: `✍️ <b>Письмо себе в новом году</b>\n\nО чём мечтаешь? Что хочешь запомнить? Откроешь 1 января ;)\n\nПиши сюда (до ${MAX_LEN} символов) 👇`,
    sent: (o) => `✅ Письмо в коробке: <b>${o}</b>! 🎄\nОткроется 1 января.`, sentSelf: '✅ Письмо в твоей коробке. Откроешь 1 января 🎄',
    mine: '📬 Хочу тоже получать письма', noPeek: '🙈 Без подсказок', noPeekOk: '🙈 Без подсказок: до 1 января ничего не видно. Пиши 👇',
    got: (n, c) => `📬 В твою коробку упало новое письмо! Теперь их <b>${n}</b> 💌\n` + (c ? `\n👀 Подсказка: <b>${c.who}</b> · ${c.line}\n\nДо Нового года откроется ещё несколько слов. Целиком 1 января 🔒` : 'От кого и что внутри, узнаешь 1 января 🔒'), more: '📤 Собрать больше писем',
    tooLong: `Слишком длинно 🙂 до ${MAX_LEN} символов.`, enough: 'Ты уже достаточно написал(а) в эту коробку ;) Жди 1 января 🎄', daily: 'На сегодня хватит. Завтра снова ;)',
    nobody: 'Эта ссылка устарела 🤷', notText: 'Напиши письмо текстом ✍️',
    nudge: (n, l) => `👀 <b>${n}</b> чел. открыли твою коробку, но ещё не написали.\n\nОтправь ссылку ещё раз, напомни им ;) До 1 января: ${l}`,
    letter: (i, n, text, from) => `💌 <b>${i}/${n}</b>\n\n${text}\n\n✍️ <i>${from}</i>`, fromSelf: 'от тебя, месяц назад', next: '➡️ Следующее', end: '🎄 Вот и всё! Скажи друзьям спасибо ;)', tree: '🎄 Открыть мою ёлку',
    left: (d, h) => (d ? `${d} дн. ` : '') + `${h} ч.`
  },
  en: {
    btn: '💌 New Year letters',
    box: (n, left) => `💌 <b>Your New Year box</b>\n\nfriends write you letters and they all drop into your box. they open on 1 January 00:00 🔒 until then only clues: the writer's first letter and a word every few days 👀\n\n📬 In your box: <b>${n}</b>\n⏳ Opens in: ${left}\n\nsend your link to friends 👇`,
    boxOpen: (n) => `🎆 <b>Happy New Year!</b>\n\n📬 <b>${n}</b> letters in your box. time to open them 👇`,
    boxEmpty: '🎆 <b>Happy New Year!</b>\n\nyour box is still empty. send your link so friends can write 💌',
    share: '📤 Send to friends', app: '📬 Open my box', shareText: 'write me a New Year letter 💌 I open it on 1 January ;)', self: '✍️ Write a letter to myself', open: '📬 Open',
    write: (o) => `💌 Write a New Year letter to <b>${o}</b>.\n\nit opens on 1 January at 00:00 🔒 your name shows under it.\n👀 until then they only see clues: your first letter and a few words, one by one until New Year.\n\nwrite it right here (up to ${MAX_LEN} characters) 👇`,
    writeSelf: `✍️ <b>A letter to yourself next year</b>\n\nwhat are you dreaming of? what do you want to remember? you open it on 1 January ;)\n\nwrite it here (up to ${MAX_LEN} characters) 👇`,
    sent: (o) => `✅ Your letter is in <b>${o}</b>'s box! 🎄\nit opens on 1 January.`, sentSelf: '✅ Your letter is in your box. you open it on 1 January 🎄',
    mine: '📬 I want letters too', noPeek: '🙈 No clues', noPeekOk: '🙈 No clues: nothing shows before 1 January. write away 👇',
    got: (n, c) => `📬 A new letter dropped into your box! <b>${n}</b> now 💌\n` + (c ? `\n👀 Clue: <b>${c.who}</b> · ${c.line}\n\na few more words open before New Year. all of it on 1 January 🔒` : 'who wrote what opens on 1 January 🔒'), more: '📤 Collect more letters',
    tooLong: `too long 🙂 up to ${MAX_LEN} characters.`, enough: 'you\'ve written enough into this box ;) wait for 1 January 🎄', daily: 'that\'s enough for today. more tomorrow ;)',
    nobody: 'this link is old 🤷', notText: 'write the letter as text ✍️',
    nudge: (n, l) => `👀 <b>${n} people</b> opened your box but haven't written yet.\n\nsend your link again, remind them ;) ${l} until 1 January`,
    letter: (i, n, text, from) => `💌 <b>${i}/${n}</b>\n\n${text}\n\n✍️ <i>${from}</i>`, fromSelf: 'from you, a month ago', next: '➡️ Next', end: '🎄 That\'s all! say thanks to your friends ;)', tree: '🎄 Open my tree',
    left: (d, h) => (d ? `${d}d ` : '') + `${h}h`
  }
};
// safety (Dec 2026): a letter with swearing, a writer whose letters were reported, and the report button
Object.assign(TX.uz, { rude: 'Bu maktubda qo\'pol so\'z bor 🙅 Maktublarni bolalar ham o\'qiydi. Boshqacha yozib, qayta yubor 👇',
  blocked: 'Maktublaringdan shikoyat tushgani uchun endi maktub yoza olmaysan.', reportBtn: '🚩 Shikoyat qilish', reported: 'Rahmat. Maktub qutingdan olindi, biz ko\'rib chiqamiz.' });
Object.assign(TX.ru, { rude: 'В письме грубое слово 🙅 Письма читают и дети. Напиши по-другому и отправь ещё раз 👇',
  blocked: 'На твои письма пожаловались, поэтому писать письма ты больше не можешь.', reportBtn: '🚩 Пожаловаться', reported: 'Спасибо. Письмо убрано из коробки, мы посмотрим.' });
Object.assign(TX.en, { rude: 'This letter has a rude word in it 🙅 Kids read these letters too. Write it another way and send it again 👇',
  blocked: 'Your letters were reported, so you can\'t write letters any more.', reportBtn: '🚩 Report', reported: 'Thanks. The letter is out of your box, and we\'ll look at it.' });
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
  const count = async (id) => (await q('SELECT count(*)::int AS n FROM ny_letters WHERE to_id=$1 AND hidden_at IS NULL', [id])).rows[0].n;

  async function start() {
    const r = await q("SELECT key, value FROM settings WHERE key='ny_push'");
    if (r.rows[0]) { try { push = Object.assign(push, JSON.parse(r.rows[0].value)); } catch (e) { /* defaults */ } }
    for (const d of (await q("SELECT user_id, to_id, at, peek FROM ny_drafts WHERE at > now() - interval '1 hour'")).rows) {
      drafts.set(Number(d.user_id), { to: Number(d.to_id), at: Date.parse(d.at), peek: d.peek !== false });
    }
    const t = setInterval(() => { tick().catch((e) => console.warn('[letters]', e.message)); }, 30000);
    if (t.unref) { t.unref(); }
    const n2 = setInterval(() => { nudge().catch((e) => console.warn('[letters] nudge', e.message)); }, 10 * 60000);
    if (n2.unref) { n2.unref(); }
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
    drafts.set(userId, { to, at: now(), peek: true });
    await q('INSERT INTO ny_drafts (user_id, to_id, peek) VALUES ($1,$2,true) ON CONFLICT (user_id) DO UPDATE SET to_id=EXCLUDED.to_id, at=now(), peek=true', [userId, to]);
  }
  function cancel(userId) {
    if (drafts.delete(userId)) { q('DELETE FROM ny_drafts WHERE user_id=$1', [userId]).catch(() => {}); }
  }

  /** Someone opened a friend's box to write (bot link or app): kept once per pair, for the "opened but didn't write" nudge. */
  function visit(visitorId, ownerId) {
    if (!visitorId || !ownerId || Number(visitorId) === Number(ownerId) || isOpen()) { return; }
    q('INSERT INTO ny_visits (to_id, from_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [ownerId, visitorId]).catch(() => {});
  }

  /** /start ny<id>: someone opened a friend's link (or their own). */
  async function startWrite(chat, writer, ownerId, l) {
    const t = tx(l);
    if (ownerId === writer.id) { await setDraft(writer.id, writer.id); return say(chat, t.writeSelf); }
    const o = (await q('SELECT first_name FROM users WHERE id=$1', [ownerId])).rows[0];
    if (!o) { return say(chat, t.nobody); }
    visit(writer.id, ownerId);
    await setDraft(writer.id, ownerId);
    log({ id: writer.id }, 'ny_write_open', null, { to: ownerId });
    return say(chat, t.write(escH(o.first_name)));
  }

  const fail = (code, status = 400) => { const e = new Error(code); e.code = code; e.status = status; return e; };
  /** One letter into a box (from the bot or the app). writer: { id, first_name }. Tells the box owner on 1, 2, 3, 5, 10... */
  async function write(writer, to, text, opts) {
    text = String(text || '').trim();
    if (!text) { throw fail('empty'); }
    if (text.length > MAX_LEN) { throw fail('long'); }
    if (rude(text)) { log({ id: writer.id }, 'ny_rude', null, { to }); throw fail('rude'); }
    const owner = (await q('SELECT first_name, lang FROM users WHERE id=$1', [to])).rows[0];
    if (!owner) { throw fail('nobody', 404); }
    const lim = (await q(`SELECT count(*) FILTER (WHERE to_id=$2)::int AS here, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS day,
                                 count(*) FILTER (WHERE reported_at IS NOT NULL)::int AS reported
                          FROM ny_letters WHERE from_id=$1`, [writer.id, to])).rows[0];
    if (lim.reported >= REPORTS_MAX) { throw fail('blocked', 403); }
    if (lim.here >= PER_FRIEND) { throw fail('enough', 429); }
    if (lim.day >= PER_DAY) { throw fail('daily', 429); }
    const from = String(writer.first_name || writer.name || 'Do\'st').slice(0, 40);
    const self = Number(to) === Number(writer.id);
    const peek = !self && !(opts && opts.peek === false); // the writer was told about clues and didn't say no
    const id = (await q('INSERT INTO ny_letters (to_id, from_id, from_name, text, peek) VALUES ($1,$2,$3,$4,$5) RETURNING id', [to, writer.id, from, text, peek])).rows[0].id;
    log({ id: writer.id }, 'ny_letter', null, { to, self, len: text.length, peek });
    const n = await count(to);
    if (!self && TELL_AT.has(n) && Number(to) > 0) {
      const ot = tx(owner.lang);
      const clue = peek ? { who: escH(initial(from)), line: peekLine(peekOf(id, text, now(), now())) } : null;
      if (isOpen()) { await say(to, ot.boxOpen(n), [[{ text: ot.open, callback_data: 'nl:o:0' }]]).catch(() => {}); }
      else { await say(to, ot.got(n, clue), [[appBtn(owner.lang)], [shareBtn(to, owner.lang, ot.more)]]).catch(() => {}); }
    }
    return { ok: true, self, owner: owner.first_name };
  }
  /** Your box for the app: before New Year only how many and when (never who or what), after it everything. */
  async function box(userId) {
    const open = isOpen();
    const rows = (await q('SELECT id, from_id, from_name, text, created_at, peek FROM ny_letters WHERE to_id=$1 AND hidden_at IS NULL ORDER BY id', [userId])).rows;
    if (open && rows.length) { q('UPDATE ny_letters SET opened_at=now() WHERE to_id=$1 AND opened_at IS NULL', [userId]).catch(() => {}); }
    const t = now();
    // before midnight: who and what never leave the server, only the clues (peekOf) of letters whose writer agreed to them
    const sealed = (r) => {
      const self = Number(r.from_id) === Number(userId);
      if (self || !r.peek) { return { id: r.id, self, at: r.created_at }; }
      return { id: r.id, self, at: r.created_at, who: initial(r.from_name), peek: peekOf(r.id, r.text, Date.parse(r.created_at), t) };
    };
    return { open, at: new Date(nyAt).toISOString(), now: new Date(t).toISOString(), n: rows.length, link: link(userId),
      list: rows.map((r) => (open ? { id: r.id, name: r.from_name, text: r.text, self: Number(r.from_id) === Number(userId), at: r.created_at } : sealed(r))) };
  }

  /** The box owner takes a letter out of their box (it stays in the database). */
  async function hide(userId, id) {
    const r = await q('UPDATE ny_letters SET hidden_at=now() WHERE id=$1 AND to_id=$2 AND hidden_at IS NULL RETURNING id', [id, userId]);
    if (!r.rows[0]) { throw fail('nobody', 404); }
    log({ id: userId }, 'ny_hide', null, { id });
    return { ok: true };
  }
  /** The box owner reports a letter: it leaves the box and the admins see it, with who wrote it. */
  async function report(userId, id) {
    const r = (await q(`UPDATE ny_letters SET hidden_at=COALESCE(hidden_at, now()), reported_at=now()
                        WHERE id=$1 AND to_id=$2 AND from_id<>$2 AND reported_at IS NULL RETURNING from_id, from_name, text`, [id, userId])).rows[0];
    if (!r) { throw fail('nobody', 404); }
    log({ id: userId }, 'ny_report', null, { id, from: Number(r.from_id) });
    const n = (await q('SELECT count(*)::int AS n FROM ny_letters WHERE from_id=$1 AND reported_at IS NOT NULL', [r.from_id])).rows[0].n;
    const text = `🚩 <b>Letter reported</b> #${id}\nTo: <code>${userId}</code> · From: ${escH(r.from_name)} <code>${r.from_id}</code>` +
      (n >= REPORTS_MAX ? ` · <b>${n} reports: can't write letters any more</b>` : ` · ${n} report(s)`) + `\n\n${escH(String(r.text).slice(0, 600))}`;
    for (const a of adminIds) { tg.call('sendMessage', { chat_id: Number(a), text, parse_mode: 'HTML' }).catch(() => {}); }
    return { ok: true };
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
    try { r = await write(msg.from, d.to, text, { peek: d.peek !== false }); } catch (e) {
      if (e.code === 'long') { await say(msg.chat.id, t.tooLong); return true; }
      if (e.code === 'rude') { await say(msg.chat.id, t.rude); return true; } // the draft stays: they can write it again
      cancel(msg.from.id);
      await say(msg.chat.id, e.code === 'enough' ? t.enough : e.code === 'daily' ? t.daily : e.code === 'blocked' ? t.blocked : t.nobody);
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
    const all = (await q('SELECT id, from_id, from_name, text FROM ny_letters WHERE to_id=$1 AND hidden_at IS NULL ORDER BY id', [uid])).rows;
    if (!all.length) { return showBox(chat, uid, l); }
    if (i >= all.length) {
      const rows = [[{ text: t.tree, web_app: { url: `${appUrl}/` } }], [shareBtn(uid, l)]];
      return tg.call('editMessageText', { chat_id: chat, message_id: mid, text: t.end, reply_markup: { inline_keyboard: rows } });
    }
    const x = all[i];
    const from = Number(x.from_id) === uid ? t.fromSelf : escH(x.from_name);
    const kb = [[{ text: i + 1 < all.length ? t.next : '🎄', callback_data: 'nl:o:' + (i + 1) }]];
    if (Number(x.from_id) !== uid) { kb.push([{ text: t.reportBtn, callback_data: 'nl:r:' + x.id + ':' + i }]); }
    const body = { chat_id: chat, text: t.letter(i + 1, all.length, escH(x.text), from), parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } };;
    if (i === 0) { q('UPDATE ny_letters SET opened_at=now() WHERE to_id=$1 AND opened_at IS NULL', [uid]).catch(() => {}); log({ id: uid }, 'ny_open', null, { n: all.length }); }
    const r = mid ? await tg.call('editMessageText', Object.assign({ message_id: mid }, body)) : { ok: false };
    if (!r.ok) { await tg.call('sendMessage', body); }
  }

  async function onCallback(cb) {
    const d = cb.data || '';
    if (!/^nl:/.test(d)) { return false; }
    const uid = cb.from.id, chat = cb.message ? cb.message.chat.id : uid;
    if (d === 'nl:np') { // "no clues": the button is gone, but prompts sent with it may still be tapped
      const dr = drafts.get(uid), t = tx(await langOf(uid));
      if (dr) { dr.peek = false; await q('UPDATE ny_drafts SET peek=false WHERE user_id=$1', [uid]); }
      await tg.call('answerCallbackQuery', { callback_query_id: cb.id, text: dr ? t.noPeekOk : t.nobody, show_alert: !!dr });
      if (dr && cb.message) { tg.call('editMessageReplyMarkup', { chat_id: chat, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {}); }
      return true;
    }
    const rp = /^nl:r:(\d{1,10}):(\d{1,4})$/.exec(d);
    if (rp) { // reported from the letter itself: gone from the box, and on to the next one (which now has its place)
      const t = tx(await langOf(uid));
      const ok = await report(uid, Number(rp[1])).then(() => true, () => false);
      await tg.call('answerCallbackQuery', { callback_query_id: cb.id, text: ok ? t.reported : t.nobody, show_alert: ok });
      if (ok) { await openLetter(cb, Number(rp[2])); }
      return true;
    }
    await tg.call('answerCallbackQuery', { callback_query_id: cb.id });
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

  /** Box owners whose box was opened by 2+ people who then didn't write (an hour to make up their mind): one message,
   *  at most once a day and 5 times in all, counting only visits since the last one. Daytime only, before New Year. */
  let nudging = false;
  async function nudge() {
    const h = new Date(now() + TZ_MS).getUTCHours();
    if (isOpen() || h < 10 || h >= 21 || nudging || !ready() || push.nudge === false) { return; }
    nudging = true;
    try {
      const rows = (await q(`SELECT v.to_id, count(*)::int AS n, u.lang FROM ny_visits v
          JOIN users u ON u.id = v.to_id AND u.can_notify
          LEFT JOIN ny_nudges g ON g.user_id = v.to_id
          WHERE v.at > greatest(now() - interval '24 hours', coalesce(g.at, 'epoch'::timestamptz)) AND v.at < now() - interval '1 hour'
            AND (g.at IS NULL OR g.at < now() - interval '22 hours') AND coalesce(g.n, 0) < 5
            AND NOT EXISTS (SELECT 1 FROM ny_letters l WHERE l.to_id = v.to_id AND l.from_id = v.from_id)
          GROUP BY v.to_id, u.lang HAVING count(*) >= 2 LIMIT 400`)).rows;
      for (let k = 0; k < rows.length; k += 10) {
        const wave = rows.slice(k, k + 10), t0 = now();
        await Promise.all(wave.map(async (r) => {
          const id = Number(r.to_id), l = r.lang || 'uz', t = tx(l);
          await q('INSERT INTO ny_nudges (user_id, at, n) VALUES ($1, now(), 1) ON CONFLICT (user_id) DO UPDATE SET at = now(), n = ny_nudges.n + 1', [id]);
          const res = await say(id, t.nudge(r.n, left(l)), [[shareBtn(id, l)], [appBtn(l)]]).catch(() => null);
          log({ id }, res && res.ok ? 'ny_nudge' : 'ny_nudge_fail', null, { n: r.n });
        }));
        const wait = 1000 - (now() - t0);
        if (wait > 0) { await new Promise((res) => setTimeout(res, wait)); }
      }
      if (rows.length) { console.log(`[letters] told ${rows.length} box owners how many opened their box and didn't write`); }
    } finally { nudging = false; }
  }

  /** /letters for admins: the numbers, the midnight message on or off, and a preview of opening a box. */
  async function command(msg) {
    const arg = String(msg.text || '').replace(/^\/letters(@\w+)?\s*/, '').trim().toLowerCase();
    if (arg === 'on' || arg === 'off') { push.on = arg === 'on'; await savePush(); }
    if (arg === 'nudge on' || arg === 'nudge off') { push.nudge = arg === 'nudge on'; await savePush(); }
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
    const v = (await q(`SELECT (SELECT count(*) FROM ny_visits WHERE at > now() - interval '1 day')::int AS visits,
        (SELECT count(*) FROM ny_nudges)::int AS nudged, (SELECT coalesce(sum(n), 0) FROM ny_nudges)::int AS nudges`)).rows[0];
    const when = new Date(nyAt + 5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
    return tg.call('sendMessage', { chat_id: msg.chat.id, parse_mode: 'HTML', text: [
      '💌 <b>New Year letters</b>',
      `${s.letters} letters in ${s.boxes} boxes, from ${s.writers} people${s.self ? ` (${s.self} to themselves)` : ''} · ${s.day} in the last 24h`,
      isOpen() ? `Open since ${when} Tashkent · ${s.opened} letters read · midnight message: ${push.done ? `sent to ${push.sent} boxes` : push.on ? `sending (${push.sent} so far)` : 'off'}`
        : `Opens ${when} Tashkent (in ${left('en')}). At that moment every box owner gets "your box is open": ${push.on ? 'on' : 'OFF'}`,
      `Opened a friend's box in the last 24h: ${v.visits} · "they opened it but didn't write" sent ${v.nudges} times to ${v.nudged} owners · ${push.nudge === false ? 'OFF' : 'on'}`,
      '',
      '/letters test · see opening a box yourself, now',
      '/letters off · no midnight message (/letters on)',
      '/letters nudge off · stop the "opened but didn\'t write" messages (/letters nudge on)'
    ].join('\n') });
  }
  const previewers = new Set(); // admins who ran /letters test may open their box before New Year
  const onCallbackOuter = (cb) => onCallback(Object.assign({}, cb, { preview: previewers.has(cb.from && cb.from.id) }));

  return { start, button, onText, onCallback: onCallbackOuter, startWrite, cancel, command, showBox, tick, nudge, visit, link, isOpen, write, box, hide, report, count, nyAt: () => nyAt, TX };
}

module.exports = { create, NY_AT, TX, peekOf, initial, peekLine, rude };
