// Archa: "Where's your spot on my New Year tree?" — Telegram Mini App server + bot webhook.
// MOVING=1 while the app is moved to another server: only the database export runs (src/maintenance.js)
if (process.env.MOVING === '1') { require('./maintenance'); return; }
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const assets = require('./assets');
const { migrate, q, sideQuery, dbStats, buildIndexes, indexReady, pool, dbLag } = require('./db');
const exporter = require('./export');
const tg = require('./telegram');
const QUESTIONS = require('../public/questions.js');

const PORT = Number(process.env.PORT || 3000);
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
// short links people paste into Instagram's Link sticker (our own domain when set)
const SHARE_URL = (process.env.SHARE_URL || APP_URL).replace(/\/+$/, '');
let BOT_USERNAME = process.env.BOT_USERNAME || 'archa_bot';
const APP_SHORT_NAME = process.env.APP_SHORT_NAME || 'archa';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';
const DEV_AUTH = process.env.DEV_AUTH === '1';
// a chat the bot can post to: card pictures are uploaded there (silently, then deleted) to get a Telegram file_id
// where share pictures are uploaded (and deleted right away) to get Telegram's own copy.
// A private channel set by adding the bot to it as admin; the env var is only the fallback.
let STORAGE_CHAT_ID = process.env.STORAGE_CHAT_ID || '';
// Several private channels can share the load: Telegram lets a bot post only ~20 a minute into one chat.
let STORAGE = [];               // channel ids, in the order they were added
const storageBusy = new Map();  // channel id → time it can take posts again
let storageTurn = 0;
// Telegram ids allowed into the admin panel (comma separated)
const ADMIN_IDS = new Set(String(process.env.ADMIN_IDS || '').split(',').map((x) => x.trim()).filter(Boolean));
const PUBLIC = path.join(__dirname, '..', 'public');
// a tree has 10 to 30 questions (6 Dec: the owner picks 10, 15, 20 or types a number); 10 is the default
const Q_MIN = 10, Q_MAX = 30;
// the tree always has 10 strings of lights: a score becomes a branch. All right is the star, none is the box, and
// with 10 questions the branch is the score itself (every tree made before 6 Dec looks exactly the same)
const branchOf = (s, n) => (!n || n === 10 ? s : s >= n ? 10 : s <= 0 ? 0 : Math.min(9, Math.max(1, Math.round(s * 10 / n))));
const NAME_MAX = 24;
const WISH_MAX = 120;

// ── server-side texts (bot messages) ─────────────────────────────────────────
const T = {
  uz: {
    start: 'Yangi yil archangni bezaysan, do\'stlaringga tashlaysan.\nKim seni yaxshiroq bilsa, o\'sha tepaga chiqadi ;)\n\nDo\'stingning archa kodi bormi? Shu yerga yubor.',
    noCode: 'Bunday kodli archa topilmadi. Raqamlarni tekshirib ko\'r.',
    startFriend: (n) => `${n} seni archasiga chaqirdi.\nUni qanchalik bilasan? Ko'ramiz ;)`,
    open: '🎄 Archani ochish', play: '🎄 O\'ynash',
    joined: (n, r, s, of = 10) => s > 0 ? `${n} archangga chiqdi: ${branchOf(s, of)}-shox, ${s}/${of}. Hozir ${r}-o'rinda.` : `${n} archangga chiqa olmadi, qutida qoldi. 0/${of} ;)`,
    level: { 3: "🥈 archang <b>Kumush archa</b> bo'ldi! qor bosgandek yaltirab turibdi ;) 10 ta do'st bo'lsa, Oltin bo'ladi", 10: "🥇 archang <b>Oltin archa</b> bo'ldi! 25 ta do'st bo'lsa, Olmos bo'ladi 💎", 25: "💎 archang <b>Olmos archa</b> bo'ldi! eng zo'rlaridan birisan ;)" },
    wished: (n, w) => `💌 ${n} archangga tilak ildi:\n«${w}»`,
    replied: (n, r) => `💬 ${n} tilagingga javob yozdi:\n«${r}»`,
    replySent: 'Javobing yuborildi.', replyStored: 'Saqlandi. Do\'sting archani ochganda ko\'radi.', seeTree: (n) => `🎄 ${n}ning archasi`,
    nudge: (o, sc, of = 10) => branchOf(sc, of) >= 8 ? `${o}ni zo'r bilarkansan, ${sc}/${of} ;)\nDo'stlaring seni shunchalik biladimi? Archangni bezab, tekshirib ko'r.` : sc > 0 ? `${o}ning archasida ${branchOf(sc, of)}-shoxga chiqding ;)\nEndi o'zingnikini bezat. Ko'ramiz, seni kim yaxshiroq biladi.` : `${o}ning archasida qutida qolding 📦\nHech qisi yo'q. O'z archangni bezat, alamingni do'stlaringdan olasan ;)`,
    nudgeBtn: '🎄 Archamni bezash',
    replyBtn: '💬 Javob yozish', replyPrompt: (n) => `${n}ga javobingni yoz 👇`, replyPh: 'Javob…', replyLost: 'Qaysi tilakka javob ekanini topolmadim. Tilak ostidagi «💬 Javob yozish» tugmasini bos.',
    see: '🎄 Archamni ko\'rish',
    shareCaption: (n) => `${n}ning Yangi yil archasi 🎄\nKim meni eng yaxshi biladi? Tepaga chiqa olasanmi? ;)`,
    shareApp: 'O\'z archangni bezab, do\'stlaringni tekshirib ko\'r ;)',
    shareBtn: '🎄 Archaga chiqish', shareAppBtn: '🎄 Archa yasash',
    challenge: (o, sc, of = 10) => `${o}ning archasida ${sc}/${of} topdim.\nSen uni mendan yaxshiroq bilasanmi? ;)`
  },
  ru: {
    start: 'Наряжаешь свою ёлку и кидаешь друзьям.\nКто знает тебя лучше всех, тот и наверху ;)\n\nЕсть код ёлки друга? Пришли его сюда.',
    noCode: 'Ёлки с таким кодом нет. Проверь цифры.',
    startFriend: (n) => `${n} зовёт тебя на свою ёлку.\nНасколько хорошо ты знаешь ${n}? Посмотрим ;)`,
    open: '🎄 Открыть ёлку', play: '🎄 Играть',
    joined: (n, r, s, of = 10) => s > 0 ? `${n} теперь на твоей ёлке: ветка ${branchOf(s, of)}, ${s}/${of}. Сейчас ${r}-е место.` : `${n} не попал(а) на ёлку и остался(ась) в коробке. 0/${of} ;)`,
    level: { 3: '🥈 твоя ёлка стала <b>Серебряной</b>! блестит, как под снегом ;) 10 друзей, и будет Золотой', 10: '🥇 твоя ёлка стала <b>Золотой</b>! 25 друзей, и будет Алмазной 💎', 25: '💎 твоя ёлка стала <b>Алмазной</b>! ты среди лучших ;)' },
    wished: (n, w) => `💌 ${n} повесил(а) пожелание на твою ёлку:\n«${w}»`,
    replied: (n, r) => `💬 ${n} ответил(а) на твоё пожелание:\n«${r}»`,
    replySent: 'Ответ отправлен.', replyStored: 'Сохранено. Друг увидит, когда откроет ёлку.', seeTree: (n) => `🎄 Ёлка ${n}`,
    nudge: (o, sc, of = 10) => branchOf(sc, of) >= 8 ? `Ты отлично знаешь ${o}: ${sc}/${of} ;)\nА твои друзья знают тебя так же? Наряди свою ёлку и проверь.` : sc > 0 ? `Ты на ${branchOf(sc, of)}-й ветке ёлки ${o} ;)\nТеперь наряди свою. Посмотрим, кто знает тебя лучше.` : `Ты остался(ась) в коробке на ёлке ${o} 📦\nНичего страшного. Наряди свою и отыграйся на друзьях ;)`,
    nudgeBtn: '🎄 Нарядить свою ёлку',
    replyBtn: '💬 Ответить', replyPrompt: (n) => `Напиши ответ для ${n} 👇`, replyPh: 'Ответ…', replyLost: 'Не понял, на какое пожелание это ответ. Нажми «💬 Ответить» под пожеланием.',
    see: '🎄 Моя ёлка',
    shareCaption: (n) => `Новогодняя ёлка ${n} 🎄\nКто знает меня лучше всех? Доберёшься до верхушки? ;)`,
    shareApp: 'Наряди свою ёлку и проверь друзей ;)',
    shareBtn: '🎄 На ёлку', shareAppBtn: '🎄 Сделать ёлку',
    challenge: (o, sc, of = 10) => `Я угадал(а) ${sc}/${of} на ёлке ${o}.\nА ты знаешь ${o} лучше меня? ;)`
  },
  en: {
    start: 'you decorate your New Year tree and send it to friends.\nwhoever knows you best ends up on top ;)\n\ngot a friend\'s tree code? send it here.',
    noCode: 'no tree with that code. check the digits.',
    startFriend: (n) => `${n} invited you to their tree.\nhow well do you know them? let's see ;)`,
    open: '🎄 Open the tree', play: '🎄 Play',
    joined: (n, r, s, of = 10) => s > 0 ? `${n} is on your tree: branch ${branchOf(s, of)}, ${s}/${of}. #${r} right now.` : `${n} didn't make it onto your tree. stuck in the box, 0/${of} ;)`,
    level: { 3: "🥈 your tree is now <b>Silver</b>! sparkling like fresh snow ;) 10 friends and it turns Gold", 10: '🥇 your tree is now <b>Gold</b>! 25 friends and it turns Diamond 💎', 25: "💎 your tree is now <b>Diamond</b>! one of the very best ;)" },
    wished: (n, w) => `💌 ${n} hung a wish on your tree:\n"${w}"`,
    replied: (n, r) => `💬 ${n} replied to your wish:\n"${r}"`,
    replySent: 'reply sent.', replyStored: 'saved. your friend will see it when they open the tree.', seeTree: (n) => `🎄 ${n}'s tree`,
    nudge: (o, sc, of = 10) => branchOf(sc, of) >= 8 ? `you know ${o} really well: ${sc}/${of} ;)\ndo your friends know you this well? make your tree and find out.` : sc > 0 ? `you made it to branch ${branchOf(sc, of)} on ${o}'s tree ;)\nnow decorate your own. let's see who knows you best.` : `you ended up in the box on ${o}'s tree 📦\nno worries. make your own tree and take it out on your friends ;)`,
    nudgeBtn: '🎄 Decorate my tree',
    replyBtn: '💬 Reply', replyPrompt: (n) => `write your reply to ${n} 👇`, replyPh: 'reply…', replyLost: 'not sure which wish this is for. tap «💬 Reply» under the wish.',
    see: '🎄 My tree',
    shareCaption: (n) => `${n}'s New Year tree 🎄\nwho knows me best? can you reach the top? ;)`,
    shareApp: 'decorate your own tree and test your friends ;)',
    shareBtn: '🎄 Get on the tree', shareAppBtn: '🎄 Make a tree',
    challenge: (o, sc, of = 10) => `i got ${sc}/${of} on ${o}'s tree.\nthink you know them better? ;)`
  }
};
const L = (lang) => T[lang] || T.uz;
const langOf = (code) => (code && /^ru|^be|^kk|^ky|^tg/.test(code) ? 'ru' : code && /^uz/.test(code) ? 'uz' : code ? 'en' : 'uz');
const deepLink = (code) => `https://t.me/${BOT_USERNAME}/${APP_SHORT_NAME}` + (code ? `?startapp=${code}` : '');
// cut by characters, not UTF-16 halves: slicing through an emoji left half of it, and Telegram refuses the whole message
// ("text must be encoded in UTF-8": 331 letter-box shares a day failed on a name like that, 5 Dec)
const utf8 = (s) => String(s || '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
const clean = (s, max) => Array.from(utf8(s).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()).slice(0, max).join('');

// ── helpers ──────────────────────────────────────────────────────────────────
/** Keeps a memory cache under `max` by dropping its oldest tenth. Wiping a full cache at once (as before) made every
 *  active person reload at the same moment: a burst of database work every time one filled up at peak. */
function trim(map, max) {
  if (map.size <= max) { return; }
  let n = Math.ceil(max / 10);
  for (const k of map.keys()) { map.delete(k); if (--n <= 0) { break; } }
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function send(res, status, body, headers = {}) {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers };
  // big answers (a tree with its leaderboard) go compressed: a fraction of the bytes on mobile data
  // compression runs on a worker thread (gzipSync blocked every other request while it worked)
  // only answers over 4 KB: a tree with its board is about 1.5 KB, and compressing every one of those cost more on the
  // server than the few hundred bytes it saved on the phone
  if (res.gzipOk && data.length > 4096) {
    return zlib.gzip(data, { level: 4 }, (err, z) => {
      if (!err) { h['content-encoding'] = 'gzip'; h.vary = 'accept-encoding'; }
      if (res.headersSent) { return; }
      res.writeHead(status, h); res.end(err ? data : z);
    });
  }
  res.writeHead(status, h);
  res.end(data);
}

function readBody(req, limit = 1.2e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'too large')); req.destroy(); } else { chunks.push(c); } });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(new HttpError(400, 'bad json')); } });
    req.on('error', reject);
  });
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// 5-digit codes (10000-99999) filled up around 90,000 trees; after a few misses a new tree gets a 6-digit one
let fiveFull = false;
async function newShortCode() {
  for (let i = 0; i < 8; i++) {
    const six = fiveFull || i >= 2;
    const n = six ? 100000 + crypto.randomInt(900000) : 10000 + crypto.randomInt(90000);
    const used = (await q('SELECT 1 FROM trees WHERE short_code=$1', [n])).rows[0];
    if (!used) { return n; }
    if (!six && i === 1) { fiveFull = true; }
  }
  return null;
}
/** Gives codes to trees that missed one, a few hundred at a time, in the background (never before start-up). */
async function backfillShortCodes() {
  const rows = (await q('SELECT id FROM trees WHERE short_code IS NULL AND deleted_at IS NULL ORDER BY id DESC LIMIT 300')).rows;
  for (const r of rows) { const n = await newShortCode(); if (n) { await q('UPDATE trees SET short_code=$2 WHERE id=$1 AND short_code IS NULL', [r.id, n]).catch(() => {}); } }
  if (rows.length) { console.log(`[codes] gave codes to ${rows.length} trees`); }
}

function newCode() {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(7);
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

// ── Web visitors (no Telegram): they type a name once and a signed cookie remembers them for a year.
// Their ids are negative, so they never collide with Telegram ids and the bot never tries to message them.
const WEB_COOKIE = 'archa_web';
const WEB_KEY = crypto.createHash('sha256').update('archa-web|' + (process.env.BOT_TOKEN || 'dev')).digest();
const webSig = (id) => crypto.createHmac('sha256', WEB_KEY).update(String(id)).digest('hex').slice(0, 32);
const webNames = new Map(); // id → { name, lang }
const webCookie = (id) => [`${WEB_COOKIE}=${id}.${webSig(id)}; Path=/; Max-Age=${365 * 86400}; HttpOnly; Secure; SameSite=Lax`,
  `archa_in=1; Path=/; Max-Age=${365 * 86400}; Secure; SameSite=Lax`]; // the page can read this one: skip the account check for new visitors
// short-lived signed tokens for moving between Telegram and the web
const hopSig = (s) => crypto.createHmac('sha256', WEB_KEY).update('hop|' + s).digest('hex').slice(0, 12);
function hopToken(id) { const ts = Math.floor(Date.now() / 1000).toString(36); return `${Math.abs(id)}_${ts}_${hopSig(id + '|' + ts)}`; }
function hopCheck(tok, negative) {
  const m = /^(\d{3,18})_([0-9a-z]{4,8})_([0-9a-f]{12})$/.exec(String(tok || ''));
  if (!m) { return null; }
  const id = negative ? -Number(m[1]) : Number(m[1]);
  if (hopSig(id + '|' + m[2]) !== m[3] || Date.now() / 1000 - parseInt(m[2], 36) > 3600) { return null; }
  return id;
}
async function webUser(req) {
  const m = /(?:^|;\s*)archa_web=(-?\d{3,18})\.([0-9a-f]{32})/.exec(String(req.headers.cookie || ''));
  if (!m || webSig(m[1]) !== m[2]) { return null; }
  const id = Number(m[1]);
  let u = webNames.get(id);
  if (!u) {
    const r = (await q('SELECT first_name, lang FROM users WHERE id=$1', [id])).rows[0];
    if (!r) { return null; }
    u = { name: r.first_name, lang: r.lang };
    trim(webNames, 50000);
    webNames.set(id, u);
  }
  const seen = seenAt.get(id);
  if (!seen || Date.now() - seen.at > 120000) { seenAt.set(id, { at: Date.now(), sig: '' }); q('UPDATE users SET last_seen=now() WHERE id=$1', [id]).catch(() => {}); }
  return { id, name: u.name, lang: u.lang, username: null, premium: false, start: null, web: true };
}

/** Authenticates the Mini App user from initData (or a dev header when DEV_AUTH=1) and upserts them. */
// The users row is written at most once every 2 minutes per person, not on every tap
// (that alone was ~8 writes a second at peak).
const seenAt = new Map(); // id → { at, sig }
async function auth(req) {
  let user = null;
  const v = tg.validateInitData(req.headers['x-init-data']);
  if (v) { user = v.user; }
  else if (DEV_AUTH && req.headers['x-dev-user']) {
    try { user = JSON.parse(decodeURIComponent(req.headers['x-dev-user'])); } catch (e) { user = null; }
  }
  if (!user || !user.id) {
    // not inside Telegram: a web visitor (e.g. from an Instagram story), known by a signed cookie
    const w = await webUser(req);
    if (w) { return w; }
    throw new HttpError(401, 'web_name');
  }
  const name = clean([user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'Friend', NAME_MAX);
  const lang = langOf(user.language_code);
  const sig = name + '|' + (user.username || ''), seen = seenAt.get(user.id);
  if (!seen || seen.sig !== sig || Date.now() - seen.at > 120000) {
    const up = await q(`INSERT INTO users (id, first_name, username, lang) VALUES ($1,$2,$3,$4)
             ON CONFLICT (id) DO UPDATE SET first_name=EXCLUDED.first_name, username=EXCLUDED.username, last_seen=now()
             RETURNING (xmax = 0) AS fresh`, [user.id, name, user.username || null, lang]);
    if (up.rows[0] && up.rows[0].fresh) { userAdds.users++; M2.hit(user.id); }
    trim(seenAt, 100000);
    seenAt.set(user.id, { at: Date.now(), sig });
  }
  return { id: Number(user.id), name, lang, username: user.username || null, premium: !!user.is_premium, start: v ? v.startParam : null };
}

/** Records one action for the admin feed. Never blocks or breaks the request. */
// Events are collected in memory and written once a second as one insert, not one insert per action.
let eventBuf = [];
// daily counts per event type, kept in a tiny table: /stats reads these instead of counting the huge events table
const statDelta = new Map();
// the growth numbers are also kept per hour, so the daily report can compare today with yesterday at the same time
const HOURLY = new Set(['new_user', 'tree_create', 'play_start', 'play_finish', 'share', 'copy_link', 'story', 'insta', 'bot_start', 'web_to_tg', 'join_gate', 'join_ok', 'igf_tap', 'igf_done', 'qb_start', 'qb_finish', 'morning_sent', 'morning_open', 'recap_sent', 'recap_open']);
const hourDelta = new Map();
function bump(type, n) {
  statDelta.set(type, (statDelta.get(type) || 0) + (n || 1));
  if (HOURLY.has(type)) { hourDelta.set(type, (hourDelta.get(type) || 0) + (n || 1)); }
}
/** Tashkent date and hour, e.g. { day: '2026-12-02', hour: 21, min: 40 } */
function tashNow(at) {
  const d = new Date((at || Date.now()) + 5 * 3600000);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), min: d.getUTCMinutes() };
}
async function flushStats() {
  if (!statDelta.size && !hourDelta.size) { return; }
  const rows = [...statDelta]; statDelta.clear();
  const hrows = [...hourDelta]; hourDelta.clear();
  const now = tashNow();
  if (rows.length) {
    await q(`INSERT INTO stat_days (day, type, n) SELECT $1::date, x->>0, (x->>1)::int FROM jsonb_array_elements($2::jsonb) x
             ON CONFLICT (day, type) DO UPDATE SET n = stat_days.n + EXCLUDED.n`, [now.day, JSON.stringify(rows)])
      .catch((e) => { console.warn('[stats]', e.message); for (const [k, v] of rows) { statDelta.set(k, (statDelta.get(k) || 0) + v); } });
  }
  if (hrows.length) {
    await q(`INSERT INTO stat_hours (day, hour, type, n) SELECT $1::date, $2, x->>0, (x->>1)::bigint FROM jsonb_array_elements($3::jsonb) x
             ON CONFLICT (day, hour, type) DO UPDATE SET n = stat_hours.n + EXCLUDED.n`, [now.day, now.hour, JSON.stringify(hrows)])
      .catch((e) => { console.warn('[stats]', e.message); for (const [k, v] of hrows) { hourDelta.set(k, (hourDelta.get(k) || 0) + v); } });
  }
}
setInterval(() => { flushStats(); }, 30000).unref();
// Counted every day in stat_days, but not kept as rows: these four were about two thirds of the activity log
// (3 million rows a day) and every one of them can be read from the plays table. The log is for the rarer things.
const COUNT_ONLY = new Set(['tree_view', 'play_start', 'play_resume', 'play_finish', 'qb_tree', 'morning_open', 'recap_open', 'm2_show', 'm2_live', 'm2_story', 'm2_share', 'm2_make', 'region_open', 'top_open', 'top_share', 'region_share', 'region_pick', 'region_change', 'region_light']);
for (const v of require('./webads').COUNTERS) { COUNT_ONLY.add(v); }
function log(user, type, tree, data) {
  if (COUNT_ONLY.has(type)) { bump(type); return; }
  // Postgres refuses half an emoji (a lone surrogate, e.g. a name cut mid-emoji) and \u0000 inside json:
  // clean every string first, so a batch never fails
  const fix = (v) => (typeof v === 'string' ? v.toWellFormed().replace(/\u0000/g, '') : v);
  eventBuf.push([user ? user.id : null, user ? fix(user.name) : null, type, tree || null, data ? JSON.stringify(data, (k, v) => fix(v)) : null]);
  bump(type);
  if (eventBuf.length > 5000) { eventBuf.splice(0, eventBuf.length - 5000); }
}
// speed measured on real phones (public/app.js vitals): vl1..vl5 how soon the tree shows, vi1..vi3 the slowest tap;
// vw* the same on weak phones. Counted only, never a row per person.
const VITALS = ['vl1', 'vl2', 'vl3', 'vl4', 'vl5', 'vi1', 'vi2', 'vi3', 'vwl1', 'vwl2', 'vwl3', 'vwl4', 'vwl5', 'vwi1', 'vwi2', 'vwi3'];
for (const v of VITALS) { COUNT_ONLY.add(v); }
COUNT_ONLY.add('rg_ask'); // the one-time "Qayerdansan?" sheet was shown (public/app.js rgAsk)
// Qorbobo, the group game: its own module, given only what it needs, so it can move to its own bot later
const QB = require('./qorbobo').create({ tg, q, admins: ADMIN_IDS, langOf, botName: () => BOT_USERNAME, appLink: () => deepLink('qorbobo'), // the game's own way into the app, so arrivals from the game can be counted onMode: () => privateCommands(),
  stat: (type, n) => bump(type, n) });
// the day in numbers (/today, and by itself at 23:58) and the morning message to owners whose tree was played overnight
// paid partner channels: the gate sends players there through the bot's own invite link and counts them fairly
const Partners = require('./partners').create({ q, tg, botId: () => BOT_ID, stat: (type, n) => bump(type, n), admins: ADMIN_IDS });
// the read-only page for investors (/investor#<key>): see src/investor.js
const Investor = require('./investor').create({ q, sideQuery, pub: () => pubStats, pace: () => pubPace || [0, 0], partners: Partners });
// trees posted in channels: one tap from the app, a post that keeps its own top 10 (src/channels.js)
const Channels = require('./channels').create({ q, tg, stat: (type, n) => bump(type, n), admins: ADMIN_IDS, botName: () => BOT_USERNAME, appUrl: () => APP_URL,
  deepLink: (p) => deepLink(p), draw: (st) => cardDraw({ kind: 'chan', st }), qbCmd: () => (QB.privateCommand('uz') ? '/qorbobo@' + BOT_USERNAME : null) });
// Viloyatlar archasi: each tree made and game finished lights one light for the player's region (src/regions.js)
const Regions = require('./regions').create({ q, stat: (type, n) => bump(type, n) });
// Paying by card: a receipt screenshot from the app, ✅ / ❌ from the admin in the bot (src/pay.js)
// Yangi yil maktublari: letters sealed until New Year's midnight, all in the bot (src/letters.js)
const Letters = require('./letters').create({ q, tg, sendUser: (b) => sendUser(b), botName: () => BOT_USERNAME, appUrl: APP_URL, adminIds: ADMIN_IDS, log: (u, type, tree, data) => log(u, type, tree, data), ready: () => process.uptime() > 45, inline: () => INLINE });
const Shop = require('../public/catalog.js');
// 🏆 the trees with the most friends
const Top = require('./top').create({ q });
// 💵 Monetag on the website (src/webads.js, /webads in the bot); its counters are counted, not logged
const WebAds = require('./webads').create({ q, onMeta: () => { try { buildLanding(pubStats || {}); } catch (e) { /* the next count rebuilds it */ } } });
const Pay = require('./pay').create({ q, tg, adminIds: ADMIN_IDS, appUrl: APP_URL, inviteLink: (id) => inviteLink(id), friends: (id) => cardFriends(id), log: (u, type, tree, data) => log(u, type, tree, data), clickOn: () => Click.on(), paymeOn: () => Payme.on() });
// Click SHOP-API (src/click.js): pay on Click's page, the item opens by itself (no receipt, no code)
const Click = require('./click').create({ q, pay: Pay, tg, appUrl: APP_URL, log: (u, type, tree, data) => log(u, type, tree, data) });
// Payme Merchant API (src/payme.js): the same, through checkout.paycom.uz
const Payme = require('./payme').create({ q, pay: Pay, appUrl: APP_URL, log: (u, type, tree, data) => log(u, type, tree, data) });
// one message to every group and channel the bot is in (src/groupmsg.js), sent by an admin with /groupmsg
const GroupMsg = require('./groupmsg').create({ q, tg, stat: (type, n) => bump(type, n), deepLink: (p) => deepLink(p),
  reached: () => !!M2._state.at, busy: () => QB.liveCount() > 90,
  tell: (text) => Promise.all([...ADMIN_IDS].map((a) => tg.call('sendMessage', { chat_id: Number(a), text }).catch(() => {}))) });
const Daily = require('./daily').create({ q, tg, admins: ADMIN_IDS, stat: (type, n) => bump(type, n), appUrl: () => APP_URL,
  extraButton: (lang) => (QB.privateCommand(lang) ? QB.groupButton(lang) : null), // "🎅 Guruhda o'ynash" under the tree button while the game is on
  // half speed only when many group games run: since the game paces its own messages (PR 16), a few dozen games use ~3 a second
  // measured at 12:30 on 3 December with 4 GB and 14 connections: 300 queries queuing was normal for 40,000 requests a minute
  // and only 0.2% of requests took over 2 s, so the brakes are for real trouble, not for a busy minute
  // slow down by how long queries actually take (a long queue is normal with 20 connections and fast queries):
  // normal evenings sit at 50-350 ms; the 21:44 jam on 3 December was 2-4 s
  busy: () => { const lag = dbLag(); return lag > 1500 ? 2 : lag > 600 || QB.liveCount() > 90 ? 1 : 0; }, rate: Number(process.env.BCAST_RATE || 20), ready: () => indexReady('plays_finished') && process.uptime() > 45, // and never in the first 45 s: during a deploy the old server is still sending,
  users: () => (pubStats ? pubStats.users : 0) });
// the activity log keeps EVENTS_KEEP_DAYS days; older rows go in small batches, and never while players queue (src/prune.js)
const Prune = require('./prune').create({ q, keepDays: process.env.EVENTS_KEEP_DAYS, batch: process.env.EVENTS_PRUNE_BATCH,
  busy: () => pool.waitingCount > 10 || dbLag() > 600 });
async function flushEvents() {
  if (!eventBuf.length) { return; }
  const batch = eventBuf.splice(0, 500), vals = [], params = [];
  batch.forEach((e, i) => { vals.push(`($${i * 5 + 1},$${i * 5 + 2},$${i * 5 + 3},$${i * 5 + 4},$${i * 5 + 5})`); params.push(...e); });
  try { await q(`INSERT INTO events (user_id, name, type, tree, data) VALUES ${vals.join(',')}`, params); }
  catch (e) {
    // never hammer the database with hundreds of single inserts: drop this batch and move on
    console.warn('[log] batch of', batch.length, 'dropped:', e.message);
  }
}

// Trees barely change, and the same few hundred are opened thousands of times: keep them in memory.
// Every change to a tree clears its cache entry, so a long life is safe. Many people opening the
// same tree at once share one database read, and if the database hiccups the last copy is served.
const treeCache = new Map(); // code → { row, at }
const treeLoading = new Map();
async function getTree(code) {
  const c = treeCache.get(code);
  if (c && Date.now() - c.at < 300000) { return c.row; }
  if (!treeLoading.has(code)) {
    treeLoading.set(code, q('SELECT * FROM trees WHERE code=$1 AND deleted_at IS NULL', [code]).finally(() => treeLoading.delete(code)));
  }
  let r;
  try { r = await treeLoading.get(code); } catch (e) { if (c) { return c.row; } throw e; }
  if (!r.rows[0]) { treeCache.delete(code); throw new HttpError(404, 'tree not found'); }
  trim(treeCache, 20000);
  treeCache.set(code, { row: r.rows[0], at: Date.now() });
  return r.rows[0];
}


/** The ranked board: score desc, then whoever finished first. */
// Leaderboards are read on every tree open; reuse one for a few seconds, and drop it the moment the tree changes.
const boardCache = new Map(); // treeId → { rows, at }
function dropBoard(treeId) { boardCache.delete(String(treeId)); }
// Every finished game, wish, reply or edit drops the tree's board, so it can live a minute;
// a stale copy is kept aside so a database hiccup still shows the board instead of an error.
const boardLoading = new Map(), boardStale = new Map();
async function board(treeId) {
  const k = String(treeId), c = boardCache.get(k);
  if (c && Date.now() - c.at < 60000) { return c.rows; }
  if (!boardLoading.has(k)) { boardLoading.set(k, boardFresh(treeId).finally(() => boardLoading.delete(k))); }
  let rows;
  try { rows = await boardLoading.get(k); } catch (e) { const old = c || boardStale.get(k); if (old) { return old.rows; } throw e; }
  trim(boardCache, 20000);
  trim(boardStale, 20000);
  boardCache.set(k, { rows, at: Date.now() }); boardStale.set(k, { rows });
  return rows;
}
async function boardFresh(treeId) {
  const r = await q(`SELECT p.id, p.user_id, p.name, p.score, p.wish, p.reply, p.finished_at, p.retried FROM plays p
                     WHERE p.tree_id=$1 AND p.finished_at IS NOT NULL ORDER BY p.score DESC, p.finished_at ASC`, [treeId]);
  return r.rows.map((p, i) => ({ ...p, rank: i + 1 }));
}

// a tree's owner, read for every finished game's note to them: kept two minutes (about 900 reads a minute at peak)
const ownerCache = new Map(); // treeId → { row, at }
async function ownerFor(treeId) {
  const k = String(treeId), c = ownerCache.get(k);
  if (c && Date.now() - c.at < 120000) { return c.row; }
  const row = (await q(`SELECT t.code, t.owner_id, u.lang, u.can_notify, jsonb_array_length(t.questions) AS qn FROM trees t JOIN users u ON u.id=t.owner_id WHERE t.id=$1 AND t.deleted_at IS NULL`, [treeId])).rows[0];
  trim(ownerCache, 20000);
  ownerCache.set(k, { row, at: Date.now() });
  return row;
}
/** A message to one person. If they blocked the bot or deleted their account, stop messaging them (pressing Start
 *  again switches it back on): every such send failed and still counted against Telegram's limits. */
async function sendUser(body) {
  const r = await tg.call('sendMessage', body);
  if (!r.ok && r.error_code === 403 && Number(body.chat_id) > 0) {
    q('UPDATE users SET can_notify=FALSE WHERE id=$1', [body.chat_id]).catch(() => {});
    for (const [k, v] of ownerCache) { if (v.row && Number(v.row.owner_id) === Number(body.chat_id)) { ownerCache.delete(k); } }
  }
  return r;
}
function sendOwner(t, text, parseMode) {
  return sendUser({ chat_id: t.owner_id, text, parse_mode: parseMode, reply_markup: { inline_keyboard: [[{ text: L(t.lang).see, web_app: { url: `${APP_URL}/?t=${t.code}` } }]] } });
}
/** Tells the owner the moment a friend lands on the tree: which branch, which place. */
/** A player from the website gets a tag after the name in the owner's notes: (Instagram) or (sayt orqali). */
async function tagName(userId, name, lang) {
  const v = (await q('SELECT via FROM users WHERE id=$1', [userId]).catch(() => ({ rows: [] }))).rows[0];
  const via = (v && v.via) || '';
  if (Number(userId) >= 0) { return /^instagram/.test(via) ? name + ' (Instagram)' : via && !/^telegram/.test(via) ? name + ' (' + (({ uz: 'sayt orqali', ru: 'через сайт', en: 'via the website' })[lang] || 'sayt orqali') + ')' : name; }
  if (/^instagram/.test(via)) { return name + ' (Instagram)'; }
  return name + ' (' + (({ uz: 'sayt orqali', ru: 'через сайт', en: 'via the website' })[lang] || 'sayt orqali') + ')';
}
async function notifyOwner(playId) {
  const r = await q(`UPDATE plays SET notified=TRUE WHERE id=$1 AND notified=FALSE AND finished_at IS NOT NULL RETURNING tree_id, user_id, name, score`, [playId]);
  const p = r.rows[0]; if (!p) { return; }
  const t = await ownerFor(p.tree_id);
  if (!t || !t.can_notify) { return; }
  const rows = await board(p.tree_id);
  const me = rows.find((x) => Number(x.user_id) === Number(p.user_id));
  const tx = L(t.lang), lv = tx.level && tx.level[rows.length]; // 3, 10, 25 friends: a new tree level (Kumush, Oltin, Olmos)
  const line = tx.joined(await tagName(p.user_id, p.name, t.lang), me ? me.rank : rows.length, p.score, Number(t.qn) || 10);
  await sendOwner(t, lv ? escH(line) + '\n\n' + lv : line, lv ? 'HTML' : undefined);
}
async function notifyWish(treeId, name, wish, playId) {
  const t = await ownerFor(treeId);
  if (!t || !t.can_notify) { return; }
  const tx = L(t.lang);
  const pl = (await q('SELECT user_id FROM plays WHERE id=$1', [playId]).catch(() => ({ rows: [] }))).rows[0];
  if (pl) { name = await tagName(pl.user_id, name, t.lang); }
  const r = await sendUser({ chat_id: t.owner_id, text: tx.wished(name, wish), reply_markup: { inline_keyboard: [
    [{ text: tx.replyBtn, callback_data: `r:${playId}` }],
    [{ text: tx.see, web_app: { url: `${APP_URL}/?t=${t.code}` } }]
  ] } });
  if (r && r.ok && playId) { await q('UPDATE plays SET wish_msg_id=$2 WHERE id=$1', [playId, r.result.message_id]); }
}

const REPLY_MAX = 300;
/** The owner answers a wish: saved on the play, sent to the friend if the bot may message them. Returns whether it was delivered. */
async function saveReply(playId, ownerId, text) {
  const p = (await q(`SELECT p.id, p.tree_id, p.user_id, p.name, p.wish, t.code, t.owner_name, t.owner_id, u.lang, u.can_notify
                      FROM plays p JOIN trees t ON t.id=p.tree_id JOIN users u ON u.id=p.user_id
                      WHERE p.id=$1 AND t.deleted_at IS NULL`, [playId])).rows[0];
  if (!p || Number(p.owner_id) !== Number(ownerId)) { throw new HttpError(403, 'not your tree'); }
  if (!p.wish) { throw new HttpError(400, 'no wish to reply to'); }
  const reply = clean(text, REPLY_MAX);
  if (!reply) { throw new HttpError(400, 'empty reply'); }
  await q('UPDATE plays SET reply=$2, replied_at=now() WHERE id=$1', [p.id, reply]);
  if (p.tree_id) { dropBoard(p.tree_id); }
  log({ id: Number(ownerId), name: p.owner_name }, 'wish_reply', p.code, { to: p.name, text: reply });
  if (!p.can_notify) { return false; }
  const tx = L(p.lang);
  const r = await sendUser({ chat_id: p.user_id, text: tx.replied(p.owner_name, reply), reply_markup: { inline_keyboard: [[{ text: tx.seeTree(p.owner_name), web_app: { url: `${APP_URL}/?t=${p.code}` } }]] } });
  return !!r.ok;
}

// ── API ──────────────────────────────────────────────────────────────────────
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[A-Za-z0-9]+)') + '$'), fn });

// a web visitor says their name once; the cookie keeps them for a year
route('POST', '/api/web/hello', async (req) => {
  const body = await readBody(req, 2000);
  const name = clean(String(body.name || ''), NAME_MAX);
  if (!name) { throw new HttpError(400, 'name'); }
  const lang = ['uz', 'ru', 'en'].includes(body.lang) ? body.lang : 'uz';
  const id = -(Date.now() * 1000 + crypto.randomInt(1000));
  const via = uaKind(req);
  await q("INSERT INTO users (id, first_name, lang, lang_set, source, via) VALUES ($1,$2,$3,$4,'web',$5)", [id, name, lang, !!body.langSet, via]);
  userAdds.users++; userAdds.web++; if (!via || !String(via).startsWith('telegram')) { userAdds.insta++; }
  M2.hit(id);
  webNames.set(id, { name, lang });
  return { ok: true, __cookie: webCookie(id) };
});

const webLogins = new Map(); // nonce → { at, id } (id is filled in when the person presses Start in the bot)
setInterval(() => { for (const [k, v] of webLogins) { if (Date.now() - v.at > 15 * 60000) { webLogins.delete(k); } } }, 60000);
route('POST', '/api/web/login-start', async (req) => {
  const nonce = crypto.randomBytes(12).toString('hex');
  if (webLogins.size > 20000) { webLogins.clear(); }
  // remember who is asking: pressing Start in the bot moves their website tree and games into Telegram
  // right away, even if they never come back to the browser
  const w = await webUser(req).catch(() => null);
  webLogins.set(nonce, { at: Date.now(), id: null, webId: w && w.id < 0 ? w.id : null });
  return { nonce, url: `https://t.me/${BOT_USERNAME}?start=L${nonce}` };
});
route('POST', '/api/web/login-poll', async (req) => {
  const body = await readBody(req, 500);
  const n = webLogins.get(String(body.nonce || ''));
  if (!n) { return { done: false, expired: true }; }
  if (!n.id) { return { done: false }; }
  webLogins.delete(String(body.nonce));
  const tgUser = { id: n.id, name: '' };
  // whatever they did on the web before logging in (a game, a tree) moves into their Telegram account
  const before = await webUser(req).catch(() => null);
  if (before && before.id < 0) { await adoptWeb(tgUser, before.id).catch((e) => console.warn('[adopt]', e.message)); }
  return { done: true, __cookie: webCookie(n.id) };
});

// the landing page's "N people played" line: two plain counts, cached 10 min, never blocks the page
let pubStats = null, pubAt = 0, pubBusy = null;
const PUB_EVERY = 60 * 1000; // four counts over whole tables: once a minute is plenty (the page ticks on its own in between)
// the landing page ships WITH the current numbers inside it: on a slow or broken connection the stats request can
// take seconds or never finish, and visitors saw "0 · 0 · 0". The page is rebuilt (and compressed) on each recount.
let landingLive = null;
const LANDING_SRC = fs.readFileSync(path.join(PUBLIC, 'landing.html'), 'utf8');
// ── the 3D tree on the landing page: it fills with ornaments over the last 1,000 players and lights its star at the
// number. It ran for the first million, then the two million; now the three million, on the same moment as the app's
// show (M2 below). By itself it comes on over the last 10,000 players and goes away two days after the moment. An
// admin can show it earlier with /million on, or hide it with /million off.
const MILLION = { mode: 'auto' }; // 'auto' | 'on' | 'off', kept in settings
// the 3D tree is a 530 KB script every new visitor downloads: after the moment it stays 12 hours, not two days
const MILLION_N = 3000000, MILLION_STAYS = 12 * 3600 * 1000;
const millionAt = () => M2._state.at || 0;
const millionOn = () => MILLION.mode !== 'off' && (millionAt() ? Date.now() - millionAt() < MILLION_STAYS : MILLION.mode === 'on' || M2.near());
const MJS = assets.entry(fs.readFileSync(path.join(PUBLIC, 'million.js')), 'text/javascript; charset=utf-8', 'public, max-age=31536000, immutable');
const MJS_PATH = '/m/' + MJS.etag.replace(/"/g, '') + '.js';
// the big show for the milestone moment, served the same way. Each milestone gets its own: public/big.js was the
// two million (lights building a tree), public/m3.js is the three million (every bauble is a player).
const BJS_SRC = fs.readFileSync(path.join(PUBLIC, 'm3.js'));
const BJS = assets.entry(BJS_SRC, 'text/javascript; charset=utf-8', 'public, max-age=31536000, immutable');
const BJS_PATH = '/m/' + BJS.etag.replace(/"/g, '') + '.js';
// the Mini App asks for it by a fixed name, only at the moment (it isn't in the app's bundle: nobody downloads it before)
const BJS_APP = assets.entry(BJS_SRC, 'text/javascript; charset=utf-8', 'public, max-age=600');
function buildLanding(st) {
  const f = (n) => (n ? Number(n).toLocaleString('en-US') : '—');
  const html = LANDING_SRC.replace('<head>', '<head>' + WebAds.meta()).replace('__USERS__', f(st.users)).replace('__INSTA__', f(st.insta))
    .replace('__RATE__', pubPace ? pubPace.join(',') : '').replace('__M__', millionOn() ? 'on' : '').replace('__MAT__', millionAt() || '').replace('__MN__', String(MILLION_N)).replace('__MJS__', MJS_PATH).replace('__BJS__', BJS_PATH);
  // rebuilt every minute: brotli at its top setting took ~35 ms of the core each time, a lighter one is a few ms
  landingLive = assets.entry(Buffer.from(html), 'text/html; charset=utf-8', 'no-cache', 5);
}
// the pace of new players per second [everyone, from Instagram], measured between two counts. The landing page gets it
// with the numbers and ticks at it from its first second (it used to stand still for a minute, measuring the pace itself).
let pubPace = null, pacePrev = null;
function paceFrom(row) {
  const now = Date.now();
  if (pacePrev && now - pacePrev.at >= 10000) {
    const dt = (now - pacePrev.at) / 1000, per = (a, b) => Math.max(0, Math.round((a - b) / dt * 100) / 100);
    pubPace = [per(row.users, pacePrev.users), per(row.insta, pacePrev.insta)];
  }
  if (!pacePrev || now - pacePrev.at >= 10000) { pacePrev = { users: row.users, insta: row.insta, at: now }; }
}
// The landing and the app show only players and players from Instagram: one pass over users each minute (it used to
// be three passes over users plus full counts of trees and plays). Trees and games, which no page shows any more,
// are counted every 15 minutes for the stats answer.
let bigAt = 0, bigTotals = { trees: 0, games: 0 };
// Counting every player means reading the whole users table (about 160 MB), and doing that every minute kept pushing the
// data people actually use out of the database's memory. So players are counted in full every 15 minutes, and in
// between the server adds up the new players it creates itself (one server, so it sees every one of them).
let userBase = null, userBaseAt = 0;
const userAdds = { users: 0, web: 0, insta: 0 };
// the count as of this second: the last full count plus everyone this server has created since
const liveUsers = () => (userBase ? userBase.users + userAdds.users : 0);
// two million: the countdown and the show in the app (src/milestone.js)
const M2 = require('./milestone').create({ q, tg, admins: ADMIN_IDS, live: liveUsers, pace: () => (pubPace ? pubPace[0] : 0), appUrl: () => APP_URL, n: MILLION_N,
  // the landing page is rebuilt at once, so a visitor arriving this second already gets the lit star
  onReached: () => { try { buildLanding(pubStats || {}); } catch (e) { /* the next count rebuilds it */ } } });
function refreshPub() {
  if (pubBusy || Date.now() - pubAt < PUB_EVERY - 1000) { return pubBusy; }
  const big = Date.now() - bigAt > 15 * 60000;
  // near the two million the full count runs every 5 minutes, so the live count can't drift before the moment
  if (userBase && Date.now() - userBaseAt < (M2.near() ? 5 : 15) * 60000) {
    const row = { users: userBase.users + userAdds.users, web: userBase.web + userAdds.web, insta: userBase.insta + userAdds.insta };
    pubStats = Object.assign({}, row, bigTotals); pubAt = Date.now();
    paceFrom(pubStats); M2.check(); snapUsers(pubStats.users);
    try { buildLanding(pubStats); } catch (e) { console.warn('[landing]', e.message); }
    if (big) { pubBusy = bigCount().finally(() => { pubBusy = null; }); }
    return pubBusy;
  }
  const adds = { ...userAdds };
  pubBusy = Promise.all([
    q(`SELECT count(*)::int AS users, (count(*) FILTER (WHERE id < 0))::int AS web,
              -- "from Instagram" on the landing page: everyone who plays on the website (Instagram's own browser and phone or
              -- computer browsers), not counting those who opened the site from inside Telegram
              (count(*) FILTER (WHERE id < 0 AND (via IS NULL OR via NOT LIKE 'telegram%')))::int AS insta FROM users`),
    big ? bigCount() : null
  ]).then(([r]) => {
    // new players created while the count ran are in the count already or in the adds after it: start the adds afresh
    for (const k of Object.keys(userAdds)) { userAdds[k] -= adds[k]; }
    userBase = r.rows[0]; userBaseAt = Date.now();
    pubStats = Object.assign({}, r.rows[0], bigTotals); pubAt = Date.now();
    paceFrom(pubStats); M2.check(); snapUsers(pubStats.users);
    try { buildLanding(pubStats); } catch (e) { console.warn('[landing]', e.message); }
  }, () => { pubAt = Date.now() - 15 * 1000; })
    .finally(() => { pubBusy = null; });
  return pubBusy;
}
function bigCount() {
  return q(`SELECT (SELECT count(*) FROM trees WHERE deleted_at IS NULL)::int AS trees, (SELECT count(*) FROM plays WHERE finished_at IS NOT NULL)::int AS games`)
    .then((r) => { bigTotals = r.rows[0]; bigAt = Date.now(); }, () => { bigAt = Date.now() - 10 * 60000; });
}
// the number of players at the first count of every hour: "players today" and "yesterday by this time" come from these
let snapHour = '';
function snapUsers(n) {
  const t = tashNow(), key = t.day + ' ' + t.hour;
  if (key === snapHour || !n) { return; }
  q(`INSERT INTO stat_hours (day, hour, type, n) VALUES ($1, $2, 'users', $3) ON CONFLICT (day, hour, type) DO NOTHING`, [t.day, t.hour, n])
    .then(() => { snapHour = key; }, () => {});
}
buildLanding({}); // until the first count (a few seconds after start): dashes, never zeros
setTimeout(refreshPub, 3000).unref();
setInterval(refreshPub, PUB_EVERY).unref();
// after a restart the pace is unknown until the second count a minute later: one extra count at 20 s gives it sooner
setTimeout(() => {
  if (pubPace) { return; }
  q("SELECT count(*)::int AS users, (count(*) FILTER (WHERE id < 0 AND (via IS NULL OR via NOT LIKE 'telegram%')))::int AS insta FROM users")
    .then((r) => { paceFrom(r.rows[0]); if (pubStats) { try { buildLanding(pubStats); } catch (e) { /* the next count rebuilds it */ } } }).catch(() => {});
}, 20000).unref();
route('GET', '/api/public/stats', async () => {
  refreshPub();
  if (!pubStats && pubBusy) { await pubBusy; }
  // the same answer for everyone: the browser may reuse it for 20 s (several tabs, reloads) instead of asking again
  // m2: the two-million countdown, with the count as of this second (the app asks every few seconds near the end)
  // near the number the count is the live one (the last full count plus everyone created since), so the landing page's
  // counter and the star are within seconds of the real moment without counting the whole table every few seconds
  const live = M2.near() && pubStats ? { users: Math.max(pubStats.users, liveUsers()) } : null;
  return Object.assign({ __cache: M2.near() ? 'public, max-age=3' : 'public, max-age=20' }, pubStats || { users: 0, trees: 0, games: 0, web: 0, insta: 0 }, live,
    { ig: IGF, qb: QB.isOpen(0), rate: pubPace || undefined, m: millionOn(), mN: MILLION_N, mAt: (millionOn() && millionAt()) || undefined, m2: M2.pub() });
});

route('GET', '/api/investor', async (req) => {
  if (!(await Investor.check(req.headers['x-key']))) { throw new HttpError(404, 'not found'); }
  return Object.assign({ __cache: 'private, no-store' }, await Investor.data());
});

route('GET', '/api/peek/:code', async (req, p) => {
  if (!/^[A-Za-z0-9]{4,12}$/.test(p.code)) { throw new HttpError(404, 'tree not found'); }
  return treeView({ id: 0, web: true }, p.code);
});

// a Telegram user opens their own account on the web (link made inside the mini app, valid for an hour)
route('POST', '/api/web/link', async (req) => {
  const me = await auth(req);
  if (me.web) { return { url: SHARE_URL }; }
  return { url: `${SHARE_URL}/w/${hopToken(me.id)}` };
});

function uaKind(req) {
  const ua = String(req.headers['user-agent'] || '');
  const os = /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop';
  const app = /Instagram/.test(ua) ? 'instagram' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'facebook' : /TikTok|musical_ly|Bytedance/i.test(ua) ? 'tiktok'
    : /Telegram/i.test(ua) ? 'telegram' : /CriOS|Chrome/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other';
  return app + '_' + os;
}
/** A web visitor who opens the bot brings their tree and games along into their Telegram account. */
async function adoptWeb(me, webId) {
  if (!webId || webId >= 0 || me.id <= 0) { return null; }
  // so a payment or a friend's play still shows "came in through Instagram/the website" long after they've
  // become a normal Telegram user (their own via, from /start, would otherwise overwrite this with nothing useful)
  await q('UPDATE users SET via = COALESCE(via, (SELECT via FROM users WHERE id=$2)) WHERE id=$1', [me.id, webId]).catch(() => {});
  const has = (await q('SELECT 1 FROM trees WHERE owner_id=$1 AND deleted_at IS NULL LIMIT 1', [me.id])).rows[0];
  const moved = has ? [] : (await q('UPDATE trees SET owner_id=$1 WHERE owner_id=$2 RETURNING id, code', [me.id, webId])).rows;
  const plays = (await q(`UPDATE plays SET user_id=$1 WHERE user_id=$2 AND tree_id NOT IN (SELECT tree_id FROM plays WHERE user_id=$1) RETURNING tree_id`, [me.id, webId])).rows;
  for (const t of moved) { treeCache.delete(t.code); dropBoard(t.id); }
  for (const p of plays) { dropBoard(p.tree_id); }
  // what they bought on the website comes along too (and a receipt still waiting: its answer then comes in the bot)
  await q('INSERT INTO pay_owned (user_id, item, via) SELECT $1, item, via FROM pay_owned WHERE user_id=$2 ON CONFLICT DO NOTHING', [me.id, webId]).catch(() => {});
  await q("UPDATE pay_orders SET user_id=$1 WHERE user_id=$2 AND status='wait'", [me.id, webId]).catch(() => {});
  if (moved.length) { await q('INSERT INTO tree_skins (user_id, skin) SELECT $1, skin FROM tree_skins WHERE user_id=$2 ON CONFLICT (user_id) DO NOTHING', [me.id, webId]).catch(() => {}); }
  log(me, 'web_to_tg', moved[0] ? moved[0].code : null, { trees: moved.length, games: plays.length });
  return moved[0] ? moved[0].code : null;
}

route('POST', '/api/me', async (req) => {
  const me = await auth(req);
  const body = await readBody(req);
  let raw = String(body.start || me.start || '');
  // "…-pay-<item>" / "pay-<item>": sent from the website's pay button; the app opens the checkout (public/app.js)
  const payTail = /(?:^|-)pay-(card|tree|pro)$/.exec(raw);
  if (payTail) { raw = raw.slice(0, payTail.index); log(me, 'pay_from_web', null, { item: payTail[1] }); }
  // "w<token>": a web visitor came over to Telegram; their tree and games move with them
  if (raw[0] === 'w') { await adoptWeb(me, hopCheck(raw.slice(1), true)).catch((e) => console.warn('[adopt]', e.message)); }
  // "<code>_k<n>" / "ch_<n>": the buttons under a tree posted in a channel (src/channels.js)
  const chp = Channels.parse(raw);
  const start = chp ? chp.code : /^(ny\d+|nlbox)$/.test(raw) ? null : /^[A-Za-z0-9]{4,12}$/.test(raw) ? raw : null;
  // the person and their own tree in one read (it was two round trips on every app open)
  const u = await q(`SELECT (created_at > now() - interval '10 seconds') AS fresh, created_at, can_notify, lang, lang_set, source IS NULL AS nosrc,
       ${Regions.ready() ? 'region' : 'NULL::smallint AS region'},
       (SELECT code FROM trees WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1) AS tree_code FROM users WHERE id=$1`, [me.id]).then((r) => {
    const row = r.rows[0];
    if (row && row.nosrc) { q('UPDATE users SET source=$2 WHERE id=$1 AND source IS NULL', [me.id, chp ? 'k' + chp.cid : start || 'direct']).catch(() => {}); }
    return row;
  });
  const t = u && u.tree_code ? { code: u.tree_code } : null;
  // only first visits are logged; plain re-opens were the biggest share of database writes
  // web visitors: which browser they came through (Instagram's own on iPhone/Android, Safari, Chrome...)
  if (chp && !me.web) { Channels.arrive(me.id, chp.cid, !!(u && u.fresh)); }
  if (u && u.fresh) { log(me, 'new_user', start, { username: me.username, premium: me.premium || undefined, via: me.web ? uaKind(req) : undefined }); }
  // a tree link: send the tree along, so the phone doesn't have to ask a second time
  const open = start && start !== 'qorbobo' ? await treeView(me, start).catch(() => null) : null; // 'qorbobo' is the game's link into the app, not a tree
  return { __cookie: me.web ? `archa_in=1; Path=/; Max-Age=${365 * 86400}; Secure; SameSite=Lax` : undefined,
    user: { id: me.id, name: me.name, lang: u.lang, langSet: u.lang_set, canNotify: u.can_notify, web: !!me.web, region: u.region || null }, tree: t ? t.code : null, bot: BOT_USERNAME, qb: QB.isOpen(me.id), link: me.web ? SHARE_URL : deepLink(), open, joinGate: gateOn() && !me.web,
    m2: M2.forMe(me.id, u && u.created_at), wads: WebAds.forWeb(me.web) };
});

route('POST', '/api/lang', async (req) => {
  const me = await auth(req);
  const body = await readBody(req);
  if (!['uz', 'ru', 'en'].includes(body.lang)) { throw new HttpError(400, 'bad lang'); }
  await q('UPDATE users SET lang=$2, lang_set=TRUE WHERE id=$1', [me.id, body.lang]);
  if (me.web) { webNames.delete(me.id); }
  log(me, 'lang', null, { lang: body.lang });
  return { ok: true };
});

route('POST', '/api/notify-ok', async (req) => {
  const me = await auth(req);
  await q('UPDATE users SET can_notify=TRUE WHERE id=$1', [me.id]);
  log(me, 'notify_ok');
  return { ok: true };
});

// ── Viloyatlar archasi (src/regions.js) ──
// the race is the same for everyone and changes every 10 s at most: phones may reuse an answer for 10 s
route('GET', '/api/regions', async () => Object.assign({ __cache: 'public, max-age=10' }, Regions.board()));
route('POST', '/api/region', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  try { return await Regions.choose(me.id, Number(b.id)); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});

// ── paying by card (src/pay.js): the checkout's numbers, a receipt picture, and the tree style ──
// website visitors pay the same way (Dec 2026): the admin approves in the bot as usual, and the website shows the answer
// the next time it opens (src/pay.js state().last), since the bot can't write to someone without Telegram
route('GET', '/api/pay', async (req) => {
  const me = await auth(req);
  return Pay.state(me.id);
});
route('POST', '/api/pay/stars', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  try { return await Pay.starsLink(me.id, String(b.item || '')); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});
route('POST', '/api/pay/payme', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  try { return await Payme.link(me.id, String(b.item || ''), me.id > 0 ? 'https://t.me/' + BOT_USERNAME + '?start=paid' : APP_URL + '/?paid=1'); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});
route('POST', '/api/pay/click', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  try { return await Click.link(me.id, String(b.item || ''), me.id > 0 ? 'https://t.me/' + BOT_USERNAME + '?start=paid' : APP_URL + '/?paid=1'); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});
route('POST', '/api/pay/receipt', async (req) => {
  const me = await auth(req);
  const b = await readBody(req, 2.4e6);
  try { return await Pay.receipt(me, b); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});
// ── Yangi yil maktublari in the app (src/letters.js; the same letters as in the bot) ──
// :id in the path can't carry a web visitor's negative id (the router only matches [A-Za-z0-9] there), so the app
// passes it as ?id= instead; the old path form is kept for the bot's own links, which are always positive Telegram ids.
route('GET', '/api/letters/to/:id', async (req, m) => {
  const me = await auth(req);
  const to = Number(m.id) || 0;
  const u = (await q('SELECT first_name FROM users WHERE id=$1', [to])).rows[0];
  if (!u) { throw new HttpError(404, 'nobody'); }
  Letters.visit(me.id, to);
  return { name: u.first_name };
});
route('GET', '/api/letters/to', async (req) => {
  const me = await auth(req);
  const to = Number(new URL(req.url, 'http://x').searchParams.get('id')) || 0;
  const u = (await q('SELECT first_name FROM users WHERE id=$1', [to])).rows[0];
  if (!u) { throw new HttpError(404, 'nobody'); }
  Letters.visit(me.id, to);
  return { name: u.first_name };
});
route('GET', '/api/letters', async (req) => {
  const me = await auth(req);
  return Letters.box(me.id);
});
route('POST', '/api/letters', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  // "u<id>": writeTo() in public/moments.js. A website/Instagram recipient's own id is negative, same as nlParam
  // in public/app.js's boot() - both need the optional '-' or a web box owner's own link can't be written to.
  const to = b.to === 'me' ? me.id : /^u-?\d{3,15}$/.test(String(b.to)) ? Number(String(b.to).slice(1)) : Number((await getTree(String(b.to || ''))).owner_id);
  try { return await Letters.write({ id: me.id, first_name: me.name }, to, b.text, { peek: b.peek !== false }); } catch (e) { throw new HttpError(e.status || 500, e.code || e.message); }
});
// the box owner: take a letter out of the box, or report it (out of the box, and the admins are told)
route('POST', '/api/letters/:id/hide', async (req, m) => {
  const me = await auth(req);
  try { return await Letters.hide(me.id, Number(m.id)); } catch (e) { throw new HttpError(e.status || 500, e.code || e.message); }
});
route('POST', '/api/letters/:id/report', async (req, m) => {
  const me = await auth(req);
  try { return await Letters.report(me.id, Number(m.id)); } catch (e) { throw new HttpError(e.status || 500, e.code || e.message); }
});
// Archa 2026: "tell me when it opens"
route('POST', '/api/wrap/notify', async (req) => {
  const me = await auth(req);
  await q('INSERT INTO wrap_wait (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
  log(me, 'wrap_wait', null, null);
  return { ok: true };
});
// a reward ad (AdsGram) watched to the end in the app: one tree style for 24 hours (src/pay.js adReward)
route('POST', '/api/ad/reward', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  try { return await Pay.adReward(me.id, b.item); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});
route('POST', '/api/skin', async (req) => {
  const me = await auth(req);
  const b = await readBody(req);
  try { return await Pay.setSkin(me.id, b.skin); } catch (e) { throw new HttpError(e.status || 500, e.message); }
});

// ── must-join: before making their own tree, a person must be subscribed to a channel the admin picks.
// Switched on/off from the bot (/join @channel, /join off). If Telegram can't tell us, people are let through.
let BOT_ID = Number(String(process.env.BOT_TOKEN || '').split(':')[0]) || 0;
let JOIN = null; // { chat: '@name', title, url }
let IGF = null; // Instagram username website players are asked to follow before making a tree (admin /igfollow)
const joinedUntil = new Map(); // userId → time we trust "is a member" until
const gated = new Set();       // users who saw the gate, to count who joined because of it
// the admin's own channel first, then any paid partner channel (src/partners.js), one at a time
async function joinCheck(me) {
  const r = await ownJoinCheck(me);
  if (!r.ok || me.web) { return r; }
  return (await Partners.gate(me.id).catch(() => null)) || r;
}
const gateOn = () => !!JOIN || Partners.active();
async function ownJoinCheck(me) {
  const j = JOIN; // the admin can switch the gate off while we wait for Telegram, so keep our own copy
  if (!j || me.web) { return { ok: true }; }
  if ((joinedUntil.get(me.id) || 0) > Date.now()) { return { ok: true }; }
  const r = await tg.call('getChatMember', { chat_id: j.chat, user_id: me.id });
  // bot not admin there / Telegram hiccup / PARTICIPANT_ID_INVALID (Telegram can't see that person in the channel):
  // never block on our own problem, and don't ask Telegram again for 30 min (thousands of these a minute at peak)
  if (!r.ok) { joinedUntil.set(me.id, Date.now() + 30 * 60000); return { ok: true }; }
  const st = r.result.status;
  const member = ['member', 'administrator', 'creator'].includes(st) || (st === 'restricted' && r.result.is_member);
  if (member) {
    joinedUntil.set(me.id, Date.now() + 30 * 60000);
    if (gated.delete(me.id)) { log(me, 'join_ok', null, { channel: j.chat }); }
    return { ok: true };
  }
  if (!JOIN) { return { ok: true }; } // switched off meanwhile: nobody is held back
  if (!gated.has(me.id)) { gated.add(me.id); log(me, 'join_gate', null, { channel: j.chat }); }
  return { ok: false, channel: j.title, url: j.url };
}
route('GET', '/api/join', async (req) => joinCheck(await auth(req)));

// ── trees in channels (src/channels.js): the app's "📢 post to my channel" sheet ──
route('GET', '/api/channels', async (req) => { const me = await auth(req); if (me.web) { throw new HttpError(403, 'telegram only'); } return Channels.mine(me.id); });
route('POST', '/api/channels/intent', async (req) => { const me = await auth(req); if (me.web) { throw new HttpError(403, 'telegram only'); } return Channels.intent(me.id); });
route('POST', '/api/channels/post', async (req) => {
  const me = await auth(req);
  if (me.web) { throw new HttpError(403, 'telegram only'); }
  const b = await readBody(req);
  return Channels.postFromApp(me.id, Number(b.id));
});

/** A tree's questions from the app: Q_MIN..Q_MAX different questions, each with one of its options picked. */
function treeQuestions(answers) {
  answers = Array.isArray(answers) ? answers : [];
  if (answers.length < Q_MIN || answers.length > Q_MAX) { throw new HttpError(400, `need ${Q_MIN}-${Q_MAX} answers`); }
  const seen = new Set();
  return answers.map((x) => {
    const id = Number(x && x.q), a = Number(x && x.a);
    const n = QUESTIONS.optionCount(id);
    if (!n || seen.has(id) || !Number.isInteger(a) || a < 0 || a >= n) { throw new HttpError(400, 'bad answer'); }
    seen.add(id); return { q: id, a };
  });
}

route('POST', '/api/trees', async (req) => {
  const me = await auth(req);
  const body = await readBody(req);
  const j = await joinCheck(me);
  if (!j.ok) { throw new HttpError(428, 'join the channel first'); }
  const name = clean(body.name || me.name, NAME_MAX);
  const lang = ['uz', 'ru', 'en'].includes(body.lang) ? body.lang : me.lang;
  const qs = treeQuestions(body.answers);
  if (!name) { throw new HttpError(400, 'name required'); }
  // SELECT *: works before the round columns exist too (6 Dec: the migration couldn't get its lock and every new tree failed)
  const existing = (await q('SELECT * FROM trees WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', [me.id])).rows[0];
  // round 2 (and 3, …): a new tree with new questions for the same owner; the round before stays as it was
  const round2 = body.round2 && existing ? existing : null;
  if (existing && !round2) { throw new HttpError(409, 'you already have a tree'); }
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    try {
      // only round 2+ names the round columns, so a first tree never depends on them
      if (round2) {
        await q('INSERT INTO trees (code, owner_id, owner_name, lang, questions, short_code, prev_id, round) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [code, me.id, name, lang, JSON.stringify(qs), await newShortCode(), round2.id, (Number(round2.round) || 1) + 1]);
      } else {
        await q('INSERT INTO trees (code, owner_id, owner_name, lang, questions, short_code) VALUES ($1,$2,$3,$4,$5,$6)',
          [code, me.id, name, lang, JSON.stringify(qs), await newShortCode()]);
      }
      if (round2) {
        await q('UPDATE trees SET next_code=$2 WHERE id=$1', [round2.id, code]);
        treeCache.delete(round2.code);
        log(me, 'round_create', code, { round: (Number(round2.round) || 1) + 1, from: round2.code, n: qs.length });
        return { code };
      }
      log(me, 'tree_create', code, { name, lang, n: qs.length });
      Channels.treeMade(me.id);
      Regions.credit(me.id);
      return { code };
    } catch (e) { if (e.code !== '23505') { throw e; } }
  }
  throw new HttpError(500, 'could not create');
});

route('GET', '/api/trees/:code', async (req, m) => treeView(await auth(req), m.code));

// the round before this one (its code, and every question asked in it and the rounds before it)
async function prevRound(id) {
  const out = { code: null, used: [] };
  for (let i = 0; id && i < 20; i++) {
    const r = (await q('SELECT id, code, prev_id, questions, deleted_at FROM trees WHERE id=$1', [id])).rows[0];
    if (!r) { break; }
    if (!out.code && !r.deleted_at) { out.code = r.code; }
    for (const x of r.questions) { out.used.push(x.q); }
    id = r.prev_id;
  }
  return out;
}

async function treeView(me, code) {
  const t = await getTree(code);
  const isOwner = Number(t.owner_id) === me.id;
  const rows = await board(t.id);
  const mine = (await q('SELECT answers, score, finished_at, wish, reply, qorder, retried, revealed FROM plays WHERE tree_id=$1 AND user_id=$2', [t.id, me.id])).rows[0];
  const rescored = !!(mine && mine.finished_at && t.edited_at && t.edited_at > mine.finished_at);
  const meRow = rows.find((r) => Number(r.user_id) === me.id);
  const letters = isOwner ? await Letters.count(me.id).catch(() => 0) : undefined; // the 📬 number on the owner's letter box
  if (!isOwner && me.id) { log(me, 'tree_view', t.code, { owner: t.owner_name, players: rows.length }); }
  const N = t.questions.length;
  // the owner may still swap questions while nobody has started the quiz (no scores to break)
  const fresh = isOwner && !rows.length ? !(await q('SELECT 1 FROM plays WHERE tree_id=$1 LIMIT 1', [t.id])).rows[0] : false;
  const prev = t.prev_id ? await prevRound(t.prev_id) : null;
  // scores go out as branches (0-10, what the tree, the colours and the texts use); pts and of are the real count
  return {
    tree: { code: t.code, short: t.short_code, ownerName: t.owner_name, lang: t.lang, questions: t.questions.map((x) => x.q), mine: isOwner ? t.questions.map((x) => x.a) : undefined,
      of: N, round: Number(t.round) || 1, next: t.next_code || undefined, prev: prev ? prev.code : undefined, canSwap: fresh || undefined,
      used: isOwner && prev ? prev.used : undefined, // questions already asked in earlier rounds: round 2 picks others
      crown: M2.isWho(t.owner_id) || undefined, // the milestone player's tree (MILLION_N)
      skin: Pay.skinOf(t.owner_id) || undefined }, // the style the owner picked (src/pay.js)
    isOwner, letters,
    link: me.web ? `${SHARE_URL}/t/${t.code}` : deepLink(t.code),
    webLink: `${SHARE_URL}/t/${t.code}`,
    you: mine ? { progress: mine.answers.length, answers: mine.answers, score: branchOf(mine.score, N), pts: mine.score, finished: !!mine.finished_at, wish: mine.wish, reply: mine.reply, rank: meRow ? meRow.rank : null, rescored,
      // one retry, as long as they haven't looked at the owner's answers
      retried: mine.retried, canRetry: !!mine.finished_at && !mine.retried && !mine.revealed,
      reveal: mine.finished_at && mine.revealed ? revealOf(t, mine) : undefined } : null,
    board: rows.map((r) => ({
      id: r.id, name: r.name, score: branchOf(r.score, N), pts: r.score, rank: r.rank, you: Number(r.user_id) === me.id, re: r.retried || undefined, // 🔁 second try
      hasWish: !!r.wish, wish: isOwner || Number(r.user_id) === me.id ? r.wish : undefined,
      reply: isOwner || Number(r.user_id) === me.id ? r.reply : undefined
    }))
  };
}

const webStarts = new Map(); // tree|ip|browser → times a new web player started there (last 24h)
// each friend's question order, kept from the start of their game: every answer used to read it first (two queries
// per answer, ten answers a game). Changes only at the start and on a retry, both here
const qorders = new Map();
const QO_TTL = 30 * 60000;
function rememberOrder(treeId, userId, order) {
  trim(qorders, 200000);
  qorders.set(treeId + '|' + userId, { o: order, at: Date.now() });
}
route('POST', '/api/trees/:code/start', async (req, m) => {
  const me = await auth(req);
  const sb = await readBody(req).catch(() => ({})); // { ch }: the channel post they came from, if any
  const t = await getTree(m.code);
  if (Number(t.owner_id) === me.id) { throw new HttpError(403, 'this is your own tree'); }
  // must-join: the first game is free; a second friend's tree needs the channel
  if (gateOn()) {
    const g = (await q(`SELECT EXISTS (SELECT 1 FROM plays WHERE tree_id=$1 AND user_id=$2) AS here,
                               EXISTS (SELECT 1 FROM plays WHERE user_id=$2 AND finished_at IS NOT NULL) AS played`, [t.id, me.id])).rows[0];
    if (!g.here && g.played && !(await joinCheck(me)).ok) { throw new HttpError(428, 'join the channel first'); }
  }
  if (me.web) {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    // connection + exact browser string (Instagram's includes phone model and app build): mobile networks share one
    // address among many people, so the address alone would block real friends
    const k = t.id + '|' + ip + '|' + crypto.createHash('md5').update(String(req.headers['user-agent'] || '')).digest('hex').slice(0, 12), list = (webStarts.get(k) || []).filter((x) => Date.now() - x < 86400000);
    const has = (await q('SELECT 1 FROM plays WHERE tree_id=$1 AND user_id=$2', [t.id, me.id])).rows[0];
    if (!has) {
      if (list.length >= 6) { throw new HttpError(429, 'too many players from this device'); }
      list.push(Date.now()); webStarts.set(k, list);
      trim(webStarts, 100000);
    }
  }
  // every friend gets the questions in their own order, so "press the 2nd button on question 3" can't be passed around
  const order = shuffle([...Array(t.questions.length).keys()]);
  // one query for a new game and for coming back to one (it used to be an insert and then a read)
  const p = (await q(`INSERT INTO plays (tree_id, user_id, name, qorder) VALUES ($1,$2,$3,$4)
                      ON CONFLICT (tree_id, user_id) DO UPDATE SET qorder = COALESCE(plays.qorder, EXCLUDED.qorder)
                      RETURNING answers, score, finished_at, qorder, (xmax = 0) AS fresh`, [t.id, me.id, me.name, JSON.stringify(order)])).rows[0];
  if (p.fresh && Number(sb.ch) > 0 && !me.web) { Channels.playStarted(t.id, me.id, Number(sb.ch)).catch((e) => console.warn('[channels] play', e.message)); }
  const ord = p.qorder || t.questions.map((_, i) => i);
  rememberOrder(t.id, me.id, ord);
  log(me, p.answers.length ? 'play_resume' : 'play_start', t.code, { owner: t.owner_name, progress: p.answers.length || undefined });
  return { questions: ord.map((i) => t.questions[i].q), progress: p.answers.length, score: p.score, finished: !!p.finished_at };
});

function revealOf(t, p) {
  return p.answers.map((o, k) => { const tq = t.questions[(p.qorder || [])[k] ?? k]; return { q: tq.q, owner: tq.a, you: o }; });
}

/** The friend looks at the owner's answers. After this, no retry. */
route('POST', '/api/trees/:code/reveal', async (req, m) => {
  const me = await auth(req);
  if (gateOn() && !(await joinCheck(me)).ok) { throw new HttpError(428, 'join the channel first'); }
  const t = await getTree(m.code);
  const p = (await q('UPDATE plays SET revealed=TRUE WHERE tree_id=$1 AND user_id=$2 AND finished_at IS NOT NULL RETURNING answers, qorder', [t.id, me.id])).rows[0];
  if (!p) { throw new HttpError(409, 'finish first'); }
  log(me, 'reveal', t.code, { owner: t.owner_name });
  return { reveal: revealOf(t, p) };
});

/** One more go: same questions in a new order, score starts from zero, the wish stays.
 *  Not free (feedback, 5 Dec: a second try after seeing which answers were wrong scored 6.5 on average against 4.9,
 *  three times as often 8+): it opens after RETRY_FRIENDS friends came in through your invite link, or with Pro.
 *  The new score shows with 🔁 on the tree and in channel posts, so everyone sees it was a second try. */
const RETRY_FRIENDS = 3;
route('POST', '/api/trees/:code/retry', async (req, m) => {
  const me = await auth(req);
  if (gateOn() && !(await joinCheck(me)).ok) { throw new HttpError(428, 'join the channel first'); }
  const t = await getTree(m.code);
  // a bought "one more try" (src/pay.js 'retry') is used here, and given back if the retake can't happen
  let credit = false;
  if (!me.web) {
    const [friends, pro] = await Promise.all([cardFriends(me.id), Pay.has(me.id, 'pro').catch(() => false)]);
    if (friends < RETRY_FRIENDS && !pro && !(credit = await Pay.useRetry(me.id).catch(() => false))) { return { locked: true, need: RETRY_FRIENDS, have: friends, link: inviteLink(me.id) }; }
  } else if (!(await Pay.has(me.id, 'pro').catch(() => false)) && !(credit = await Pay.useRetry(me.id).catch(() => false))) {
    return { locked: true, need: RETRY_FRIENDS, have: 0, web: true }; // on the website: Pro or one retake (friends count only in Telegram)
  }
  const order = shuffle([...Array(t.questions.length).keys()]);
  const p = (await q(`UPDATE plays SET answers='[]', score=0, finished_at=NULL, retried=TRUE, qorder=$3
                      WHERE tree_id=$1 AND user_id=$2 AND finished_at IS NOT NULL AND NOT retried AND NOT revealed RETURNING score`, [t.id, me.id, JSON.stringify(order)])).rows[0];
  if (!p) { if (credit) { await Pay.giveBackRetry(me.id).catch(() => {}); } throw new HttpError(409, 'no retry left'); }
  rememberOrder(t.id, me.id, order);
  dropBoard(t.id);
  log(me, 'retry', t.code, { owner: t.owner_name, paid: credit || undefined });
  return { questions: order.map((i) => t.questions[i].q), progress: 0, score: 0 };
});

// 🏆 the trees with the most friends: the top 100 (read every 3 minutes) and the visitor's own place
route('GET', '/api/top', async (req) => {
  const me = await auth(req);
  return Top.board(me.id);
});

route('POST', '/api/trees/:code/answer', async (req, m) => {
  const me = await auth(req);
  const body = await readBody(req);
  const t = await getTree(m.code);
  const i = Number(body.i), o = Number(body.o);
  if (!Number.isInteger(i) || i < 0 || i >= t.questions.length) { throw new HttpError(400, 'bad index'); }
  const key = t.id + '|' + me.id, kept = qorders.get(key);
  let ord = kept && Date.now() - kept.at < QO_TTL ? kept.o : null;
  if (!ord) {
    const pl = (await q('SELECT qorder FROM plays WHERE tree_id=$1 AND user_id=$2', [t.id, me.id])).rows[0];
    if (!pl) { throw new HttpError(409, 'not started'); }
    ord = pl.qorder || t.questions.map((_, k) => k);
    rememberOrder(t.id, me.id, ord);
  }
  const tq = t.questions[ord[i] ?? i];
  if (!Number.isInteger(o) || o < 0 || o >= QUESTIONS.optionCount(tq.q)) { throw new HttpError(400, 'bad option'); }
  const correct = tq.a === o;
  // only the next unanswered question can be answered: no going back, no double submits
  // the last answer also closes the game, in the same write (it used to be a second update)
  const r = await q(`UPDATE plays SET answers = answers || $3::jsonb, score = score + $4,
                       finished_at = CASE WHEN jsonb_array_length(answers) + 1 >= $6 THEN now() ELSE finished_at END
                     WHERE tree_id=$1 AND user_id=$2 AND finished_at IS NULL AND jsonb_array_length(answers)=$5
                     RETURNING id, score, jsonb_array_length(answers) AS n, retried`, [t.id, me.id, JSON.stringify([o]), correct ? 1 : 0, i, t.questions.length]);
  if (!r.rows[0]) { qorders.delete(key); throw new HttpError(409, 'already answered'); }
  const out = { correct }; // the right answer is never revealed, so it can't be passed on
  // single answers aren't logged anymore (10 rows per game); the play row already holds every answer
  if (r.rows[0].n === t.questions.length) { qorders.delete(key); out.result = await playDone(t, me, r.rows[0]); }
  return out;
});

/** A finished play: the board, the owner's message, channels and regions (the last answer, or Finish on a long quiz). */
async function playDone(t, me, play) {
  dropBoard(t.id);
  const rows = await board(t.id);
  let meRow = rows.find((x) => Number(x.user_id) === me.id);
  if (!meRow) { meRow = (await boardFresh(t.id).catch(() => [])).find((x) => Number(x.user_id) === me.id); }
  if (!meRow) {
    // database stumbling: place them from the score we already have (a retry would be refused as answered twice)
    const sc = play.score, above = rows.filter((x) => x.score > sc).length;
    meRow = { score: sc, rank: above + 1 };
    rows.push(meRow);
  }
  const result = { score: meRow.score, rank: meRow.rank, total: rows.length };
  Top.set(t.id, rows.length);
  // the third friend: the owner is shown their tree as a channel post, one tap from posting it (src/channels.js)
  if (rows.length === 3) { Channels.nudge(t); }
  log(me, 'play_finish', t.code, { owner: t.owner_name, score: meRow.score, rank: meRow.rank, of: rows.length });
  notifyOwner(play.id).catch((e) => console.warn('[notify]', e.message));
  Channels.playFinished(t.id);
  if (!play.retried) { Regions.credit(me.id); } // a second go on the same tree lights nothing new
  return result;
}

// Finish early on a long quiz (more than 10 questions) once 10 are answered: the questions left count as wrong, and the
// play is closed for good (no coming back to the rest), so stopping early never scores better than going on.
const FINISH_AFTER = 10;
route('POST', '/api/trees/:code/finish', async (req, m) => {
  const me = await auth(req);
  const t = await getTree(m.code);
  const N = t.questions.length;
  if (N <= FINISH_AFTER) { throw new HttpError(400, 'answer them all'); }
  const r = await q(`UPDATE plays SET finished_at=now() WHERE tree_id=$1 AND user_id=$2 AND finished_at IS NULL AND jsonb_array_length(answers) >= $3
                     RETURNING id, score, jsonb_array_length(answers) AS n, retried`, [t.id, me.id, FINISH_AFTER]);
  if (!r.rows[0]) { throw new HttpError(409, 'not yet'); }
  qorders.delete(t.id + '|' + me.id);
  log(me, 'play_early', t.code, { n: r.rows[0].n, of: N });
  return { result: await playDone(t, me, r.rows[0]) };
});

route('POST', '/api/trees/:code/wish', async (req, m) => {
  const me = await auth(req);
  const body = await readBody(req);
  const t = await getTree(m.code);
  const wish = clean(body.text, WISH_MAX) || null;
  if (!wish) { return { ok: true }; }
  const r = await q(`UPDATE plays SET wish=$3 WHERE tree_id=$1 AND user_id=$2 AND finished_at IS NOT NULL AND wish IS NULL RETURNING id, name`, [t.id, me.id, wish]);
  if (r.rows[0]) { dropBoard(t.id); log(me, 'wish', t.code, { owner: t.owner_name, text: wish }); notifyWish(t.id, r.rows[0].name, wish, r.rows[0].id).catch((e) => console.warn('[notify]', e.message)); }
  return { ok: !!r.rows[0] };
});

route('POST', '/api/trees/:code/reply', async (req, m) => {
  const me = await auth(req);
  const body = await readBody(req);
  const t = await getTree(m.code);
  if (Number(t.owner_id) !== me.id) { throw new HttpError(403, 'not yours'); }
  const pl = (await q('SELECT id FROM plays WHERE id=$1 AND tree_id=$2', [Number(body.playId), t.id])).rows[0];
  if (!pl) { throw new HttpError(404, 'no such player'); }
  const delivered = await saveReply(pl.id, me.id, body.text);
  return { ok: true, delivered };
});

// the owner changes their own answers: same questions, every friend re-scored against the new answers
route('POST', '/api/trees/:code/answers', async (req, m) => {
  const me = await auth(req);
  const body = await readBody(req);
  const t = await getTree(m.code);
  if (Number(t.owner_id) !== me.id) { throw new HttpError(403, 'not yours'); }
  const a = Array.isArray(body.answers) ? body.answers.map(Number) : [];
  if (a.length !== t.questions.length) { throw new HttpError(400, 'need all answers'); }
  const qs = t.questions.map((x, i) => {
    if (!Number.isInteger(a[i]) || a[i] < 0 || a[i] >= QUESTIONS.optionCount(x.q)) { throw new HttpError(400, 'bad answer'); }
    return { q: x.q, a: a[i] };
  });
  await q('UPDATE trees SET questions=$2, edited_at=now() WHERE id=$1', [t.id, JSON.stringify(qs)]);
  const plays = (await q('SELECT id, answers, qorder FROM plays WHERE tree_id=$1', [t.id])).rows;
  for (const p of plays) {
    const ord = p.qorder || qs.map((_, i) => i);
    const score = p.answers.reduce((n, o, k) => n + (qs[ord[k]] && qs[ord[k]].a === o ? 1 : 0), 0);
    await q('UPDATE plays SET score=$2 WHERE id=$1', [p.id, score]);
  }
  treeCache.delete(t.code); dropBoard(t.id);
  log(me, 'answers_edit', t.code, { rescored: plays.length });
  return { ok: true, rescored: plays.length };
});

// the owner swaps questions (or changes how many there are) while nobody has started the quiz yet
route('POST', '/api/trees/:code/questions', async (req, m) => {
  const me = await auth(req);
  const body = await readBody(req);
  const t = await getTree(m.code);
  if (Number(t.owner_id) !== me.id) { throw new HttpError(403, 'not yours'); }
  const qs = treeQuestions(body.answers);
  const r = await q(`UPDATE trees SET questions=$2, edited_at=now() WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM plays WHERE tree_id=$1) RETURNING id`, [t.id, JSON.stringify(qs)]);
  if (!r.rows[0]) { throw new HttpError(409, 'someone already played'); }
  treeCache.delete(t.code); dropBoard(t.id);
  log(me, 'questions_swap', t.code, { n: qs.length });
  return { ok: true };
});

route('DELETE', '/api/trees/:code', async (req, m) => {
  const me = await auth(req);
  const t = await getTree(m.code);
  if (Number(t.owner_id) !== me.id) { throw new HttpError(403, 'not yours'); }
  await q('UPDATE trees SET deleted_at=now() WHERE id=$1', [t.id]);
  // taking down round 2 opens round 1 again: its link no longer points at a round that is gone
  if (t.prev_id) {
    const pr = (await q('UPDATE trees SET next_code=NULL WHERE id=$1 AND next_code=$2 RETURNING code', [t.prev_id, t.code])).rows[0];
    if (pr) { treeCache.delete(pr.code); }
  }
  Top.drop(t.id);
  ownerCache.delete(String(t.id));
  treeCache.delete(t.code); dropBoard(t.id);
  log(me, 'tree_delete', t.code);
  return { ok: true };
});

// ── admin ────────────────────────────────────────────────────────────────────
// ── Admin lives on its own web page (/admin) behind a password, not inside the bot.
// A signed cookie keeps you logged in for 30 days; changing ADMIN_PASSWORD logs everyone out.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_KEY = crypto.createHash('sha256').update('archa-admin|' + ADMIN_PASSWORD + '|' + (process.env.BOT_TOKEN || '')).digest();
const ADMIN_COOKIE = 'archa_adm';
const ADMIN_DAYS = 30;
function adminToken(exp) { return exp + '.' + crypto.createHmac('sha256', ADMIN_KEY).update(String(exp)).digest('hex'); }
function readCookie(req, name) {
  const m = new RegExp('(?:^|;\\s*)' + name + '=([^;]+)').exec(String(req.headers.cookie || ''));
  return m ? decodeURIComponent(m[1]) : '';
}
function adminCookieOk(req) {
  if (!ADMIN_PASSWORD) { return false; }
  const v = readCookie(req, ADMIN_COOKIE), [exp] = v.split('.');
  if (!exp || Number(exp) < Date.now()) { return false; }
  const want = Buffer.from(adminToken(exp)), got = Buffer.from(v);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
async function admin(req) {
  if (!adminCookieOk(req)) { throw new HttpError(401, 'log in'); }
  const id = Number([...ADMIN_IDS][0] || 0);
  return { id, name: 'Admin', lang: 'uz', username: null };
}
const loginTries = new Map(); // ip → [times]
route('POST', '/api/admin/login', async (req) => {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const recent = (loginTries.get(ip) || []).filter((t) => Date.now() - t < 10 * 60000);
  if (recent.length >= 6) { throw new HttpError(429, 'too many tries, wait 10 minutes'); }
  recent.push(Date.now()); loginTries.set(ip, recent);
  if (loginTries.size > 5000) { loginTries.clear(); }
  const body = await readBody(req, 2000);
  const a = crypto.createHash('sha256').update(String(body.password || '')).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  if (!ADMIN_PASSWORD || !crypto.timingSafeEqual(a, b)) { throw new HttpError(403, 'wrong password'); }
  loginTries.delete(ip);
  const exp = Date.now() + ADMIN_DAYS * 86400000;
  return { ok: true, __cookie: `${ADMIN_COOKIE}=${encodeURIComponent(adminToken(exp))}; Path=/; Max-Age=${ADMIN_DAYS * 86400}; HttpOnly; Secure; SameSite=Strict` };
});
route('GET', '/api/admin/me', async (req) => { await admin(req); return { ok: true }; });
route('POST', '/api/admin/logout', async () => ({ ok: true, __cookie: `${ADMIN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict` }));
const TODAY = "(now() AT TIME ZONE 'Asia/Tashkent')::date";
const DAY = (col) => `(${col} AT TIME ZONE 'Asia/Tashkent')::date`;

// The overview is heavy (it reads big tables for seconds), so it is recounted at most every 10 minutes, only while
// someone has looked at it lately, and never while players are queuing for the database. The admin gets the last copy at once.
let statsCache = null, statsAt = 0, statsBusy = null, statsWanted = 0;
let statsFailAt = 0;
function refreshStats() {
  if (!statsBusy && Date.now() - statsFailAt < 180000) { return Promise.reject(new Error('stats resting after a failure')); }
  // its queries read big tables for seconds; while players are queuing for the database they wait
  if (!statsBusy && statsCache && pool.waitingCount > 5) { return Promise.reject(new Error('stats waiting for a quieter moment')); }
  if (!statsBusy) { statsBusy = adminStats().then((r) => { statsCache = r; statsAt = Date.now(); return r; }, (e) => { statsFailAt = Date.now(); throw e; }).finally(() => { statsBusy = null; }); }
  return statsBusy;
}
route('GET', '/api/admin/stats', async (req) => {
  await admin(req);
  statsWanted = Date.now();
  if (statsCache) {
    if (Date.now() - statsAt > 600000) { refreshStats().catch(() => {}); }
    return { ...statsCache, asOf: statsAt };
  }
  // first count after a restart: wait a few seconds at most, then say it's still counting
  const first = refreshStats();
  first.catch((e) => console.warn('[stats]', e.message));
  const r = await Promise.race([first.catch(() => null), new Promise((ok) => setTimeout(() => ok(null), 6000))]);
  return r ? { ...r, asOf: statsAt } : { warming: true };
});
// recount at most every 10 minutes, and only while the admin panel was opened in the last 5 minutes
setInterval(() => { if (Date.now() - statsWanted < 5 * 60000 && Date.now() - statsAt > 595000) { refreshStats().catch(() => {}); } }, 30000); // every 10 minutes at most
async function adminStats() {
  // these read whole tables (2M+ users, millions of plays) and can take up to two minutes: run them on the
  // dedicated side connection (see sideQuery in db.js), not a slot from the 26-connection pool that serves
  // real traffic — the same fix PR #78 made for nudgeSweep/runBroadcast/audienceCount.
  return await adminStatsOn((sql, p) => sideQuery(sql, p));
}
async function adminStatsOn(q) {
  const one = async (sql, p) => (await q(sql, p)).rows[0];
  const totals = await one(`SELECT
      (SELECT count(*) FROM users)::int AS users,
      (SELECT count(*) FROM trees WHERE deleted_at IS NULL)::int AS trees,
      (SELECT count(*) FROM trees)::int AS trees_all,
      (SELECT count(*) FROM plays)::int AS plays_started,
      (SELECT count(*) FROM plays WHERE finished_at IS NOT NULL)::int AS plays_finished,
      (SELECT count(*) FROM plays WHERE wish IS NOT NULL)::int AS wishes,
      (SELECT round(avg(score)::numeric, 1) FROM plays WHERE finished_at IS NOT NULL) AS avg_score,
      (SELECT coalesce(sum(n), 0) FROM stat_days WHERE type='share')::int AS shares,
      (SELECT coalesce(sum(n), 0) FROM stat_days WHERE type='story')::int AS stories,
      (SELECT count(*) FROM users WHERE can_notify)::int AS can_notify,
      (SELECT count(*) FROM users WHERE id < 0)::int AS web_users,
      (SELECT count(*) FROM users WHERE id < 0 AND created_at > now() - interval '24 hours')::int AS web_today,
      (SELECT count(*) FROM trees WHERE owner_id < 0 AND deleted_at IS NULL)::int AS web_trees,
      (SELECT count(*) FROM plays WHERE user_id < 0 AND finished_at IS NOT NULL)::int AS web_plays`);
  const today = await one(`SELECT
      (SELECT count(*) FROM users WHERE ${DAY('created_at')} = ${TODAY})::int AS new_users,
      (SELECT count(*) FROM users WHERE last_seen IS NOT NULL AND ${DAY('last_seen')} = ${TODAY})::int AS active,
      (SELECT count(*) FROM trees WHERE ${DAY('created_at')} = ${TODAY})::int AS trees,
      (SELECT count(*) FROM plays WHERE finished_at IS NOT NULL AND ${DAY('finished_at')} = ${TODAY})::int AS plays,

      (SELECT count(*) FROM users WHERE last_seen > now() - interval '5 minutes')::int AS online`);
  const funnel = await one(`SELECT
      (SELECT count(*) FROM users)::int AS opened,
      (SELECT count(DISTINCT owner_id) FROM trees)::int AS made_tree,
      (SELECT coalesce(sum(n), 0) FROM stat_days WHERE type IN ('share','story','insta'))::int AS shared,
      (SELECT count(DISTINCT user_id) FROM plays WHERE finished_at IS NOT NULL)::int AS played,
      (SELECT count(*) FROM users WHERE source IS NOT NULL AND source <> 'direct')::int AS via_link,
      (SELECT count(*) FROM users u WHERE source IS NOT NULL AND source <> 'direct' AND EXISTS (SELECT 1 FROM trees t WHERE t.owner_id=u.id AND t.deleted_at IS NULL))::int AS via_link_made_tree,
      (SELECT count(*) FROM users WHERE nudged_at IS NOT NULL)::int AS nudged,
      (SELECT count(*) FROM users u WHERE nudged_at IS NOT NULL AND EXISTS (SELECT 1 FROM trees t WHERE t.owner_id=u.id AND t.deleted_at IS NULL AND t.created_at > u.nudged_at))::int AS nudged_made_tree`);
  const langs = (await q('SELECT lang, count(*)::int AS n FROM users GROUP BY lang ORDER BY n DESC')).rows;
  // one pass per table instead of fourteen
  const days = (await q(`WITH d AS (SELECT generate_series(${TODAY} - 13, ${TODAY}, interval '1 day')::date AS d),
      u AS (SELECT ${DAY('created_at')} AS d, count(*)::int n FROM users WHERE created_at > now() - interval '15 days' GROUP BY 1),
      t AS (SELECT ${DAY('created_at')} AS d, count(*)::int n FROM trees WHERE created_at > now() - interval '15 days' GROUP BY 1),
      p AS (SELECT ${DAY('finished_at')} AS d, count(*)::int n FROM plays WHERE finished_at > now() - interval '15 days' GROUP BY 1)
    SELECT d.d, coalesce(u.n,0) AS users, coalesce(t.n,0) AS trees, coalesce(p.n,0) AS plays
    FROM d LEFT JOIN u ON u.d=d.d LEFT JOIN t ON t.d=d.d LEFT JOIN p ON p.d=d.d ORDER BY d.d`)).rows;
  // biggest trees: count on plays alone, then look up just those ten trees
  const top = (await q(`WITH b AS (SELECT tree_id, count(*)::int AS players, count(wish)::int AS wishes FROM plays WHERE finished_at IS NOT NULL
                                   GROUP BY tree_id ORDER BY players DESC LIMIT 10)
    SELECT t.code, t.owner_name, t.owner_id, t.created_at, t.deleted_at IS NOT NULL AS deleted, b.players, b.wishes
    FROM b JOIN trees t ON t.id=b.tree_id ORDER BY b.players DESC`)).rows;
  // tabriknoma (greeting cards): bot cards are 'card_bot' events (one per drawing, so people count with DISTINCT),
  // invites are users whose source is 'i<inviter id>' (card links and invite buttons), premium opens at Art.UNLOCK
  const cards = await one(`SELECT
      (SELECT count(DISTINCT user_id) FROM events WHERE type='card_open_bot')::int AS opened,
      (SELECT count(DISTINCT user_id) FROM events WHERE type='card_bot')::int AS makers,
      (SELECT coalesce(sum(n), 0) FROM stat_days WHERE type='card_bot')::int AS drawings,
      (SELECT count(DISTINCT user_id) FROM events WHERE type='card_bot' AND ${DAY('at')} = ${TODAY})::int AS makers_today,
      (SELECT coalesce(sum(n), 0) FROM stat_days WHERE type='card_send')::int AS sends,
      (SELECT count(DISTINCT user_id) FROM events WHERE type='card_send')::int AS senders,
      (SELECT count(*) FROM card_invites)::int AS invited,
      (SELECT count(*) FROM card_invites WHERE ${DAY('at')} = ${TODAY})::int AS invited_today,
      (SELECT count(*) FROM users WHERE source ~ '^i[0-9]+$')::int AS invited_new,
      (SELECT count(*) FROM (SELECT inviter FROM card_invites GROUP BY inviter HAVING count(*) >= ${Cards.Art.UNLOCK}) x)::int AS unlocked,
      (SELECT count(*) FROM card_premium)::int AS paid,
      (SELECT coalesce(sum(stars), 0) FROM card_premium)::int AS stars,
      (SELECT count(DISTINCT user_id) FROM events WHERE type='card_make')::int AS web_makers,
      (SELECT coalesce(sum(n), 0) FROM stat_days WHERE type='card_share')::int AS web_shares`);
  cards.unlock = Cards.Art.UNLOCK;
  cards.designs = (await q(`SELECT data->>'design' AS design, count(DISTINCT user_id)::int AS people FROM events WHERE type='card_bot' GROUP BY 1 ORDER BY 2 DESC`)).rows;
  cards.inviters = (await q(`WITH i AS (SELECT inviter AS id, count(*)::int AS n FROM card_invites GROUP BY 1 ORDER BY 2 DESC LIMIT 5)
    SELECT i.id, i.n, u.first_name, u.username FROM i LEFT JOIN users u ON u.id=i.id ORDER BY i.n DESC`)).rows;
  return { totals, today, funnel, langs, days, top, cards };
}

route('GET', '/api/admin/events', async (req) => {
  await admin(req);
  const u = new URL(req.url, 'http://x').searchParams;
  const where = [], p = [];
  if (u.get('before')) { p.push(Number(u.get('before'))); where.push(`id < $${p.length}`); }
  if (u.get('after')) { p.push(Number(u.get('after'))); where.push(`id > $${p.length}`); }
  if (u.get('user')) { p.push(Number(u.get('user'))); where.push(`user_id = $${p.length}`); }
  if (u.get('type')) { p.push(String(u.get('type'))); where.push(`type = $${p.length}`); }
  const r = await q(`SELECT id, at, user_id, name, type, tree, data FROM events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 100`, p);
  return { events: r.rows };
});

route('GET', '/api/admin/users', async (req) => {
  await admin(req);
  const s = new URL(req.url, 'http://x').searchParams.get('q') || '';
  const r = await q(`SELECT u.id, u.first_name, u.username, u.lang, u.source, u.can_notify, u.created_at, u.last_seen,
      (SELECT code FROM trees t WHERE t.owner_id=u.id AND t.deleted_at IS NULL LIMIT 1) AS tree,
      (SELECT count(*) FROM plays p JOIN trees t ON t.id=p.tree_id WHERE t.owner_id=u.id AND p.finished_at IS NOT NULL)::int AS friends,
      (SELECT count(*) FROM plays p WHERE p.user_id=u.id AND p.finished_at IS NOT NULL)::int AS played
    FROM users u WHERE $1 = '' OR u.first_name ILIKE '%' || $1 || '%' OR u.username ILIKE '%' || $1 || '%' OR u.id::text = $1
    ORDER BY COALESCE(u.last_seen, u.created_at) DESC LIMIT 200`, [s.trim()]);
  return { users: r.rows };
});

route('GET', '/api/admin/trees', async (req) => {
  await admin(req);
  const u = new URL(req.url, 'http://x').searchParams;
  const term = (u.get('q') || '').trim(), sort = u.get('sort') || 'players', offset = Math.max(0, Number(u.get('offset')) || 0);
  const where = [], p = [];
  if (term) { p.push(term); where.push(`(t.owner_name ILIKE '%' || $${p.length} || '%' OR t.code = $${p.length} OR t.short_code::text = $${p.length} OR ow.username ILIKE '%' || $${p.length} || '%')`); }
  if (sort === 'down') { where.push('t.deleted_at IS NOT NULL'); }
  const order = sort === 'new' ? 't.created_at DESC' : sort === 'down' ? 't.deleted_at DESC' : 'players DESC, t.created_at DESC';
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const rows = (await q(`SELECT t.code, t.short_code, t.owner_name, t.owner_id, ow.username, t.created_at, t.deleted_at IS NOT NULL AS deleted,
      count(p.id) FILTER (WHERE p.finished_at IS NOT NULL)::int AS players, count(p.wish)::int AS wishes
    FROM trees t JOIN users ow ON ow.id=t.owner_id LEFT JOIN plays p ON p.tree_id=t.id ${w}
    GROUP BY t.id, ow.username ORDER BY ${order} LIMIT 100 OFFSET ${offset}`, p)).rows;
  const total = (await q(`SELECT count(*)::int AS n FROM trees t JOIN users ow ON ow.id=t.owner_id ${w}`, p)).rows[0].n;
  return { trees: rows, total };
});

// the admin writes to one person through the bot (e.g. a prize winner without a @username)
route('POST', '/api/admin/user/:id/message', async (req, m) => {
  const a = await admin(req);
  const body = await readBody(req, 6000);
  const id = Number(m.id), text = String(body.text || '').trim().slice(0, 3500);
  if (!(id > 0) || !text) { throw new HttpError(400, 'telegram user and text needed'); }
  const r = await tg.call('sendMessage', { chat_id: id, text });
  if (!r.ok) { throw new HttpError(400, r.description || 'not sent'); }
  log(a, 'admin_message', null, { to: id, text: text.slice(0, 200) });
  return { ok: true };
});
route('GET', '/api/admin/user/:id', async (req, m) => {
  await admin(req);
  const id = Number(m.id);
  const user = (await q('SELECT * FROM users WHERE id=$1', [id])).rows[0];
  if (!user) { throw new HttpError(404, 'no user'); }
  const trees = (await q(`SELECT t.code, t.owner_name, t.created_at, t.deleted_at, count(p.id) FILTER (WHERE p.finished_at IS NOT NULL)::int AS players
    FROM trees t LEFT JOIN plays p ON p.tree_id=t.id WHERE t.owner_id=$1 GROUP BY t.id ORDER BY t.created_at DESC`, [id])).rows;
  const plays = (await q(`SELECT t.code, t.owner_name, p.score, p.wish, p.started_at, p.finished_at FROM plays p JOIN trees t ON t.id=p.tree_id WHERE p.user_id=$1 ORDER BY p.started_at DESC`, [id])).rows;
  const events = (await q('SELECT id, at, type, tree, data FROM events WHERE user_id=$1 ORDER BY id DESC LIMIT 300', [id])).rows;
  return { user, trees, plays, events };
});

route('GET', '/api/admin/tree/:code', async (req, m) => {
  await admin(req);
  const t = (await q('SELECT * FROM trees WHERE code=$1', [m.code])).rows[0];
  if (!t) { throw new HttpError(404, 'no tree'); }
  const plays = (await q(`SELECT p.user_id, p.name, p.score, p.wish, p.answers, p.started_at, p.finished_at FROM plays p WHERE p.tree_id=$1 ORDER BY p.score DESC, p.finished_at ASC`, [t.id])).rows;
  return { tree: { code: t.code, owner: t.owner_name, owner_id: t.owner_id, lang: t.lang, created_at: t.created_at, deleted_at: t.deleted_at, edited_at: t.edited_at, questions: t.questions, link: deepLink(t.code), short: t.short_code }, plays };
});

// a card picture (JPEG drawn by the app) for the share message and Stories
// actions only the app sees (Stories, copy link, language sheet …)
const CLIENT_EVENTS = new Set(['retry_lock', 'pay_open', 'pay_card', 'nl_open_box', 'wrap_open', 'style_open', 'card_open_bot', 'card_make', 'card_share', 'card_lock_tg', 'tgp_show', 'tgc_tap_sheet', 'insta_friend', 'igf_show', 'igf_tap', 'igf_done', 'tgc_tap_owner', 'tgc_tap_friend', 'insta_shot', 'insta_save', 'insta_open', 'insta', 'story', 'copy_link', 'share_sheet', 'error', 'qb_tree', 'morning_open', 'recap_open', 'm2_show', 'm2_live', 'm2_story', 'm2_share', 'm2_make', 'region_open', 'region_share',
  // Letters' own Instagram share (public/app.js shareLetters/letterShotView), the same 3 steps as 'insta'/'insta_save'/'insta_open' above
  'nl_story', 'nl_story_save', 'nl_story_open']);
CLIENT_EVENTS.add('ads_foot');
for (const v of ['pay_stars', 'pay_stars_done', 'pay_stars_cancel']) { CLIENT_EVENTS.add(v); } // ⭐ in the checkout (public/pay.js starsPay) // the 📣 ads-and-partnerships line on the home screen (public/app.js home)
for (const v of require('./webads').COUNTERS) { CLIENT_EVENTS.add(v); }
route('POST', '/api/event', async (req) => {
  const me = await auth(req);
  const body = await readBody(req);
  if (!CLIENT_EVENTS.has(body.type)) { throw new HttpError(400, 'bad type'); }
  log(me, body.type, /^[A-Za-z0-9]{4,12}$/.test(String(body.tree || '')) ? body.tree : null, body.data && typeof body.data === 'object' ? body.data : null);
  return { ok: true };
});
for (const v of VITALS) { CLIENT_EVENTS.add(v); }
// reward ads (public/pay.js showAd): the button was on screen, tapped, or the ad ended without a reward
for (const v of ['ad_show', 'ad_open', 'ad_skip']) { CLIENT_EVENTS.add(v); }
// paying with Click or Payme from the checkout (public/pay.js clickPay)
for (const v of ['pay_click', 'pay_click_done', 'pay_payme', 'pay_payme_done']) { CLIENT_EVENTS.add(v); }
CLIENT_EVENTS.add('rg_ask');

// Share cards live in memory for 30 minutes: they're only needed while being shared, and writing
// hundreds of 130 KB pictures an hour into Postgres is what kept knocking the database over.
const IMAGES = new Map(); // id → { buf, at, fileId }
// The limit is memory, not a count: 700 pictures lasted about 2 minutes at 350 uploads a minute, so a picture was
// often gone before Telegram or the phone came back for it. IMG_MAX_MB (default 400) holds a few thousand.
const IMG_TTL = 30 * 60 * 1000, IMG_MAX_BYTES = Number(process.env.IMG_MAX_MB || 400) * 1024 * 1024;
let imgBytes = 0;
function dropImage(id) { const x = IMAGES.get(id); if (x) { imgBytes -= x.buf.length; IMAGES.delete(id); } }
function putImage(id, buf) {
  dropImage(id);
  IMAGES.set(id, { buf, at: Date.now(), fileId: null }); imgBytes += buf.length;
  while (imgBytes > IMG_MAX_BYTES && IMAGES.size > 1) { dropImage(IMAGES.keys().next().value); }
}
// Pictures handed to Telegram as a link (photo_url) wait in a room of their own: Telegram downloads one from us when the
// share is sent, and in the main room the flood of Instagram and card pictures (400 MB in about 5 minutes at peak)
// pushed them out first; the send then failed with a red "!". Here they stay 20 minutes, or 10 more after Telegram took them.
const LINKED = new Map(); // id → the same row, plus linkedAt, fetchedAt
const LINK_TTL = 20 * 60 * 1000, LINK_MAX_BYTES = Number(process.env.LINK_MAX_MB || 250) * 1048576;
let linkBytes = 0;
const linkStat = { linked: 0, fetched: 0, gone: 0, oldest: 0, pushed: 0 }; // per minute, in the [health] line
function dropLinked(id) { const x = LINKED.get(id); if (x) { linkBytes -= x.buf.length; LINKED.delete(id); } }
function linkImage(id) {
  if (LINKED.has(id)) { return true; }
  const x = IMAGES.get(id); if (!x) { return false; }
  IMAGES.delete(id); imgBytes -= x.buf.length;
  x.linkedAt = Date.now(); LINKED.set(id, x); linkBytes += x.buf.length; linkStat.linked++;
  if (linkBytes > LINK_MAX_BYTES) {
    // make room with pictures Telegram already has first, then the oldest ones (counted: they would fail if still sent)
    for (const [k, v] of LINKED) { if (linkBytes <= LINK_MAX_BYTES) { break; } if (v.fetchedAt) { dropLinked(k); } }
    while (linkBytes > LINK_MAX_BYTES && LINKED.size > 1) { dropLinked(LINKED.keys().next().value); linkStat.pushed++; }
  }
  return true;
}
function getImage(id) {
  const l = LINKED.get(id);
  if (l) { if (Date.now() - l.linkedAt > LINK_TTL) { dropLinked(id); return null; } return l; }
  const x = IMAGES.get(id);
  if (!x) { return null; }
  if (Date.now() - x.at > IMG_TTL) { dropImage(id); return null; }
  return x;
}

route('POST', '/api/image', async (req) => {
  const me = await auth(req);
  const body = await readBody(req, 1.6e6);
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
  if (!m) { throw new HttpError(400, 'jpeg data url required'); }
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 900 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) { throw new HttpError(400, 'bad image'); }
  const id = crypto.randomBytes(12).toString('hex');
  putImage(id, buf);
  // path: same-site copy for the page itself (archa.site or the Telegram address); url: full address for Telegram
  return { id, url: `${APP_URL}/img/${id}.jpg`, path: `/img/${id}.jpg` };
});

// a ready message for Telegram's own share sheet (WebApp.shareMessage)
route('POST', '/api/share', async (req) => {
  const me = await auth(req);
  const body = await readBody(req);
  const tx = L(['uz', 'ru', 'en'].includes(body.lang) ? body.lang : me.lang);
  let caption, url, btn;
  let kind = body.code ? 'tree' : body.card ? 'card' : 'app', note = '🎄 Archa app';
  if (body.box) {
    // the New Year letter box: a picture of it with their name and count, and a button to write them a letter
    const lg = ['uz', 'ru', 'en'].includes(body.lang) ? body.lang : me.lang;
    const result = await boxResult({ id: me.id, name: me.name }, lg);
    const r = await tg.call('savePreparedInlineMessage', { user_id: me.id, result, allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true });
    if (!r.ok) { log(me, 'share_fail', null, { kind: 'box', error: r.description }); throw new HttpError(502, 'share failed'); }
    log(me, 'share', null, { kind: 'box', photo: result.photo_file_id ? 'telegram' : result.photo_url ? 'url' : 'none' });
    return { id: r.result.id, link: deepLink('ny' + me.id), text: String(result.caption || (result.input_message_content || {}).message_text || '').replace(/<[^>]+>/g, '') };
  }
  if (body.card && !body.code) {
    // a greeting card: the picture is the message, the button lets the person who gets it make their own
    const to = clean(body.card, 28);
    const lg = ['uz', 'ru', 'en'].includes(body.lang) ? body.lang : me.lang;
    caption = { uz: `🎁 ${to} uchun Yangi yil tabrigi\n\nSen ham yaqinlaringga tabriknoma yasa 👇`, ru: `🎁 Новогодняя открытка для ${to}\n\nСделай открытку своим близким 👇`, en: `🎁 A New Year card for ${to}\n\nMake one for your people too 👇` }[lg] || '';
    btn = { uz: '🎁 Tabriknoma yasash', ru: '🎁 Сделать открытку', en: '🎁 Make a card' }[lg];
    url = deepLink('tabrik'); note = `🎁 card for ${to}`;
  } else if (body.code) {
    const t = await getTree(String(body.code));
    note = `🎄 ${t.owner_name} · ${t.code}`;
    if (Number(t.owner_id) === me.id) { caption = tx.shareCaption(t.owner_name); }
    else {
      // a friend who finished passes the owner's tree on as a challenge
      const pl = (await q('SELECT score FROM plays WHERE tree_id=$1 AND user_id=$2 AND finished_at IS NOT NULL', [t.id, me.id])).rows[0];
      if (!pl) { throw new HttpError(403, 'play it first'); }
      caption = tx.challenge(t.owner_name, pl.score, t.questions.length); kind = 'challenge';
    }
    url = deepLink(t.code); btn = tx.shareBtn;
  } else if (kind === 'app') { caption = tx.shareApp; url = deepLink(); btn = tx.shareAppBtn; }
  const imageId = /^[a-f0-9]{24}$/.test(String(body.imageId || '')) ? body.imageId : null;
  caption = utf8(caption); // names stored before clean() was emoji-safe can still hold half an emoji
  const reply_markup = { inline_keyboard: [[{ text: btn, url }]] };
  // Telegram's own copy of the picture: shared from Telegram's servers, never half-downloaded from ours
  // the picture as a Telegram copy if it's ready within 1.5 s; otherwise the share goes at once with the picture's link
  // and the upload finishes in the background for the next share (7 Dec peak: uploads took 6 s and timed out, and
  // every share waited for them)
  const upload = imageId ? telegramPhoto(imageId, `${note}\nshared by ${me.name || ''}${me.username ? ' @' + me.username : ''}${kind === 'challenge' ? ' (challenge)' : ''}`).catch((e) => { console.warn('[share]', e.message); return null; }) : null;
  const fileId = upload ? await Promise.race([upload, sleep(SHARE_UPLOAD_WAIT).then(() => null)]) : null;
  const result = fileId
    ? { type: 'photo', id: crypto.randomBytes(6).toString('hex'), photo_file_id: fileId, caption, reply_markup }
    : imageId
    ? { type: 'photo', id: crypto.randomBytes(6).toString('hex'), photo_url: `${APP_URL}/img/${imageId}.jpg`, thumbnail_url: `${APP_URL}/img/${imageId}.jpg`, caption, reply_markup }
    : { type: 'article', id: crypto.randomBytes(6).toString('hex'), title: caption.split('\n')[0], description: caption.split('\n')[1] || '', thumbnail_url: `${APP_URL}/share.jpg`, input_message_content: { message_text: caption }, reply_markup };
  if (!fileId && imageId) { linkImage(imageId); }
  const r = await tg.call('savePreparedInlineMessage', { user_id: me.id, result, allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true });
  if (!r.ok) { log(me, 'share_fail', body.code || null, { error: r.description }); throw new HttpError(502, 'share failed'); }
  log(me, 'share', body.code || null, { kind, photo: fileId ? 'telegram' : imageId ? 'url' : 'none' });
  return { id: r.result.id, link: url, text: caption };
});

/** Delete the stored copy; under heavy traffic Telegram says "too many requests", so wait and try again. */
async function dropStored(chatId, messageId) {
  for (let i = 0; i < 5; i++) {
    const d = await tg.call('deleteMessage', { chat_id: chatId, message_id: messageId }).catch(() => ({}));
    if (d.ok || /not found|can't be deleted/i.test(d.description || '')) { return; }
    await sleep(((d.parameters && d.parameters.retry_after) || 2) * 1000 + 300);
  }
}

// ── a shared New Year letter box: the picture (src/boxcard.js), the caption and the buttons ──
const BOXT = {
  uz: { cap: (n, k) => `💌 <b>${n}ning Yangi yil qutisi</b>\n\n` + (k ? `📬 Ichida <b>${k}</b> ta maktub. 1-yanvar 00:00 da ochiladi 🔒 Ungacha u faqat ishoralarni ko'radi 👀\n\nUnga ham bitta maktub tashla 👇` : `Quti hali bo'sh. Birinchi maktubni sen yoz! 👇`),
    write: (d) => `💌 ${d} maktub yozish`, mine: '📬 Menga ham quti' },
  ru: { cap: (n, k) => `💌 <b>Новогодняя коробка: ${n}</b>\n\n` + (k ? `📬 Писем внутри: <b>${k}</b>. Откроется 1 января в 00:00 🔒 До этого видны только подсказки 👀\n\nБрось и своё письмо 👇` : 'Коробка пока пустая. Напиши первое письмо! 👇'),
    write: () => '💌 Написать письмо', mine: '📬 Хочу такую коробку' },
  en: { cap: (n, k) => `💌 <b>${n}'s New Year box</b>\n\n` + (k ? `📬 <b>${k}</b> letters inside. it opens on 1 January at 00:00 🔒 until then only clues show 👀\n\ndrop yours in 👇` : 'the box is still empty. write the first letter! 👇'),
    write: () => '💌 Write a letter', mine: '📬 I want a box too' }
};
const uzDat = (n) => { const l = String(n).slice(-1).toLowerCase(); return n + (l === 'k' ? 'ka' : l === 'q' ? 'qa' : 'ga'); };
const boxPics = new Map(); // user|count|lang|10-minute slot → { img: our copy, file: Telegram's copy once it has one }
async function boxResult(user, lang) {
  const tx = BOXT[lang] || BOXT.uz, n = await Letters.count(user.id).catch(() => 0), first = clean(String(user.name || '').split(' ')[0], 24) || 'Do\'st';
  const key = `${user.id}|${n}|${lang}|${Math.floor(Date.now() / 600000)}`;
  let pic = boxPics.get(key);
  if (pic && !pic.file && !getImage(pic.img)) { pic = null; } // our copy was cleared to make room: draw it again
  if (!pic) {
    const buf = await cardDraw({ kind: 'box', st: { name: first, n, lang, seed: user.id, at: Letters.nyAt(), now: Date.now() } }).catch((e) => { console.warn('[box] draw', e.message); return null; });
    if (buf) {
      pic = { img: crypto.randomBytes(12).toString('hex'), file: null };
      putImage(pic.img, buf);
      boxPics.set(key, pic); if (boxPics.size > 20000) { boxPics.delete(boxPics.keys().next().value); }
      // Telegram's own copy is best, but at the peak the storage channel is slowed down: wait a little, never long
      // (an inline answer has 10 s), and otherwise send the picture from our address, as tree shares do
      const up = telegramPhoto(pic.img, `💌 box of ${first} (${n})`).then((f) => { if (f) { pic.file = f; } return f; }).catch(() => null);
      await Promise.race([up, sleep(4000)]);
    }
  }
  const caption = tx.cap(escH(first), n);
  const reply_markup = { inline_keyboard: [[{ text: tx.write(uzDat(first)), url: deepLink('ny' + user.id) }], [{ text: tx.mine, url: deepLink('nlbox') }]] };
  const id = crypto.randomBytes(6).toString('hex');
  if (pic && pic.file) { return { type: 'photo', id, photo_file_id: pic.file, caption, parse_mode: 'HTML', reply_markup }; }
  if (pic) { linkImage(pic.img); const url = `${APP_URL}/img/${pic.img}.jpg`; return { type: 'photo', id, photo_url: url, thumbnail_url: url, photo_width: 1080, photo_height: 1350, caption, parse_mode: 'HTML', reply_markup }; }
  return { type: 'article', id, title: caption.replace(/<[^>]+>/g, '').split('\n')[0], input_message_content: { message_text: caption, parse_mode: 'HTML' }, reply_markup };
}

const SHARE_UPLOAD_WAIT = Number(process.env.SHARE_UPLOAD_WAIT || 1500); // ms a share waits for its picture's upload
let storageInFlight = 0;
async function telegramPhoto(imageId, note) {
  const row = getImage(imageId);
  if (!row) { return null; }
  if (row.fileId) { return row.fileId; }
  const pool = STORAGE.length ? STORAGE : (STORAGE_CHAT_ID ? [STORAGE_CHAT_ID] : []);
  // try the channels in turn, skipping any Telegram asked us to slow down on; if all are busy, the share uses the picture link instead
  let r = null, chat = null;
  for (let k = 0; k < pool.length && k < 3; k++) {
    const c = pool[(storageTurn++) % pool.length];
    if ((storageBusy.get(c) || 0) > Date.now()) { continue; }
    // a few uploads at a time per channel: bursts of shares all hit Telegram's limit before its first "slow down" came back
    if (storageInFlight >= Math.min(12, Math.max(2, pool.length * 2))) { return null; } // two per storage channel
    storageInFlight++;
    try { r = await tg.uploadPhoto(c, row.buf, note); } finally { storageInFlight--; }
    chat = c;
    if (r.ok) { break; }
    if (r.error_code === 429) { storageBusy.set(c, Date.now() + (((r.parameters && r.parameters.retry_after) || 10) * 1000)); }
    else { break; }
  }
  if (!r || !r.ok) { return null; }
  const sizes = r.result.photo || [];
  const fileId = sizes.length ? sizes[sizes.length - 1].file_id : null;
  // a private channel keeps every card as a gallery; only a personal chat gets cleaned up
  if (!String(chat).startsWith('-')) { dropStored(chat, r.result.message_id); }
  if (fileId) { row.fileId = fileId; }
  return fileId;
}

// ── follow-up: friends who played but have no tree yet get one nudge to make their own ──
const NUDGE_AFTER_MIN = Number(process.env.NUDGE_AFTER_MIN || 10);
// how many people one sweep (once a minute) may nudge. It was 30, while about 600 games finish a minute at peak,
// so most players without a tree never got their "you scored 8/10, now make yours" message.
const NUDGE_BATCH = Math.max(1, Math.min(600, Number(process.env.NUDGE_BATCH || 240)));
let nudgeBusy = false;
function imageSweep() {
  const now = Date.now();
  for (const [id, x] of IMAGES) { if (now - x.at > IMG_TTL) { dropImage(id); } }
  for (const [id, x] of LINKED) { if (now - x.linkedAt > LINK_TTL || (x.fetchedAt && now - x.fetchedAt > 600000)) { dropLinked(id); } }
}

async function nudgeSweep() {
  // without plays_finished this walked the whole plays table every minute: wait for the index (built in the background)
  if (!indexReady('plays_finished')) { return; }
  // Each recent player is looked up on their own (OFFSET 0 keeps the planner from turning the lookups into a walk over
  // all of users or trees, which is what it chose on 2 December: 430k rows a minute, cut off at 15 s), and with no
  // final sort the database stops as soon as it has a batch.
  const due = (await sideQuery(`WITH recent AS MATERIALIZED (
        SELECT DISTINCT ON (user_id) user_id, tree_id, score, finished_at FROM plays
        WHERE finished_at IS NOT NULL AND finished_at < now() - make_interval(mins => $1) AND finished_at > now() - interval '2 hours'
        ORDER BY user_id, finished_at DESC)
      SELECT r.user_id AS id, u.first_name, u.lang, r.score, t.owner_name, t.code, t.qn
      FROM recent r
      CROSS JOIN LATERAL (SELECT x.first_name, x.lang FROM users x WHERE x.id = r.user_id AND x.can_notify AND x.nudged_at IS NULL
                          AND NOT EXISTS (SELECT 1 FROM trees mine WHERE mine.owner_id = x.id) OFFSET 0) u
      CROSS JOIN LATERAL (SELECT owner_name, code, jsonb_array_length(questions) AS qn FROM trees WHERE id = r.tree_id OFFSET 0) t
      LIMIT ${NUDGE_BATCH}`, [NUDGE_AFTER_MIN])).rows;
  const one = async (u) => {
    // claim first, so two server instances never message the same person twice
    const claimed = (await q('UPDATE users SET nudged_at=now() WHERE id=$1 AND nudged_at IS NULL RETURNING id', [u.id])).rows[0];
    if (!claimed) { return; }
    const tx = L(u.lang);
    const r = await sendUser({ chat_id: u.id, text: tx.nudge(u.owner_name, u.score, Number(u.qn) || 10), reply_markup: { inline_keyboard: [[{ text: tx.nudgeBtn, web_app: { url: `${APP_URL}/?make=1` } }]] } });
    log({ id: Number(u.id), name: u.first_name }, r.ok ? 'nudge' : 'nudge_fail', u.code, r.ok ? { owner: u.owner_name, score: u.score } : { error: r.description });
    return r;
  };
  // ten at a time, about ten a second at most: well under Telegram's 30 messages a second, and it stops for this
  // minute as soon as Telegram says "too many requests" (the people left over are picked up by the next sweep)
  for (let i = 0; i < due.length; i += 10) {
    const t0 = Date.now();
    const res = await Promise.all(due.slice(i, i + 10).map((u) => one(u).catch(() => null)));
    if (res.some((r) => r && r.error_code === 429)) { break; }
    const wait = 1000 - (Date.now() - t0);
    if (wait > 0 && i + 10 < due.length) { await sleep(wait); }
  }
}


// ── broadcast: one message from the admin to a group of users, in each user's language ──
const AUDIENCES = {
  all: 'TRUE',
  owners: 'EXISTS (SELECT 1 FROM trees t WHERE t.owner_id=u.id AND t.deleted_at IS NULL)',
  no_tree: 'NOT EXISTS (SELECT 1 FROM trees t WHERE t.owner_id=u.id) AND EXISTS (SELECT 1 FROM plays p WHERE p.user_id=u.id AND p.finished_at IS NOT NULL)',
  quiet: "(u.last_seen IS NULL OR u.last_seen < now() - interval '24 hours')",
  // owners whose tree has been up for an hour and still has 0-2 friends: the ones a nudge actually helps
  stuck: `EXISTS (SELECT 1 FROM trees t WHERE t.owner_id=u.id AND t.deleted_at IS NULL AND t.created_at < now() - interval '1 hour'
          AND (SELECT count(*) FROM plays p WHERE p.tree_id=t.id AND p.finished_at IS NOT NULL) <= 2)`,
  // the Qorbobo invite: tree owners who already have a circle (3+ Telegram friends finished their quiz) and
  // were not in an earlier invite wave, so every wave reaches new people
  circle: `EXISTS (SELECT 1 FROM trees t WHERE t.owner_id=u.id AND t.deleted_at IS NULL
          AND (SELECT count(*) FROM plays p WHERE p.tree_id=t.id AND p.finished_at IS NOT NULL AND p.user_id > 0) >= 3)
          AND NOT EXISTS (SELECT 1 FROM broadcast_sends s2 JOIN broadcasts b2 ON b2.id=s2.broadcast_id WHERE s2.user_id=u.id AND b2.audience='circle' AND b2.status <> 'sending')`
};
// the game invite uses the game's own button (it explains three ways into a group). A startgroup link button does
// nothing in Telegram for Mac when it sits in the bot's own chat (bugs.telegram.org/c/47140)
const bcastButton = (b, lang) => (b.audience === 'circle'
  ? QB.groupButton(lang)
  : { text: BCAST_BTN[lang] || BCAST_BTN.uz, web_app: { url: APP_URL } });
const BCAST_BTN = { uz: '🎄 Archaga kirish', ru: '🎄 Открыть Archa', en: '🎄 Open Archa' };
// the "news" set: four buttons: the letter box, the tree, Qorbobo in a group, a channel (the app opens them by ?letters=1 / ?go=chan)
const BCAST_NEWS = {
  uz: { box: '💌 Qutimni ochish', tree: '🎄 Archamni ochish', ch: '📢 Kanalga qo\'yish' },
  ru: { box: '💌 Моя коробка', tree: '🎄 Моя ёлка', ch: '📢 Выложить в канал' },
  en: { box: '💌 My box', tree: '🎄 My tree', ch: '📢 Post to my channel' }
};
function bcastRows(b, lang) {
  if (!b.button) { return undefined; }
  const t = BCAST_NEWS[lang] || BCAST_NEWS.uz, app = (q) => ({ web_app: { url: `${APP_URL}/?${q}` } });
  // the letters layout: the tree and the letter box, side by side
  if (b.kit === 'letters' && b.audience !== 'circle') { return [[Object.assign({ text: t.tree }, app('from=news')), Object.assign({ text: t.box }, app('letters=1'))]]; }
  if (b.kit !== 'news' || b.audience === 'circle') { return [[bcastButton(b, lang)]]; }
  return [[Object.assign({ text: t.box }, app('letters=1')), Object.assign({ text: t.tree }, app('from=news'))],
    [QB.groupButton(lang), Object.assign({ text: t.ch }, app('go=chan'))]];
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function bcastText(texts, lang) { return (texts[lang] || '').trim() || texts.uz || texts.en || texts.ru; }
// the letters layout goes out as the letters picture with the text as its caption; Telegram fetches the picture once,
// then every message reuses its file id
let bcastPhotoId = null;
const BCAST_PHOTO_URL = () => `${SHARE_URL}/art/letters-news.jpg`;
/** One broadcast message, the same for the test and the real thing: [method, body]. */
function bcastMsg(userId, lang, b, quiet) {
  const text = bcastText(b.texts, lang), photo = b.kit === 'letters' && text.length <= 1024;
  const body = photo ? { chat_id: userId, photo: bcastPhotoId || BCAST_PHOTO_URL(), caption: text } : { chat_id: userId, text, disable_web_page_preview: true };
  if (quiet) { body.disable_notification = true; }
  const rows = bcastRows(b, lang); if (rows) { body.reply_markup = { inline_keyboard: rows }; }
  return [photo ? 'sendPhoto' : 'sendMessage', body];
}
/** Keeps the picture's file id from the first photo Telegram took, so the rest don't make it fetch the picture again. */
function bcastKeepPhoto(method, r) {
  if (method === 'sendPhoto' && r && r.ok && !bcastPhotoId) { const ph = r.result.photo; bcastPhotoId = ph && ph.length ? ph[ph.length - 1].file_id : null; }
}
async function bcastSend(userId, lang, b) {
  const [method, body] = bcastMsg(userId, lang, b, false);
  for (let tries = 0; tries < 3; tries++) {
    const r = await tg.call(method, body);
    bcastKeepPhoto(method, r); if (bcastPhotoId && method === 'sendPhoto') { body.photo = bcastPhotoId; }
    if (r.ok || r.error_code !== 429) { return r; }
    await sleep(((r.parameters && r.parameters.retry_after) || 3) * 1000 + 200);
  }
  return { ok: false, description: 'rate limited' };
}
const bcastRunning = new Set();
// Sending to 100k people: about 20 messages a second (Telegram allows ~30/s for the whole bot, and owner notifications
// need room too), in waves of parallel sends; Telegram's "slow down" pauses everything for the time it asks and the
// same people are tried again (before, they were marked failed and lost); results are written once per wave, the
// stop button is checked once a second, and only people the bot can actually reach are in the list.
// Telegram lets a bot send about 30 messages a second to different people, and the bot's own replies count too:
// 25 a second at night when the bot is quiet, 5 less by day, 5 less again while Qorbobo games are live (their taps).
// A "slow down" from Telegram still pauses everything (429 below).
const BCAST_RATE = Number(process.env.BCAST_RATE || 25);
const BCAST_STEP = 200000000; // ids per window when walking users for a broadcast (see runBroadcast)
// between 23:00 and 06:00 Tashkent a broadcast arrives without sound: it's waiting in the chat in the morning, nobody is woken
const quietHour = () => { const h = new Date(Date.now() + 5 * 3600000).getUTCHours(); return h >= 23 || h < 6; };
async function runBroadcast(id) {
  if (bcastRunning.has(id)) { return; }
  bcastRunning.add(id);
  try {
    const b = (await q('SELECT * FROM broadcasts WHERE id=$1', [id])).rows[0];
    if (!b || b.status !== 'sending') { return; }
    let pauseUntil = 0;
    // a wave with a size stops there (b.max); what was sent before a restart counts
    let sent = b.max ? (await q('SELECT count(*)::int AS n FROM broadcast_sends WHERE broadcast_id=$1', [id])).rows[0].n : 0;
    // People are walked in id windows (BCAST_STEP ids at a time). Without an upper bound Postgres merged the whole trees
    // and sends indexes from the start for every page of 2,000 and passed the 15 s limit (6 Dec, "Played, no tree": stuck
    // at 0 for minutes); bounded, a page takes ~0.1 s.
    const maxId = Number((await q('SELECT max(id) AS m FROM users')).rows[0].m) || 0;
    let from = 0;
    while (from < maxId) {
      if (b.max && sent >= b.max) { break; }
      const to = Math.min(from + BCAST_STEP, maxId);
      // the next people in this window, in id order, who haven't been sent this broadcast yet
      // only people who were already here when the broadcast started (it used to keep messaging every new arrival)
      const page = (await sideQuery(`SELECT u.id, u.lang FROM users u WHERE u.id > $2 AND u.id <= $4 AND u.created_at <= $3 AND u.can_notify AND ${AUDIENCES[b.audience] || 'FALSE'}
                             AND NOT EXISTS (SELECT 1 FROM broadcast_sends s WHERE s.broadcast_id=$1 AND s.user_id=u.id)
                             ORDER BY u.id LIMIT 2000`, [id, from, b.created_at, to])).rows;
      from = page.length === 2000 ? Number(page[page.length - 1].id) : to; // a full page: the rest of this window next
      if (!page.length) { continue; }
      const queue = page.slice();
      while (queue.length) {
        const cur = (await q('SELECT status FROM broadcasts WHERE id=$1', [id])).rows[0];
        if (!cur || cur.status !== 'sending') { return; } // stopped from the panel
        if (pauseUntil > Date.now()) { await sleep(pauseUntil - Date.now()); }
        if (b.max && sent >= b.max) { break; }
        // room for the game and the bot itself: see BCAST_RATE
        const room = Math.max(5, BCAST_RATE - (quietHour() ? 0 : 5) - (QB.liveCount() ? 5 : 0));
        const wave = queue.splice(0, b.max ? Math.min(room, b.max - sent) : room), t0 = Date.now(), quiet = quietHour();
        // the picture (letters layout) goes with the first person alone until Telegram has it, then by its file id
        const first = b.kit === 'letters' && !bcastPhotoId ? wave.slice(0, 1) : [];
        const send = (u) => { const [method, body] = bcastMsg(u.id, u.lang, b, quiet); return tg.call(method, body).then((r) => { bcastKeepPhoto(method, r); return r; }).catch((e) => ({ ok: false, description: e.message })); };
        const res0 = await Promise.all(first.map(send));
        const res = res0.concat(await Promise.all(wave.slice(first.length).map(send)));
        const done = [], gone = [];
        res.forEach((r, k) => {
          const u = wave[k];
          if (r.error_code === 429) { // try this person again after the pause
            queue.push(u);
            pauseUntil = Math.max(pauseUntil, Date.now() + (((r.parameters && r.parameters.retry_after) || 5) * 1000) + 500);
            return;
          }
          done.push([u.id, !!r.ok, r.ok ? null : String(r.description || '').slice(0, 200)]);
          if (!r.ok && /blocked|deactivated|chat not found|user is deactivated/i.test(r.description || '')) { gone.push(u.id); }
        });
        sent += done.length;
        if (done.length) {
          const vals = done.map((_, k) => `($1,$${k * 3 + 2},$${k * 3 + 3},$${k * 3 + 4})`).join(',');
          await q(`INSERT INTO broadcast_sends (broadcast_id, user_id, ok, error) VALUES ${vals} ON CONFLICT DO NOTHING`, [id, ...done.flat()]).catch((e) => console.warn('[bcast]', e.message));
        }
        if (gone.length) { await q('UPDATE users SET can_notify=FALSE WHERE id = ANY($1::bigint[])', [gone]).catch(() => {}); }
        const wait = 1000 - (Date.now() - t0); // one wave a second
        if (wait > 0) { await sleep(wait); }
      }
    }
    await q("UPDATE broadcasts SET status='done', finished_at=now() WHERE id=$1 AND status='sending'", [id]);
  } catch (e) {
    console.warn('[bcast] stopped by an error, resumes in 1 min:', e.message);
    setTimeout(() => { bcastRunning.delete(id); runBroadcast(id).catch(() => {}); }, 60000);
    return;
  } finally { if (bcastRunning.has(id)) { bcastRunning.delete(id); } }
}

// Counting a group means checking every Telegram user (1.6M by 6 Dec) against trees and games: past the pool's 15 s limit,
// so the panel showed "0 people" and Send failed. Counted on a connection of its own (2 minutes, no parallel workers),
// once per group per 10 minutes, and a second ask waits for the same count.
const audCounts = new Map(); // audience → { at, p }
function audienceCount(aud) {
  const c = audCounts.get(aud);
  if (c && (c.busy || Date.now() - c.at < 600000)) { return c.p; }
  const p = (async () => (await sideQuery(`SELECT count(*)::int AS total, count(*) FILTER (WHERE u.can_notify)::int AS reachable,
                   count(*) FILTER (WHERE u.lang='uz')::int AS uz, count(*) FILTER (WHERE u.lang='ru')::int AS ru, count(*) FILTER (WHERE u.lang='en')::int AS en
                   FROM users u WHERE u.id > 0 AND ${AUDIENCES[aud]}`)).rows[0])();
  const e = { at: Date.now(), p, busy: true };
  audCounts.set(aud, e);
  p.then(() => { e.busy = false; e.at = Date.now(); }, () => { audCounts.delete(aud); });
  return p;
}
route('POST', '/api/admin/broadcast/count', async (req) => {
  await admin(req);
  const b = await readBody(req);
  if (!AUDIENCES[b.audience]) { throw new HttpError(400, 'bad audience'); }
  return audienceCount(b.audience);
});

route('POST', '/api/admin/broadcast', async (req) => {
  const me = await admin(req);
  const b = await readBody(req);
  if (!AUDIENCES[b.audience]) { throw new HttpError(400, 'bad audience'); }
  const texts = {};
  for (const l of ['uz', 'ru', 'en']) { const v = String((b.texts || {})[l] || '').trim().slice(0, 3500); if (v) { texts[l] = v; } }
  if (!Object.keys(texts).length) { throw new HttpError(400, 'write the message'); }
  const button = b.button !== false, kit = ['news', 'letters'].includes(b.kit) ? b.kit : '';
  if (b.test) {
    // a test goes only to the admin, once per language that was written
    const out = [];
    for (const l of Object.keys(texts)) { const r = await bcastSend(me.id, l, { texts, button, kit, audience: b.audience }); out.push(r.ok ? l : l + ': ' + r.description); }
    return { test: out };
  }
  const max = Math.max(0, Math.min(1000000, Math.floor(Number(b.max) || 0))); // 0 = everyone in the audience
  // the group's size is for the progress bar only: a count not ready within 2 s is filled in when it is
  const counted = audienceCount(b.audience);
  const quick = await Promise.race([counted.catch(() => null), sleep(2000).then(() => null)]);
  const all = quick ? quick.reachable : 0;
  const total = max ? Math.min(all || max, max) : all;
  const row = (await q('INSERT INTO broadcasts (admin_id, audience, texts, button, total, max, kit) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [me.id, b.audience, JSON.stringify(texts), button, total, max, kit])).rows[0];
  if (!quick) { counted.then((c) => q('UPDATE broadcasts SET total=$2 WHERE id=$1', [row.id, max ? Math.min(c.reachable, max) : c.reachable])).catch(() => {}); }
  log(me, 'broadcast', null, { id: row.id, audience: b.audience, total });
  runBroadcast(row.id).catch((e) => console.warn('[broadcast]', e.message));
  return { id: row.id, total };
});

route('POST', '/api/admin/broadcast/:id/stop', async (req, m) => {
  await admin(req);
  await q("UPDATE broadcasts SET status='stopped', finished_at=now() WHERE id=$1 AND status='sending'", [Number(m.id)]);
  return { ok: true };
});

route('GET', '/api/admin/broadcasts', async (req) => {
  await admin(req);
  return { list: (await q(`SELECT b.id, b.audience, b.texts, b.button, b.status, b.total, b.created_at, b.finished_at,
      count(s.user_id) FILTER (WHERE s.ok)::int AS sent, count(s.user_id) FILTER (WHERE NOT s.ok)::int AS failed
      FROM broadcasts b LEFT JOIN broadcast_sends s ON s.broadcast_id=b.id GROUP BY b.id ORDER BY b.id DESC LIMIT 20`)).rows };
});

// One broadcast, live: delivered / couldn't reach / left, speed and time left, and what people did after getting it
// (opened the app, tapped Instagram Story, made a tree). Counts are cached 4s, the "after" numbers 60s.
const bstatCache = new Map(); // id → { at, counts, afterAt, after }
route('GET', '/api/admin/broadcast/:id/stats', async (req, m) => {
  await admin(req);
  const id = Number(m.id);
  const b = (await q('SELECT id, audience, status, total, created_at, finished_at FROM broadcasts WHERE id=$1', [id])).rows[0];
  if (!b) { throw new HttpError(404, 'no broadcast'); }
  let c = bstatCache.get(id) || {};
  if (!c.counts || Date.now() - c.at > 4000) {
    c.counts = (await q(`SELECT count(*) FILTER (WHERE ok)::int AS sent, count(*) FILTER (WHERE NOT ok)::int AS failed,
        count(*) FILTER (WHERE NOT ok AND error ~* 'blocked|deactivated|chat not found')::int AS blocked,
        count(*) FILTER (WHERE at > now() - interval '1 minute')::int AS last_min
        FROM broadcast_sends WHERE broadcast_id=$1`, [id])).rows[0];
    c.reasons = (await q(`SELECT left(coalesce(error,'?'), 70) AS why, count(*)::int AS n FROM broadcast_sends
        WHERE broadcast_id=$1 AND NOT ok GROUP BY 1 ORDER BY n DESC LIMIT 4`, [id])).rows;
    c.at = Date.now();
  }
  if (!c.after || Date.now() - c.afterAt > 60000) {
    c.after = (await q(`SELECT
        (SELECT count(*) FROM broadcast_sends s JOIN users u ON u.id=s.user_id WHERE s.broadcast_id=$1 AND s.ok AND u.last_seen > s.at)::int AS opened,
        (SELECT count(DISTINCT s.user_id) FROM broadcast_sends s JOIN events e ON e.user_id=s.user_id AND e.at > s.at AND e.type='insta'
           WHERE s.broadcast_id=$1 AND s.ok)::int AS insta,
        (SELECT count(DISTINCT t.owner_id) FROM broadcast_sends s JOIN trees t ON t.owner_id=s.user_id AND t.deleted_at IS NULL AND t.created_at > s.at
           WHERE s.broadcast_id=$1 AND s.ok)::int AS made_tree`, [id]).catch(() => ({ rows: [c.after || {}] }))).rows[0];
    c.afterAt = Date.now();
  }
  bstatCache.set(id, c);
  const done = c.counts.sent + c.counts.failed, left = b.status === 'sending' ? Math.max(0, b.total - done) : 0;
  const perMin = c.counts.last_min;
  return { ...b, ...c.counts, left: Math.max(0, left), perMin, etaMin: left && perMin ? Math.ceil(left / perMin) : null, reasons: c.reasons, after: c.after, afterAgo: Math.round((Date.now() - c.afterAt) / 1000) };
});

// ── bot webhook ──────────────────────────────────────────────────────────────
/** "💬 Javob yozish" under a wish: the bot opens a reply field addressed to that friend. */
/** Public channels are never picture storage: drop any that slipped in. */
async function cleanStorage() {
  const keep = [];
  for (const id of STORAGE) {
    const c = await tg.call('getChat', { chat_id: id });
    if (c.ok && c.result.username) { console.warn('[storage] dropped public channel', c.result.username); continue; }
    keep.push(id);
  }
  if (keep.length !== STORAGE.length) {
    STORAGE = keep;
    if (keep.length) { await q("UPDATE settings SET value=$1 WHERE key='storage_chat'", [keep.join(',')]); } else { await q("DELETE FROM settings WHERE key='storage_chat'"); }
  }
}

async function addStorage(id, adminId, title) {
  if (!STORAGE.includes(id)) { STORAGE.push(id); }
  await q("INSERT INTO settings (key, value) VALUES ('storage_chat', $1) ON CONFLICT (key) DO UPDATE SET value=$1", [STORAGE.join(',')]);
  tg.call('sendMessage', { chat_id: adminId, text: `Done ✅ «${title}» stores share pictures now (${STORAGE.length} channel${STORAGE.length > 1 ? 's' : ''}).` });
}


// ── tabriknoma in the bot chat: name → design → font → the card as a photo, with buttons to change it ──
// card pictures are drawn in a worker thread; the canvas library never runs on the main server thread
const Art = require('../public/cardart.js');
const { Worker } = require('worker_threads');
let cardW = null, cardJobs = new Map(), cardSeq = 0, cardReady = false;
function cardWorker() {
  if (cardW) { return cardW; }
  cardW = new Worker(require('path').join(__dirname, 'cardworker.js'));
  cardW.on('message', (m) => {
    if ('ready' in m) { cardReady = m.ready; if (!m.ready) { console.warn('[card] worker not ready:', m.error); } else { console.log('[card] worker ready'); } return; }
    const j = cardJobs.get(m.id); if (!j) { return; }
    cardJobs.delete(m.id); clearTimeout(j.timer);
    if (m.error) { j.reject(new Error(m.error)); } else { j.resolve(Buffer.from(m.buf)); }
  });
  cardW.on('error', (e) => { console.warn('[card] worker error:', e.message); });
  cardW.on('exit', () => { cardW = null; cardReady = false; for (const j of cardJobs.values()) { clearTimeout(j.timer); j.reject(new Error('worker stopped')); } cardJobs.clear(); });
  return cardW;
}
function cardDraw(job) {
  return new Promise((resolve, reject) => {
    const id = ++cardSeq, w = cardWorker();
    const timer = setTimeout(() => { cardJobs.delete(id); reject(new Error('card timeout')); }, 20000);
    cardJobs.set(id, { resolve, reject, timer });
    w.postMessage(Object.assign({ id }, job));
  });
}
setTimeout(() => { try { cardWorker(); } catch (e) { console.warn('[card] worker start failed:', e.message); } }, 3000);
const Cards = {
  Art,
  pickerJpeg: (locked) => cardDraw({ kind: 'picker', locked }),
  fontsJpeg: (st, labels) => cardDraw({ kind: 'fonts', st: { design: st.design, to: st.to, from: st.from, wish: st.wish, own: st.own, lang: st.lang }, labels }),
  cardJpeg: (st) => cardDraw({ kind: 'card', st: { design: st.design, font: st.font, to: st.to, from: st.from, wish: st.wish, own: st.own, lang: st.lang } })
};
const cardFlow = new Map(); // telegram id → { step, to, design, font, wish, own, from, lang, at }
setInterval(() => { for (const [k, v] of cardFlow) { if (Date.now() - v.at > 6 * 3600000) { cardFlow.delete(k); } } }, 600000);
// a card in progress survives a deploy or restart: changed ones are saved every 15 s and on shutdown,
// and a person whose card isn't in memory gets it back from the table (only rows from the last 6 hours)
let flowSavedAt = 0;
async function saveFlows(all) {
  const since = all ? 0 : flowSavedAt, now = Date.now(), rows = [];
  for (const [k, v] of cardFlow) { if (v.at > since) { rows.push({ u: k, f: v }); } }
  flowSavedAt = now;
  for (let i = 0; i < rows.length; i += 500) {
    await q(`INSERT INTO card_flows (user_id, f, at) SELECT (x->>'u')::bigint, x->'f', now() FROM jsonb_array_elements($1::jsonb) x
             ON CONFLICT (user_id) DO UPDATE SET f=EXCLUDED.f, at=now()`, [JSON.stringify(rows.slice(i, i + 500))]).catch((e) => console.warn('[flows]', e.message));
  }
}
setInterval(() => { saveFlows(false); }, 15000).unref();
setInterval(() => { q("DELETE FROM card_flows WHERE at < now() - interval '6 hours'").catch(() => {}); }, 3600000).unref();
async function flowOf(uid) {
  let f = cardFlow.get(uid);
  if (f) { return f; }
  const r = (await q("SELECT f FROM card_flows WHERE user_id=$1 AND at > now() - interval '6 hours'", [uid]).catch(() => ({ rows: [] }))).rows[0];
  if (r && r.f) { f = r.f; f.at = Date.now(); cardFlow.set(uid, f); }
  return f || null;
}
process.once('SIGTERM', () => {
  const quit = setTimeout(() => process.exit(0), 4000);
  Promise.all([saveFlows(true), Regions.tick().then(() => flushStats()), QB.shutdown()]).finally(() => { clearTimeout(quit); process.exit(0); });
});
const pickerIds = {}; // locked/open → Telegram file_id of the designs sheet (drawn once)
const CT = {
  uz: { ask: '✍️ Tabriknoma kimga? Tabriklamoqchi bo\'lgan odamning ismini yozing, masalan: <i>Madina</i>', design: (n) => `<b>${n}</b> uchun dizaynni tanlang 👇`,
    font: 'Yozuv shriftini tanlang 👇', fonts: ['1 · Klassik', '2 · Qo\'lyozma', '3 · Oddiy'],
    locked: (n, p, free, k, u, l) => `⭐ <b>${n}</b> · ${p}\n\nBir marta ochasiz, xohlagancha tabriknoma yasaysiz.` + (free ? `\n\nYoki bepul: <b>${u} ta do'st</b> taklif qiling, havolangizni ochgan har bir do'st hisoblanadi.\n👥 Taklif: <b>${k}/${u}</b>\n🔗 ${l}` : ''), invite: '📤 Do\'stlarni taklif qilish', inviteText: 'Yaqinlaringizga chiroyli Yangi yil tabriknomasi yasang 🎁', lockBack: '⬅️ Bepul dizayn tanlash', buy: (n) => `⭐ ${n} Stars bilan hoziroq ochish`, payTitle: 'Premium tabriknomalar', payDesc: 'Oltin, Atlas va Kristall archa dizaynlari, cheksiz tabriknoma uchun.', support: 'To\'lov bo\'yicha savolingizni shu yerga yozing, albatta javob beramiz.',
    joined: (n, k, u) => `🎉 <b>${n}</b> havolangizni ochdi! Taklif: <b>${k}/${u}</b>`, unlocked: '⭐ Yangi dizaynlar ochildi! Mana tabriknomangiz:', unlockedBtn: '🎁 Premium tabriknoma yasash',
    caption: (bot, id) => `🎄 Yangi yil tabrigi\n\nSiz ham yaqinlaringizga tabrik yasang 👉 https://t.me/${bot}?start=c${id}`,
    done: '✅ Tayyor! «📤 Yuborish» tugmasini bosing va kimga yuborishni tanlang.', send: '📤 Yuborish', inlineTitle: '🎁 Tabriknomani yuborish', inlineMake: '🎁 Tabriknoma yasash',
    b: { wish: '🔄 Boshqa tilak', edit: '✏️ O\'zgartirish', again: '🎁 Yangi tabrik', design: '🎨 Dizayn', font: '🔤 Shrift', sign: '✍️ Imzo', own: '📝 O\'z tilagim', back: '⬅️ Orqaga' }, title: 'Yangi yil tabrigi', makeYours: 'Siz ham tabriknoma yasang',
    askSign: '✍️ Imzo uchun ismingizni yozing, masalan: <i>Nurbek</i>', askOwn: '✨ Tilagingizni yozing (250 belgigacha):', busy: '⏳ Bir soniya, tayyorlayapman...', start: '🎁 Tabriknoma yasash', tooLong: 'Juda uzun. Qisqaroq yozing 🙂' },
  ru: { ask: '✍️ Кому открытка? Напишите имя того, кого поздравляете, например: <i>Мадина</i>', design: (n) => `Выберите дизайн для <b>${n}</b> 👇`,
    font: 'Выберите шрифт 👇', fonts: ['1 · Классика', '2 · Рукописный', '3 · Простой'],
    locked: (n, p, free, k, u, l) => `⭐ <b>${n}</b> · ${p}\n\nОткрываете один раз, открыток сколько угодно.` + (free ? `\n\nИли бесплатно: пригласите <b>${u} друзей</b>, засчитывается каждый, кто открыл вашу ссылку.\n👥 Приглашено: <b>${k}/${u}</b>\n🔗 ${l}` : ''), invite: '📤 Пригласить друзей', inviteText: 'Сделайте красивую новогоднюю открытку близким 🎁', lockBack: '⬅️ Выбрать бесплатный', buy: (n) => `⭐ Открыть сейчас за ${n} Stars`, payTitle: 'Премиум-открытки', payDesc: 'Дизайны Золото, Атлас и Хрустальная ёлка для неограниченных открыток.', support: 'Напишите вопрос об оплате сюда, мы обязательно ответим.',
    joined: (n, k, u) => `🎉 <b>${n}</b> открыл(а) вашу ссылку! Приглашено: <b>${k}/${u}</b>`, unlocked: '⭐ Новые дизайны открыты! Вот ваша открытка:', unlockedBtn: '🎁 Сделать премиум-открытку',
    caption: (bot, id) => `🎄 Новогодняя открытка\n\nСделайте открытку своим близким 👉 https://t.me/${bot}?start=c${id}`,
    done: '✅ Готово! Нажмите «📤 Отправить» и выберите, кому.', send: '📤 Отправить', inlineTitle: '🎁 Отправить открытку', inlineMake: '🎁 Сделать открытку',
    b: { wish: '🔄 Другое пожелание', edit: '✏️ Изменить', again: '🎁 Новая открытка', design: '🎨 Дизайн', font: '🔤 Шрифт', sign: '✍️ Подпись', own: '📝 Свой текст', back: '⬅️ Назад' }, title: 'Новогодняя открытка', makeYours: 'Сделайте свою открытку',
    askSign: '✍️ Напишите имя для подписи, например: <i>Нурбек</i>', askOwn: '✨ Напишите своё пожелание (до 250 символов):', busy: '⏳ Секунду, готовлю...', start: '🎁 Сделать открытку', tooLong: 'Слишком длинно. Напишите короче 🙂' },
  en: { ask: '✍️ Who is the card for? Type the name of the person you\'re congratulating, e.g. <i>Madina</i>', design: (n) => `Pick a design for <b>${n}</b> 👇`,
    font: 'Pick the lettering 👇', fonts: ['1 · Classic', '2 · Handwritten', '3 · Simple'],
    locked: (n, p, free, k, u, l) => `⭐ <b>${n}</b> · ${p}\n\nUnlock it once, make as many cards as you like.` + (free ? `\n\nOr free: invite <b>${u} friends</b>, everyone who opens your link counts.\n👥 Invited: <b>${k}/${u}</b>\n🔗 ${l}` : ''), invite: '📤 Invite friends', inviteText: 'Make a beautiful New Year card for your people 🎁', lockBack: '⬅️ Pick a free design', buy: (n) => `⭐ Unlock now for ${n} Stars`, payTitle: 'Premium cards', payDesc: 'Gold, Atlas and Crystal tree designs for unlimited cards.', support: 'Write your payment question here and we will answer.',
    joined: (n, k, u) => `🎉 <b>${n}</b> opened your link! Invited: <b>${k}/${u}</b>`, unlocked: '⭐ New designs unlocked! Here is your card:', unlockedBtn: '🎁 Make a premium card',
    caption: (bot, id) => `🎄 A New Year card\n\nMake one for your people too 👉 https://t.me/${bot}?start=c${id}`,
    done: '✅ Done! Tap «📤 Send» and pick who gets it.', send: '📤 Send', inlineTitle: '🎁 Send the card', inlineMake: '🎁 Make a card',
    b: { wish: '🔄 Other wish', edit: '✏️ Edit', again: '🎁 New card', design: '🎨 Design', font: '🔤 Font', sign: '✍️ Signature', own: '📝 My own wish', back: '⬅️ Back' }, title: 'A New Year card', makeYours: 'Make your own card',
    askSign: '✍️ Type your name for the signature, e.g. <i>Nurbek</i>', askOwn: '✨ Write your wish (up to 250 characters):', busy: '⏳ One second, making it...', start: '🎁 Make a greeting card', tooLong: 'Too long. Please make it shorter 🙂' }
};
const ct = (lang) => CT[lang] || CT.uz;
const escH = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function cardSorry(chatId) {
  return tg.call('sendMessage', { chat_id: chatId, text: '⏳ Rasm chizishda xatolik bo\'ldi. Bir daqiqadan keyin qayta urinib ko\'ring 🙏' }).catch(() => {});
}
/** How many new people came into the bot through this person's invite link (t.me/<bot>?start=i<id>). */
/** Friends who opened your card or invite link in the bot: anyone new to you counts, new to Archa or not (each person once). */
async function cardFriends(userId) {
  const r = await q(`SELECT count(*)::int AS n FROM card_invites WHERE inviter=$1`, [userId]).catch(() => ({ rows: [{ n: 0 }] }));
  return r.rows[0].n;
}
/** A card design: free ones always; premium ones bought one by one or in a bundle (Telegram Stars before counts as all),
 *  or the cheapest tier after Shop.FRIENDS friends (public/catalog.js). */
async function cardOpen(userId, designId, known) {
  const c = Shop.cardOf(designId);
  if (!c || !c.tier) { return !!c; }
  return Pay.has(userId, 'card:' + designId, known).catch(() => false);
}
/** Which premium designs this person has open, as a Set of ids. */
async function cardsOpen(userId) {
  const s = await Pay.state(userId).catch(() => null);
  return new Set(s ? s.owned.cards : []);
}
const somTxt = (n) => Number(n).toLocaleString('en-US').replace(/,/g, ' ');
// the button under a locked design: the checkout in the app (card number, receipt), when card payments are on
const PAYBTN = { uz: (p) => `💳 Hoziroq ochish · ${p} so'm`, ru: (p) => `💳 Открыть сейчас · ${p} сум`, en: (p) => `💳 Unlock now · ${p} so'm` };
const payBtn = (lang) => ({ text: (PAYBTN[lang] || PAYBTN.uz)(somTxt(Pay.priceOf('card'))), web_app: { url: `${APP_URL}/?pay=card` } });
const STAR_PRICE = Number(process.env.CARD_STARS || 30);
const inviteLink = (userId) => `https://t.me/${BOT_USERNAME}?start=c${userId}`; // friends land straight in the card maker
function cardAsk(chatId, userId, lang) {
  Letters.cancel(userId); // making a card now: the next text is the card's name, not a letter
  cardFlow.set(userId, { step: 'to', lang, design: 'night', font: 'classic', wish: 0, own: '', from: '', to: '', at: Date.now() });
  return tg.call('sendMessage', { chat_id: chatId, text: ct(lang).ask, parse_mode: 'HTML' });
}
// 📤 Send: with inline mode on, Telegram opens a chat picker and drops the card itself in; otherwise share the link
let INLINE = false;
const lastCard = new Map(); // userId → { file, lang }: the card the Send button shares
function rememberCard(userId, r, lang) {
  const ph = r && r.ok && r.result && r.result.photo;
  if (!ph || !ph.length) { return; }
  const file = ph[ph.length - 1].file_id;
  lastCard.delete(userId); lastCard.set(userId, { file, lang });
  if (lastCard.size > 50000) { lastCard.delete(lastCard.keys().next().value); }
  // kept in the database too: 📤 Send must still find the card after a deploy or restart
  q('INSERT INTO card_last (user_id, file, lang) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET file=EXCLUDED.file, lang=EXCLUDED.lang, at=now()', [userId, file, lang]).catch(() => {});
}
async function lastCardOf(userId) {
  let c = lastCard.get(userId);
  if (c) { return c; }
  const r = (await q('SELECT file, lang FROM card_last WHERE user_id=$1', [userId]).catch(() => ({ rows: [] }))).rows[0];
  if (r) { c = { file: r.file, lang: r.lang }; lastCard.set(userId, c); }
  return c || null;
}
const sendBtn = (tx, userId) => INLINE
  ? { text: tx.send, switch_inline_query_chosen_chat: { query: 'card', allow_user_chats: true, allow_group_chats: true, allow_bot_chats: false, allow_channel_chats: false } }
  : { text: tx.send, url: `https://t.me/share/url?url=${encodeURIComponent(inviteLink(userId))}&text=${encodeURIComponent(tx.inviteText)}` };
const cardMainKb = (tx, userId) => ({ inline_keyboard: [
  [sendBtn(tx, userId)],
  [{ text: tx.b.wish, callback_data: 'cw' }, { text: tx.b.edit, callback_data: 'ce' }],
  [{ text: tx.b.again, callback_data: 'cn' }]] });
const cardEditKb = (tx) => ({ inline_keyboard: [
  [{ text: tx.b.design, callback_data: 'cb' }, { text: tx.b.font, callback_data: 'cs' }],
  [{ text: tx.b.sign, callback_data: 'cg' }, { text: tx.b.own, callback_data: 'co' }],
  [{ text: tx.b.back, callback_data: 'cx' }]] });
const cardCaption = (tx, userId) => `🎄 ${tx.title}\n\n🎁 <a href="https://t.me/${BOT_USERNAME}?start=c${userId}">${tx.makeYours}</a>`;

/** The 6 designs to pick from. msgId: turn that message (the card) back into the picker instead of sending a new one. */
async function cardPickDesign(chatId, userId, f, msgId) {
  f.step = 'design'; f.at = Date.now();
  // one picture for everyone (the designs with their prices), the buttons say what is open for this person
  const mine = await cardsOpen(userId), D = Cards.Art.DESIGNS, rows = [];
  const tags = null; // one payment opens every design: the sheet just marks them PREMIUM
  for (let i = 0; i < D.length; i += 4) {
    rows.push(D.slice(i, i + 4).map((d, j) => ({ text: (i + j + 1) + (d.free ? '' : mine.has(d.id) ? ' ⭐' : ' 🔒'), callback_data: 'cd:' + (i + j + 1) })));
  }
  if (msgId && f.cardMsg) { rows.push([{ text: ct(f.lang).b.back, callback_data: 'cx' }]); }
  const opts = { caption: ct(f.lang).design(escH(f.to)), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } };
  const key = 'premium';
  const pic = pickerIds[key] || await Cards.pickerJpeg(tags);
  const r = msgId ? await tg.editPhoto(chatId, msgId, pic, opts) : await tg.sendPhotoTo(chatId, pic, opts);
  if (r.ok && !pickerIds[key] && r.result && r.result.photo) { const ph = r.result.photo; pickerIds[key] = ph[ph.length - 1].file_id; }
  if (!r.ok && msgId) { return cardPickDesign(chatId, userId, f, null); }
  return r;
}
/** The same card in the 3 fonts to pick from; msgId turns that message (picker or card) into the font sheet. */
async function cardPickFont(chatId, f, msgId) {
  f.step = 'font'; f.at = Date.now();
  const tx = ct(f.lang);
  const rows = [tx.fonts.map((n, i) => ({ text: n, callback_data: 'cf:' + (i + 1) }))];
  if (msgId && f.cardMsg === msgId) { rows.push([{ text: tx.b.back, callback_data: 'cx' }]); }
  const opts = { caption: tx.font, reply_markup: { inline_keyboard: rows } };
  const buf = await Cards.fontsJpeg(f, tx.fonts);
  const r = msgId ? await tg.editPhoto(chatId, msgId, buf, opts) : null;
  return r && r.ok ? r : tg.sendPhotoTo(chatId, buf, opts);
}
/** Shows the card: msgId updates that message in place (picker → card, or a change), otherwise a new message. */
async function cardSend(chatId, userId, f, msgId) {
  f.step = 'done'; f.at = Date.now();
  const tx = ct(f.lang);
  const buf = await Cards.cardJpeg(f);
  const opts = { caption: cardCaption(tx, userId), parse_mode: 'HTML', reply_markup: cardMainKb(tx, userId) };
  let r = msgId ? await tg.editPhoto(chatId, msgId, buf, opts) : null;
  if (!r || !r.ok) {
    if (f.cardMsg && f.cardMsg !== msgId) { tg.call('editMessageReplyMarkup', { chat_id: chatId, message_id: f.cardMsg, reply_markup: { inline_keyboard: [] } }).catch(() => {}); }
    r = await tg.sendPhotoTo(chatId, buf, opts);
  }
  if (r.ok) { f.cardMsg = msgId && r.result && !r.result.chat ? msgId : (r.result && r.result.message_id) || msgId; }
  rememberCard(userId, r, f.lang);
  log({ id: userId }, 'card_bot', null, { design: f.design, font: f.font, wish: f.wish, lang: f.lang });
  if (!f.toldForward) { f.toldForward = true; await tg.call('sendMessage', { chat_id: chatId, text: tx.done }); }
  return r;
}
/** A text message while making a card (the name, a signature or their own wish). Returns true when it was used. */
async function cardText(msg) {
  if (/^\//.test(msg.text || '')) { return false; }
  const f = await flowOf(msg.from.id);
  if (!f || !['to', 'sign', 'own'].includes(f.step) || /^\//.test(msg.text)) { return false; }
  const tx = ct(f.lang), v = clean(msg.text, 400);
  if (f.step === 'own') {
    if (v.length > 250) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: tx.tooLong }); return true; }
    f.own = v; f.wish = -1; await cardSend(msg.chat.id, msg.from.id, f, null); return true;
  }
  if (v.length > 28) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: tx.tooLong }); return true; }
  if (f.step === 'sign') { f.from = v; await cardSend(msg.chat.id, msg.from.id, f, null); return true; }
  f.to = v; f.cardMsg = null; await cardPickDesign(msg.chat.id, msg.from.id, f, null); return true;
}
/** Tells the person who invited that a friend joined, and when premium opens. */
async function inviteJoined(inviterId, name) {
  const u = (await q('SELECT lang, can_notify FROM users WHERE id=$1', [inviterId])).rows[0];
  if (!u || !u.can_notify) { return; }
  const tx = ct(u.lang), k = await cardFriends(inviterId), need = Cards.Art.UNLOCK;
  if (k > need) { return; } // after unlocking, no more messages for every friend
  await sendUser({ chat_id: inviterId, text: tx.joined(escH(name), Math.min(k, need), need), parse_mode: 'HTML' });
  if (k === need) { await premiumOpened(inviterId, inviterId, u.lang); }
}
/** Buttons under the card messages. Returns true when handled. */
async function cardCallback(cb) {
  const d = cb.data || '';
  if (/^(card|cd:\d\d?|cf:\d|cw|cb|cs|cg|co|cn|ce|cx)$/.test(d) && !cardReady && d !== 'card' && d !== 'cn' && d !== 'cg' && d !== 'co') { cardWorker(); }
  if (!/^(card|cd:\d\d?|cf:\d|cw|cb|cs|cg|co|cn|ce|cx|cpay)$/.test(d)) { return false; }
  await tg.call('answerCallbackQuery', { callback_query_id: cb.id });
  const uid = cb.from.id, chat = cb.message ? cb.message.chat.id : uid, mid = cb.message ? cb.message.message_id : null;
  Letters.cancel(uid); // a card button: whatever they type next belongs to the card
  const lang = (await q('SELECT lang FROM users WHERE id=$1', [uid]).catch(() => ({ rows: [] }))).rows[0];
  const lg = lang ? lang.lang : 'uz';
  // paying needs no card in progress
  if (d === 'cpay') {
    // "make a card" after paying, or "unlock": the designs, each with its price and what is open for this person
    const pf = await flowOf(uid);
    if (pf && pf.to) { await cardPickDesign(chat, uid, pf, null); } else { await cardAsk(chat, uid, pf ? pf.lang : lg); }
    log({ id: uid }, 'card_pay_open', null, null);
    return true;
  }
  let f = await flowOf(uid);
  if (d === 'card' || d === 'cn' || !f) { return cardAsk(chat, uid, f ? f.lang : lg).then(() => true); }
  const tx = ct(f.lang);
  if (d.startsWith('cd:')) {
    const i = Number(d.slice(3)) - 1, dz = Cards.Art.DESIGNS[i];
    if (!dz) { return true; }
    if (!dz.free && !(await cardOpen(uid, dz.id))) {
      const k = await cardFriends(uid), free = true; // friends open every design
      f.want = dz.id; f.at = Date.now(); // after paying or unlocking, the card comes straight in this design
      const link = inviteLink(uid);
      const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tx.inviteText)}`;
      const nm = escH(Shop.name('card', f.lang)); // one payment: all the premium designs
      log({ id: uid }, 'card_locked', null, { design: dz.id });
      await tg.call('sendMessage', { chat_id: chat, text: tx.locked(nm, somTxt(Pay.priceOf('card:' + dz.id)) + (f.lang === 'ru' ? ' сум' : " so'm"), free, k, Shop.FRIENDS, link), parse_mode: 'HTML', disable_web_page_preview: true,
        reply_markup: { inline_keyboard: (Pay.on() ? [[payBtn(f.lang)]] : []).concat(free ? [[{ text: tx.invite, url: share }]] : [], [[{ text: tx.lockBack, callback_data: 'cb' }]]) } });
      return true;
    }
    f.design = dz.id; await cardPickFont(chat, f, mid); return true;
  }
  if (!f.to) { return cardAsk(chat, uid, f.lang).then(() => true); }
  if (d.startsWith('cf:')) { f.font = Cards.Art.FONTS[Number(d.slice(3)) - 1] || 'classic'; await cardSend(chat, uid, f, mid); return true; }
  if (d === 'cw') { f.wish = f.wish === -1 ? 0 : (f.wish + 1) % Cards.Art.WISHES.uz.length; await cardSend(chat, uid, f, mid); return true; }
  if (d === 'cb') { await cardPickDesign(chat, uid, f, mid); return true; }
  if (d === 'cs') { await cardPickFont(chat, f, mid); return true; }
  if (d === 'ce') { await tg.call('editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: cardEditKb(tx) }); return true; }
  if (d === 'cx') { if ((f.step === 'design' || f.step === 'font') && f.cardMsg === mid) { await cardSend(chat, uid, f, mid); } else { f.step = 'done'; await tg.call('editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: cardMainKb(tx, uid) }); } return true; }
  if (d === 'cg') { f.step = 'sign'; await tg.call('sendMessage', { chat_id: chat, text: tx.askSign, parse_mode: 'HTML' }); return true; }
  if (d === 'co') { f.step = 'own'; await tg.call('sendMessage', { chat_id: chat, text: tx.askOwn }); return true; }
  return true;
}

async function onCallback(cb) {
  if (cb.from && /^kp:/.test(cb.data || '') && await Channels.onCallback(cb).catch((e) => { console.warn('[channels] tap', e.message); return true; })) { return; }
  if (cb.from && /^nl:/.test(cb.data || '') && await Letters.onCallback(cb).catch((e) => { console.warn('[letters] tap', e.message); return true; })) { return; }
  if (cb.from && /^po:/.test(cb.data || '') && await Pay.onCallback(cb).catch((e) => { console.warn('[pay] tap', e.message); return true; })) { return; }
  if (cb.from && await cardCallback(cb).catch((e) => { console.warn('[card]', e.message); cardSorry(cb.from.id); return true; })) { return; }
  const st = /^st:(y|n):(-?\d+)$/.exec(cb.data || '');
  if (st && cb.from && ADMIN_IDS.has(String(cb.from.id))) {
    await tg.call('answerCallbackQuery', { callback_query_id: cb.id });
    const chat = await tg.call('getChat', { chat_id: st[2] });
    if (st[1] === 'y' && chat.ok && !chat.result.username) { return addStorage(st[2], cb.from.id, chat.result.title || st[2]); }
    return tg.call('sendMessage', { chat_id: cb.from.id, text: st[1] === 'y' ? 'That channel is public, so it can\'t store pictures.' : 'OK, the bot won\'t post there.' });
  }
  const m = /^r:(\d+)$/.exec(cb.data || '');
  await tg.call('answerCallbackQuery', { callback_query_id: cb.id });
  if (!m || !cb.from) { return; }
  const p = (await q(`SELECT p.id, p.name, u.lang FROM plays p JOIN trees t ON t.id=p.tree_id JOIN users u ON u.id=t.owner_id
                      WHERE p.id=$1 AND t.owner_id=$2 AND t.deleted_at IS NULL`, [Number(m[1]), cb.from.id])).rows[0];
  if (!p) { return; }
  const tx = L(p.lang);
  const r = await tg.call('sendMessage', { chat_id: cb.from.id, text: tx.replyPrompt(p.name.split(' ')[0]), reply_markup: { force_reply: true, input_field_placeholder: tx.replyPh } });
  if (r.ok) { await q('UPDATE plays SET reply_prompt_id=$2 WHERE id=$1', [p.id, r.result.message_id]); }
}

/** Which wish a Telegram reply is answering: the wish message, the reply prompt, or (older messages) the wish text itself. */
async function wishFor(ownerId, replied) {
  const byId = (await q(`SELECT p.id FROM plays p JOIN trees t ON t.id=p.tree_id
                         WHERE t.owner_id=$1 AND (p.wish_msg_id=$2 OR p.reply_prompt_id=$2) ORDER BY p.id DESC LIMIT 1`, [ownerId, replied.message_id])).rows[0];
  if (byId) { return byId.id; }
  const text = String(replied.text || '');
  if (!text) { return null; }
  const byText = (await q(`SELECT p.id FROM plays p JOIN trees t ON t.id=p.tree_id
                           WHERE t.owner_id=$1 AND p.wish IS NOT NULL AND position(p.wish in $2) > 0 ORDER BY length(p.wish) DESC, p.id DESC LIMIT 1`, [ownerId, text])).rows[0];
  return byText ? byText.id : null;
}

/** An admin adds the bot to a channel as admin → that channel becomes the silent picture storage. */
async function onMyChatMember(c) {
  if (!c.from || c.chat.type === 'private') { return; }
  const st = c.new_chat_member && c.new_chat_member.status;
  const id = String(c.chat.id);
  // a channel: the tree-in-a-channel flow (src/channels.js). Admins too when they came from the app's "post to my channel";
  // otherwise an admin adding the bot to a private channel is offered picture storage, as before
  if (c.chat.type === 'channel' && (!ADMIN_IDS.has(String(c.from.id)) || Channels.hasIntent(c.from.id))) {
    await Channels.onBotMember(c).catch((e) => console.warn('[channels] member', e.message));
    return;
  }
  if (!ADMIN_IDS.has(String(c.from.id))) { return; }
  if (st === 'administrator') {
    // never post into a public channel, and never use a private one without the admin saying yes
    if (c.chat.username || STORAGE.includes(id)) { return; }
    tg.call('sendMessage', { chat_id: c.from.id, text: `The bot is now admin in «${c.chat.title || id}». Use this private channel to store share pictures? (The bot posts a picture there for every share.)`,
      reply_markup: { inline_keyboard: [[{ text: '✅ Yes, store pictures there', callback_data: `st:y:${id}` }, { text: 'No', callback_data: `st:n:${id}` }]] } });
  } else if ((st === 'left' || st === 'kicked' || st === 'member') && STORAGE.includes(id)) {
    STORAGE = STORAGE.filter((x) => x !== id);
    if (STORAGE.length) { await q("UPDATE settings SET value=$1 WHERE key='storage_chat'", [STORAGE.join(',')]); }
    else { await q("DELETE FROM settings WHERE key='storage_chat'"); }
    tg.call('sendMessage', { chat_id: c.from.id, text: STORAGE.length
      ? `«${c.chat.title || id}» removed. ${STORAGE.length} storage channel(s) left.`
      : 'The bot is no longer admin in any storage channel, so share pictures went back to the old place. Add it as admin to a channel again to move them.' });
  }
}

const codeTries = new Map(); // telegram id → times a tree code was typed (last hour)
/** 📤 Send from a card: answers with that person's latest card, ready to drop into the chat they picked. */
async function onInlineQuery(iq) {
  if (/^quti\b/.test(iq.query || '')) {
    const u = (await q('SELECT first_name, lang FROM users WHERE id=$1', [iq.from.id]).catch(() => ({ rows: [] }))).rows[0] || {};
    const result = await boxResult({ id: iq.from.id, name: u.first_name || iq.from.first_name }, u.lang || 'uz');
    log({ id: iq.from.id }, 'share', null, { kind: 'box', via: 'bot' });
    return tg.call('answerInlineQuery', { inline_query_id: iq.id, results: [result], cache_time: 0, is_personal: true });
  }
  const c = await lastCardOf(iq.from.id);
  const lang = c ? c.lang : (/^ru/.test(iq.from.language_code || '') ? 'ru' : /^en/.test(iq.from.language_code || '') ? 'en' : 'uz');
  const tx = ct(lang);
  const results = c ? [{ type: 'photo', id: 'c' + iq.from.id, photo_file_id: c.file, title: tx.inlineTitle, caption: cardCaption(tx, iq.from.id), parse_mode: 'HTML' }] : [];
  await tg.call('answerInlineQuery', { inline_query_id: iq.id, results, cache_time: 0, is_personal: true,
    button: c ? undefined : { text: tx.inlineMake, start_parameter: 'tabrik' } });
  if (c) { log({ id: iq.from.id }, 'card_send', null, null); }
}
/** Telegram Stars: confirm the premium purchase is still valid, then open premium when the payment lands. */
async function onPreCheckout(pq) {
  // a shop item (src/pay.js starsLink): order, person and exact amount checked there
  const shop = /^shop:/.test(pq.invoice_payload || '');
  const ok = shop ? await Pay.starsCheck(pq).catch(() => false)
    : /^prem:\d+$/.test(pq.invoice_payload || '') && pq.currency === 'XTR' && pq.total_amount >= STAR_PRICE;
  await tg.call('answerPreCheckoutQuery', ok ? { pre_checkout_query_id: pq.id, ok: true } : { pre_checkout_query_id: pq.id, ok: false, error_message: 'Please try again' });
}
/** Premium just opened: a card in progress comes back at once in the premium design they tapped (no name or
 *  design questions again); with no card in progress they go straight to the name question. */
async function premiumOpened(chatId, userId, lang) {
  const tx = ct(lang), f = await flowOf(userId);
  await tg.call('sendMessage', { chat_id: chatId, text: f && f.to ? tx.unlocked : tx.unlocked.split('!')[0] + '!' });
  if (f && f.to) {
    f.design = f.want && await cardOpen(userId, f.want) ? f.want : 'archa'; delete f.want;
    return cardSend(chatId, userId, f, null);
  }
  return cardAsk(chatId, userId, lang);
}
async function onPaid(msg) {
  const p = msg.successful_payment;
  if (/^shop:/.test(p.invoice_payload || '')) { return Pay.starsPaid(msg); }
  await q('INSERT INTO card_premium (user_id, stars, charge_id) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET stars=card_premium.stars+EXCLUDED.stars, charge_id=EXCLUDED.charge_id',
    [msg.from.id, p.total_amount, p.telegram_payment_charge_id]);
  log({ id: msg.from.id, name: msg.from.first_name }, 'card_paid', null, { stars: p.total_amount, charge: p.telegram_payment_charge_id });
  const lg = (await q('SELECT lang FROM users WHERE id=$1', [msg.from.id])).rows[0];
  await premiumOpened(msg.chat.id, msg.from.id, lg ? lg.lang : 'uz');
}
async function onUpdate(u) {
  if (QB.maybe(u) && await QB.onUpdate(u)) { return; }
  if (u.inline_query) { return onInlineQuery(u.inline_query).catch((e) => console.warn('[inline]', e.message)); }
  if (u.my_chat_member) { return onMyChatMember(u.my_chat_member); }
  // a channel post: the only thing the bot does in a channel is the Qorbobo game, started with /qorbobo
  if (u.channel_post) { return QB.onChannelPost(u.channel_post).catch((e) => console.warn('[qorbobo] channel', e.message)); }
  if (u.chat_member) { return Partners.onChatMember(u.chat_member).catch((e) => console.warn('[partners]', e.message)); }
  // a join request to a partner channel that collects them: counted, and the person goes on; it is not accepted here
  if (u.chat_join_request) { return Partners.onJoinRequest(u.chat_join_request).catch((e) => console.warn('[partners]', e.message)); }
  if (u.callback_query) { return onCallback(u.callback_query); }
  if (u.pre_checkout_query) { return onPreCheckout(u.pre_checkout_query); }
  const msg = u.message;
  if (msg && msg.successful_payment && msg.from) { return onPaid(msg); }
  if (!msg || !msg.text || !msg.from) { return; }
  // Archa's own chat is private. In a group the only thing it does is the Qorbobo game (handled above), so everything else
  // from a group stops here: where the bot was made an admin it is handed every message people write, and each one used to
  // save its sender as an Archa user and try to answer with the private welcome (refused by Telegram: BUTTON_TYPE_INVALID).
  if (msg.chat.type !== 'private') { return; }
  if (/^\/paysupport(@\w+)?$/.test(msg.text)) {
    const lg = (await q('SELECT lang FROM users WHERE id=$1', [msg.from.id])).rows[0];
    return tg.call('sendMessage', { chat_id: msg.chat.id, text: ct(lg ? lg.lang : 'uz').support });
  }
  const name = clean(msg.from.first_name || 'Friend', NAME_MAX);
  const saved = await q(`INSERT INTO users (id, first_name, username, lang, can_notify) VALUES ($1,$2,$3,$4,TRUE)
           ON CONFLICT (id) DO UPDATE SET can_notify=TRUE RETURNING lang, (xmax = 0) AS fresh, source`, [msg.from.id, name, msg.from.username || null, langOf(msg.from.language_code)]);
  if (saved.rows[0] && saved.rows[0].fresh) { userAdds.users++; M2.hit(msg.from.id); }
  // an invite link: counts only for someone new to Archa (never for yourself or people already here)
  const inv = /^\/start\s+[ic](\d{3,15})$/.exec(msg.text); // i = invite link, c = the link inside a card (opens the card maker)
  if (inv && inv[1] !== String(msg.from.id)) {
    if (saved.rows[0].fresh && !saved.rows[0].source) { await q('UPDATE users SET source=$2 WHERE id=$1 AND source IS NULL', [msg.from.id, 'i' + inv[1]]).catch(() => {}); }
    // every person counts once per inviter, also people who already had Archa
    const added = await q('INSERT INTO card_invites (inviter, friend) SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM users WHERE id=$1) ON CONFLICT DO NOTHING RETURNING 1', [Number(inv[1]), msg.from.id]).catch(() => ({ rows: [] }));
    if (added.rows[0]) { inviteJoined(Number(inv[1]), name).catch((e) => console.warn('[invite]', e.message)); }
  }
  const tx = L(saved.rows[0].lang);
  const lm = /^\/start\s+L([A-Za-z0-9]{16,40})$/.exec(msg.text);
  if (lm) {
    const n = webLogins.get(lm[1]);
    const lang = saved.rows[0].lang;
    const say = { uz: ['✅ Saytga kirdingiz. Brauzerga qayting, archangiz o\'sha yerda.', '⏳ Havola eskirgan. Saytda «Telegram bilan kirish»ni qayta bosing.'],
      ru: ['✅ Вы вошли на сайт. Вернитесь в браузер, ваша ёлка там.', '⏳ Ссылка устарела. На сайте нажмите «Войти через Telegram» ещё раз.'],
      en: ['✅ You are logged in on the website. Go back to the browser, your tree is there.', '⏳ This link expired. Tap "Log in with Telegram" on the website again.'] }[lang] || [];
    if (n && !n.id && Date.now() - n.at < 10 * 60000) {
      n.id = msg.from.id;
      let code = null;
      if (n.webId) { code = await adoptWeb({ id: msg.from.id, name }, n.webId).catch((e) => { console.warn('[adopt]', e.message); return null; }); }
      if (!code) { code = (await q('SELECT code FROM trees WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', [msg.from.id]).catch(() => ({ rows: [] }))).rows[0]; code = code && code.code; }
      if (n.webId) {
        const ok = { uz: ['✅ Telegram ulandi! Archang endi shu yerda: do\'stlaring archangga chiqqanda shu botda xabar olasan.', '✅ Telegram ulandi! Natijalaring saqlandi.', '🎄 Archamni ochish'],
          ru: ['✅ Telegram подключён! Твоя ёлка теперь здесь: когда друзья придут на неё, бот напишет.', '✅ Telegram подключён! Твои результаты сохранены.', '🎄 Открыть ёлку'],
          en: ['✅ Telegram connected! Your tree lives here now: this bot messages you when friends land on it.', '✅ Telegram connected! Your results are saved.', '🎄 Open my tree'] }[lang] || [];
        const body = { chat_id: msg.chat.id, text: code ? ok[0] : ok[1] };
        if (code) { body.reply_markup = { inline_keyboard: [[{ text: ok[2], web_app: { url: `${APP_URL}/?t=${code}` } }]] }; }
        return tg.call('sendMessage', body);
      }
      return tg.call('sendMessage', { chat_id: msg.chat.id, text: say[0] });
    }
    return tg.call('sendMessage', { chat_id: msg.chat.id, text: say[1] });
  }
  // the 3-digit code someone set when paying to the admin's phone number in Click (src/pay.js askCode); before the
  // letter and card flows, which would otherwise take those digits as text
  if (!ADMIN_IDS.has(String(msg.from.id)) && await Pay.onText(msg).catch((e) => { console.warn('[pay] code', e.message); return false; })) { return; }
  if (!msg.reply_to_message && await Letters.onText(msg).catch((e) => { console.warn('[letters]', e.message); return false; })) { return; }
  if (!msg.reply_to_message && await cardText(msg).catch((e) => { console.warn('[card]', e.message); cardSorry(msg.chat.id); return true; })) { return; }
  if (msg.reply_to_message && !/^\//.test(msg.text) && msg.reply_to_message.from && msg.reply_to_message.from.is_bot) {
    const playId = await wishFor(msg.from.id, msg.reply_to_message);
    if (playId) {
      const delivered = await saveReply(playId, msg.from.id, msg.text).catch((e) => { console.warn('[reply]', e.message); return null; });
      if (delivered !== null) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: delivered ? tx.replySent : tx.replyStored, reply_to_message_id: msg.message_id }); }
      return;
    }
    if (/💌|tilak|пожелани|wish/i.test(String(msg.reply_to_message.text || ''))) {
      await tg.call('sendMessage', { chat_id: msg.chat.id, text: tx.replyLost, reply_to_message_id: msg.message_id });
      return;
    }
  }
  const isAdmin = ADMIN_IDS.has(String(msg.from.id));
  if (isAdmin && msg.chat.type === 'private' && /^\/stat(s|istics)?(@\w+)?$/.test(msg.text)) {
    const r = await botStats().catch((e) => ({ error: e.message }));
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: r.error ? 'Could not count right now, try again in a minute.' : r.text, parse_mode: 'HTML' });
    return;
  }
  if (isAdmin && msg.chat.type === 'private' && /^\/(today|funcs|morning|recap)\b/.test(msg.text) && await Daily.command(msg)) { return; }
  if (isAdmin && msg.chat.type === 'private' && /^\/partner\b/.test(msg.text) && await Partners.command(msg)) { return; }
  if (isAdmin && msg.chat.type === 'private' && /^\/webads\b/.test(msg.text)) {
    const say = (text) => tg.call('sendMessage', { chat_id: msg.chat.id, text, parse_mode: 'HTML', disable_web_page_preview: true });
    const today = async () => Object.fromEntries((await q("SELECT type, n FROM stat_days WHERE day = (now() AT TIME ZONE 'Asia/Tashkent')::date AND type LIKE 'wa\\_%'").catch(() => ({ rows: [] }))).rows.map((r) => [r.type, r.n]));
    if (await WebAds.command(msg, say, today).catch((e) => { console.warn('[webads] cmd', e.message); return true; })) { return; }
  }
  const gm = isAdmin && msg.chat.type === 'private' && /^\/groupmsg(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(msg.text);
  if (gm) { await GroupMsg.command(msg, gm[1] || '').catch((e) => console.warn('[groupmsg] cmd', e.message)); return; }
  if (isAdmin && msg.chat.type === 'private' && /^\/letters(@\w+)?(\s|$)/.test(msg.text)) { await Letters.command(msg).catch((e) => console.warn('[letters] cmd', e.message)); return; }
  const pf = isAdmin && msg.chat.type === 'private' && /^\/prof(?:@\w+)?(?:\s+(\d+))?\s*$/.exec(msg.text);
  if (pf) {
    // a CPU profile of the live server for a few seconds (default 20, at most 60): which code takes the core
    const sec = Math.min(60, Math.max(5, Number(pf[1]) || 20));
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: `🔬 recording ${sec}s…` }).catch(() => {});
    Prof.profile(sec).then((r) => {
      const text = Prof.report(r);
      console.log('[prof]\n' + text);
      return tg.call('sendMessage', { chat_id: msg.chat.id, text: text.slice(0, 4000) });
    }).catch((e) => tg.call('sendMessage', { chat_id: msg.chat.id, text: '🔬 ' + e.message }).catch(() => {}));
    return;
  }
  if (isAdmin && msg.chat.type === 'private' && /^\/pay(@\w+)?(\s|$)/.test(msg.text)) { await Pay.command(msg).catch((e) => console.warn('[pay] cmd', e.message)); return; }
  if (isAdmin && msg.chat.type === 'private' && /^\/channels\b/.test(msg.text)) { await Channels.command(msg).catch((e) => console.warn('[channels] cmd', e.message)); return; }
  // a partner channel's own admins see their numbers live with /hisobot
  if (msg.chat.type === 'private' && /^\/(hisobot|qabul)\b/.test(msg.text || '') && await Partners.ownerCommand(msg).catch(() => false)) { return; }
  const mc = isAdmin && msg.chat.type === 'private' && /^\/million(?:@\w+)?\s*(\S*)/.exec(msg.text);
  if (mc) {
    const arg = mc[1].toLowerCase();
    if (arg === 'on' || arg === 'off' || arg === 'auto') {
      MILLION.mode = arg;
      await q("INSERT INTO settings (key, value) VALUES ('m2_landing', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [arg]);
      try { buildLanding(pubStats || {}); } catch (e) { /* the next recount rebuilds it */ }
    }
    const u = liveUsers() || (pubStats ? pubStats.users : 0), left = Math.max(0, MILLION_N - u), at = millionAt(), big = MILLION_N.toLocaleString('en-US');
    await tg.call('sendMessage', { chat_id: msg.chat.id, disable_web_page_preview: true, text: [
      `🎄 The ${big} tree on archa.site: ${millionOn() ? 'showing ✅' : MILLION.mode === 'off' ? 'OFF' : at ? 'over (two days have passed), the phone picture is back' : `not yet. It comes on by itself over the last 10,000 players`} · mode: ${MILLION.mode}`,
      at ? `${big} was reached at ${new Date(at + 5 * 3600000).toISOString().slice(0, 16).replace('T', ' ')} Tashkent time.` : `Players now: ${u.toLocaleString('en-US')} · ${left.toLocaleString('en-US')} to go.`,
      '', '/million on · show it now', '/million auto · by itself over the last 10,000 (the default)', '/million off · the phone picture', '',
      'Try it without switching it on:', `${SHARE_URL}/?million=demo  (the whole show in half a minute)`, `${SHARE_URL}/?million=wait  (as it looks right now)`, `${SHARE_URL}/?million=done  (what later visits see)`
    ].join('\n') });
    return;
  }
  if (isAdmin && msg.chat.type === 'private' && /^\/m2\b/.test(msg.text)) {
    const arg = (/^\/m2(?:@\w+)?\s+(on|off)\b/i.exec(msg.text) || [])[1];
    if (arg) { await M2.setOff(arg.toLowerCase() === 'off'); }
    const m2big = MILLION_N.toLocaleString('en-US');
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: `🎄 ${m2big}\n\n${M2.status()}\n\n/m2 off · end the show for everyone now · /m2 on\nSee it yourself (nothing is counted or saved):`,
      reply_markup: { inline_keyboard: [
        [{ text: '▶️ The countdown, then the moment', web_app: { url: `${APP_URL}/?m2=demo` } }],
        [{ text: '🎉 What people see when they open later', web_app: { url: `${APP_URL}/?m2=done` } }],
        [{ text: `👑 What the ${m2big}th player sees`, web_app: { url: `${APP_URL}/?m2=who` } }]] } });
    return;
  }
  const ic = isAdmin && msg.chat.type === 'private' && /^\/igfollow(?:@\w+)?\s*(\S*)/.exec(msg.text);
  if (ic) {
    const arg = ic[1].replace(/^@/, '');
    if (!arg) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: IGF ? `Instagram follow ask is ON: @${IGF}. Send /igfollow off to stop.` : 'Instagram follow ask is OFF. Send /igfollow @username to ask website players to follow that account before making a tree.' }); return; }
    if (arg === 'off') { IGF = null; await q("DELETE FROM settings WHERE key='ig_follow'"); await tg.call('sendMessage', { chat_id: msg.chat.id, text: 'Instagram follow ask is OFF ✅' }); return; }
    if (!/^[A-Za-z0-9._]{1,30}$/.test(arg)) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: 'That doesn\'t look like an Instagram username.' }); return; }
    IGF = arg; pubAt = 0; // the website picks it up on its next stats read
    await q("INSERT INTO settings (key, value) VALUES ('ig_follow', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [arg]);
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: `Instagram follow ask is ON: @${arg} ✅\nWebsite players see it before making their own tree. /stats shows how many saw it and tapped.` });
    return;
  }
  // the investor page link: admins, and the viewers they add (/investor add <id>), who can only get the link
  const iv = msg.chat.type === 'private' && /^\/investor(?:@\w+)?\s*(.*)$/.exec(msg.text);
  if (iv && (isAdmin || await Investor.isViewer(msg.from.id))) {
    const arg = iv[1].trim(), am = isAdmin && /^(add|remove)\s+(\d{4,15})$/.exec(arg);
    if (am) {
      const on = am[1] === 'add', v = await Investor.setViewer(am[2], on);
      const menu = await investorMenu(am[2], on);
      await tg.call('sendMessage', { chat_id: msg.chat.id, text: on
        ? `✅ ${am[2]} can open the investor page now: the 📊 Investor button is in their menu with the bot${menu ? '' : " (it appears after they press Start in the bot once; /investor works anyway)"}. They can only get the link, nothing else.`
        : `✅ ${am[2]} removed. Send /investor new too if they should lose the page itself.` + `\nViewers: ${[...v].join(', ') || 'none'}` });
      return;
    }
    const rotate = isAdmin && arg === 'new';
    const k = rotate ? await Investor.newKey() : (await Investor.loadKey()) || await Investor.newKey();
    await tg.call('sendMessage', { chat_id: msg.chat.id, disable_web_page_preview: true, text: [
      rotate ? '🔑 New investor link (the old one no longer works):' : "📊 Archa's investor page, live numbers. Please share it only with the people who should see them:",
      `${SHARE_URL}/investor#${k}`,
      ...(isAdmin ? ['', '/investor new · a new link, the old one stops working', '/investor add <id> · let someone get the link from the bot', '/investor remove <id>'] : [])].join('\n'),
      reply_markup: { inline_keyboard: [[{ text: '📊 Open the page', url: `${SHARE_URL}/investor#${k}` }]] } });
    return;
  }
  const jc = isAdmin && /^\/join(?:@\w+)?\s*(\S*)/.exec(msg.text);
  if (jc) {
    const arg = jc[1];
    if (!arg) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: JOIN ? `Must-join is ON: ${JOIN.chat}. Send /join off to turn it off.` : 'Must-join is OFF. Send /join @channel to turn it on (the bot must be admin there).' }); return; }
    if (arg === 'off') { JOIN = null; await q("DELETE FROM settings WHERE key='join_channel'"); await tg.call('sendMessage', { chat_id: msg.chat.id, text: 'Must-join is OFF ✅' }); return; }
    const chat = arg.startsWith('@') || /^-?\d+$/.test(arg) ? arg : '@' + arg;
    const [c, mem] = await Promise.all([tg.call('getChat', { chat_id: chat }), tg.call('getChatMember', { chat_id: chat, user_id: BOT_ID })]);
    if (!c.ok || !mem.ok || !['administrator', 'creator'].includes(mem.result.status)) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: `Can't use ${chat}: make the bot an admin there first.` }); return; }
    JOIN = { chat: c.result.username ? '@' + c.result.username : String(c.result.id), title: c.result.title, url: c.result.username ? `https://t.me/${c.result.username}` : (c.result.invite_link || '') };
    await q("INSERT INTO settings (key, value) VALUES ('join_channel', $1) ON CONFLICT (key) DO UPDATE SET value=$1", [JSON.stringify(JOIN)]);
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: `Must-join is ON ✅ ${JOIN.title} (${JOIN.chat}).\nPeople must join it before making their own tree. Playing friends' trees stays open.\n/join off turns it off.` });
    return;
  }
  const typed = /^\s*(\d{5,6})\s*$/.exec(msg.text) || /^\s*([A-Za-z0-9]{7})\s*$/.exec(msg.text);
  if (typed && !/^\//.test(msg.text)) {
    const tries = (codeTries.get(msg.from.id) || []).filter((x) => Date.now() - x < 3600000);
    tries.push(Date.now()); codeTries.set(msg.from.id, tries);
    if (codeTries.size > 50000) { codeTries.clear(); }
    if (tries.length > 10) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: tx.noCode }); return; }
    // digits are a short code, 7 letters and digits are a tree's own code: each has its index. (One query for both,
    // "short_code::text=$1 OR code=$1", could use neither and read the whole trees table for every typed code.)
    const digits = /^\d{5,6}$/.test(typed[1]);
    const t = (await q(digits ? 'SELECT code, owner_name FROM trees WHERE short_code=$1 AND deleted_at IS NULL'
      : 'SELECT code, owner_name FROM trees WHERE code=$1 AND deleted_at IS NULL', [digits ? Number(typed[1]) : typed[1]])).rows[0];
    log({ id: msg.from.id, name }, 'bot_code', t ? t.code : null, { typed: typed[1], found: !!t });
    if (t) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: tx.startFriend(t.owner_name), reply_markup: { inline_keyboard: [[{ text: tx.play, web_app: { url: `${APP_URL}/?t=${t.code}` } }]] } }); }
    else if (/^\d{5,6}$/.test(typed[1])) { await tg.call('sendMessage', { chat_id: msg.chat.id, text: tx.noCode }); }
    if (t || /^\d{5,6}$/.test(typed[1])) { return; }
  }
  const m = /^\/start(?:\s+([A-Za-z0-9]{4,16}))?/.exec(msg.text);
  if (m && m[1] && /^ny\d+$/.test(m[1])) { return Letters.startWrite(msg.chat.id, { id: msg.from.id }, Number(m[1].slice(2)), saved.rows[0].lang); }
  if (m && m[1] && /^c\d+$/.test(m[1])) { return cardAsk(msg.chat.id, msg.from.id, saved.rows[0].lang); }
  if (m && m[1] && /^i\d+$/.test(m[1])) { m[1] = undefined; }
  log({ id: msg.from.id, name }, m ? 'bot_start' : 'bot_message', m && m[1] ? m[1] : null, m ? { username: msg.from.username || undefined } : { text: msg.text.slice(0, 200) });
  if (!m) { return; }
  let text = tx.start, url = `${APP_URL}/`, btn = tx.open;
  if (m[1] === 'tabrik') { return cardAsk(msg.chat.id, msg.from.id, saved.rows[0].lang); }
  if (m[1]) {
    const t = (await q('SELECT code, owner_name FROM trees WHERE code=$1 AND deleted_at IS NULL', [m[1]])).rows[0];
    if (t) { text = tx.startFriend(t.owner_name); url = `${APP_URL}/?t=${t.code}`; btn = tx.play; }
  }
  const rows = [[{ text: btn, web_app: { url } }]];
  if (!m[1] || url === `${APP_URL}/`) { rows.push([{ text: ct(saved.rows[0].lang).start, callback_data: 'card' }]); }
  // the group game, once it is switched on: one tap, pick a group, and the lobby opens there
  if (msg.chat.type === 'private' && QB.isOpen(msg.from.id) && (!m[1] || url === `${APP_URL}/`)) { rows.push([QB.groupButton(saved.rows[0].lang)]); }
  if (!m[1] || url === `${APP_URL}/`) { rows.push([Letters.button(saved.rows[0].lang)]); } // New Year letters
  await tg.call('sendMessage', { chat_id: msg.chat.id, text, reply_markup: { inline_keyboard: rows } });
}

// ── static ───────────────────────────────────────────────────────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.ico': 'image/x-icon' };
function serveStatic(req, res, pathname) {
  const file = path.normalize(path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(PUBLIC)) { return notFoundPage(req, res); }
  fs.readFile(file, (err, data) => {
    if (err) { return notFoundPage(req, res); }
    const ext = path.extname(file);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'content-length': data.length, 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(data);
  });
}

// A wrong address opened in a browser (a link copied with a typo): a page saying so, with the way back into the game,
// instead of {"error":"not found"}. Pictures and scripts that are missing still get the short JSON answer.
const NOT_FOUND = {
  uz: ['Bu archa topilmadi 🎄', "Havola xato nusxalangan bo'lishi mumkin. Do'stingdan havolani qayta so'ra yoki o'z archangni bezab ol.", "O'z archangni och"],
  ru: ['Эта ёлка не найдена 🎄', 'Возможно, ссылка скопирована с ошибкой. Попроси у друга ссылку ещё раз или наряди свою ёлку.', 'Открыть свою ёлку'],
  en: ["This tree wasn't found 🎄", 'The link may have been copied wrong. Ask your friend for it again, or decorate your own tree.', 'Open your own tree']
};
let favP = null;
/** The Archa mark drawn once as a 48×48 PNG for /favicon.ico. */
function faviconPng() {
  if (!favP) {
    favP = (async () => {
      const { createCanvas, loadImage } = require('@napi-rs/canvas');
      const img = await loadImage(fs.readFileSync(path.join(PUBLIC, 'logo.svg')));
      const c = createCanvas(48, 48); c.getContext('2d').drawImage(img, 0, 0, 48, 48);
      return c.toBuffer('image/png');
    })();
    favP.catch(() => { favP = null; });
  }
  return favP;
}
function notFoundPage(req, res) {
  if (!/text\/html/.test(String(req.headers.accept || ''))) { return send(res, 404, { error: 'not found' }); }
  const al = String(req.headers['accept-language'] || '').toLowerCase();
  const lang = /^ru|^be|^kk|^ky|^tg/.test(al) ? 'ru' : /^en/.test(al) ? 'en' : 'uz';
  const [h, p, b] = NOT_FOUND[lang];
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${h}</title><link rel="icon" href="/logo.svg" type="image/svg+xml">
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box;
background:#0b1a33;color:#fff;font:600 16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center}
h1{font-size:26px;margin:0;font-weight:900}p{margin:0;max-width:340px;opacity:.85}
a{display:block;width:100%;max-width:340px;margin-top:10px;padding:16px;border-radius:16px;background:#ffc93c;color:#3a2400;font-weight:900;text-decoration:none;box-shadow:0 4px 0 #d79a12}</style>
<div style="font-size:64px">🎄</div><h1>${h}</h1><p>${p}</p><a href="/play">${b}</a></html>`);
}

const ASSETS = assets.build(PUBLIC);
const Prof = require('./prof'); // where the one core goes: loop freezes, memory clean-up, /prof
// ── health numbers in the log every minute: how long requests wait, and the slowest ones
// (event-loop lag = everything waits behind one busy task; slow requests = which ones)
const health = { lag: 0, slow: 0, worst: 0, worstPath: '', reqs: 0, gone: 0, slowBy: new Map() };
let lagAt = Date.now();
setInterval(() => { const d = Date.now() - lagAt - 500; if (d > health.lag) { health.lag = d; } lagAt = Date.now(); }, 500).unref();
setInterval(() => {
  if (health.reqs) {
    const top = [...health.slowBy].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ×${n}`).join(', ');
    const d = dbStats();
    console.log(`[db] ${d.n} queries/min · avg ${d.avg}ms · ${d.slow} over 1s · slowest ${d.max}ms · up to ${d.waiting} waiting for a free connection (${d.busy} of ${d.size} in use)${(pr => pr ? ` · pruned ${pr} old log rows` : '')(Prune.stats())}`);
    console.log(`[health] ${health.reqs} req/min · max wait ${health.lag}ms · ${health.slow} slower than 2s${top ? ' (' + top + ')' : ''} · slowest ${health.worst}ms ${health.worstPath} · ${health.gone} dropped by the phone mid-request · ${IMAGES.size} pictures ${Math.round(imgBytes / 1048576)} MB`);
    // shares sent as a link to our picture: how many Telegram came for, and how many were already gone (a red "!")
    console.log(`[share] ${linkStat.linked} sent as a picture link · Telegram took ${linkStat.fetched} (oldest ${Math.round(linkStat.oldest / 1000)} s) · ${linkStat.gone} gone · ${linkStat.pushed} pushed out unsent · ${LINKED.size} waiting, ${Math.round(linkBytes / 1048576)} MB`);
    linkStat.linked = 0; linkStat.fetched = 0; linkStat.gone = 0; linkStat.oldest = 0; linkStat.pushed = 0;
  }
  console.log(Prof.line());
  // bot buttons feel dead when Telegram's queue of updates for us grows: show it next to the numbers
  if (BOT_POLL && health.updates) { console.log(`[poll] ${health.updates} bot updates/min`); }
  const qh = QB.health();
  if (qh.games || qh.lobbies || qh.taps) { console.log(`[qorbobo] ${qh.mode} · ${qh.games} games and ${qh.lobbies} lobbies live · ${qh.taps} taps/min · slowest answer ${qh.worst}ms · ${qh.flood} slow-downs from Telegram${qh.waited ? ` · busy: messages waited up to ${(qh.waited / 1000).toFixed(1)}s, ${qh.skipped} extras skipped` : ''}`); }
  const ch = Channels.health();
  if (ch.posts || ch.posted) { console.log(`[channels] ${ch.channels} channels · ${ch.posts} live posts · ${ch.posted} posted · ${ch.edits} edits this minute`); }
  health.updates = 0;
  if (process.env.BOT_TOKEN && !BOT_POLL) {
    tg.call('getWebhookInfo', {}).then((w) => { if (w.ok) { const x = w.result; console.log(`[webhook] waiting ${x.pending_update_count} · connections ${x.max_connections || '-'}${x.last_error_message ? ' · last error ' + x.last_error_message + ' ' + Math.round(Date.now() / 1000 - x.last_error_date) + 's ago' : ''}`); } }).catch(() => {});
  }
  Object.assign(health, { lag: 0, slow: 0, worst: 0, worstPath: '', reqs: 0, gone: 0 }); health.slowBy.clear();
}, 60000).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const t0 = Date.now(); health.reqs++;
  res.on('finish', () => {
    const ms = Date.now() - t0;
    const where = () => req.method + ' ' + url.pathname.replace(/[A-Za-z0-9]{6,}/g, ':x').slice(0, 40);
    if (ms > 2000) { health.slow++; const k = where(); if (health.slowBy.size < 200 || health.slowBy.has(k)) { health.slowBy.set(k, (health.slowBy.get(k) || 0) + 1); } }
    if (ms > health.worst) { health.worst = ms; health.worstPath = where(); }
  });
  res.gzipOk = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  try {
    // archa.site/ (not the Telegram mini app's address) is the landing page; links that carry a tree
    // or other game parameters (?t=, ?make=, ?dev=) still open the game directly
    // (the mini app opens archa.site/ too: the landing page sends it on to /?tg=1 with Telegram's data, which is the game)
    // Payme's JSON-RPC (src/payme.js): Basic auth, always HTTP 200 with Payme's own error codes
    if (req.method === 'POST' && url.pathname === '/payme') {
      const chunks = []; let size = 0;
      for await (const ch of req) { size += ch.length; if (size > 50000) { break; } chunks.push(ch); }
      let b = null; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { b = null; }
      const out = await Payme.rpc(b, req.headers.authorization).catch((e) => { console.warn('[payme]', e.message); return { jsonrpc: '2.0', id: b && b.id, error: { code: -31008, message: 'Error' } }; });
      if (out.error && out.error.code !== -32504) { console.warn('[payme] answer', b && b.method, out.error.code); }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(out));
    }
    // Click's Prepare and Complete (src/click.js): form-encoded, answered with Click's own error codes
    if (req.method === 'POST' && (url.pathname === '/click/prepare' || url.pathname === '/click/complete')) {
      const chunks = []; let size = 0;
      for await (const ch of req) { size += ch.length; if (size > 20000) { break; } chunks.push(ch); }
      const b = require('./click').parseBody(Buffer.concat(chunks), req.headers['content-type']);
      const out = await Click.callback(b).catch((e) => { console.warn('[click]', e.message); return { error: -8, error_note: 'Error' }; });
      if (out.error !== 0) { console.warn('[click] answer', out.error, out.error_note, 'order', b.merchant_trans_id); }
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(out));
    }
    // AdsGram calls this (the Reward block's "reward URL", archa.site/?ag=[userId]) when someone watched a reward ad to
    // the end: their own count, next to what the app reports (src/pay.js adReport)
    if (req.method === 'GET' && url.pathname === '/' && url.searchParams.has('ag')) {
      const uid = Number(url.searchParams.get('ag'));
      if (uid > 0 && uid < 1e13) { log({ id: uid }, 'ad_verified', null, null); }
      res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok');
    }
    if (req.method === 'GET' && url.pathname === '/' && /(^|\.)archa\.site$/i.test(String(req.headers.host || '').split(':')[0])
        && [...url.searchParams.keys()].every((k) => k === 'lang' || k === 'million' || /^(utm_|fbclid|gclid|igsh|li_)/.test(k))) {
      return assets.serve(req, res, landingLive || ASSETS.landing);
    }
    if (exporter.on && req.method === 'GET' && await exporter.handle(req, res, url)) { return; }
    if (req.method === 'GET' && url.pathname === MJS_PATH) { return assets.serve(req, res, MJS); }
    if (req.method === 'GET' && url.pathname === BJS_PATH) { return assets.serve(req, res, BJS); }
    if (req.method === 'GET' && url.pathname === '/m3.js') { return assets.serve(req, res, BJS_APP); }
    if (req.method === 'GET' && ASSETS.files.has(url.pathname)) { return assets.serve(req, res, ASSETS.files.get(url.pathname)); }
    // short web link for Instagram's Link sticker (shows our name instead of T.ME), forwards to the tree in Telegram
    // straight to Instagram's story camera (Telegram only opens web links, so this page makes the jump)
    if (req.method === 'GET' && url.pathname === '/ig') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' });
      return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Instagram Story</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0b1a33;color:#fff;font:700 17px system-ui;text-align:center;padding:24px}
a{display:block;width:100%;max-width:340px;padding:16px;border-radius:16px;color:#fff;text-decoration:none;background:linear-gradient(90deg,#feda75,#fa7e1e,#d62976)}
#alt{display:none;opacity:.85;max-width:340px;line-height:1.4}#alt a{background:none;padding:6px;text-decoration:underline}</style>
<div style="font-size:54px">📸</div><a id="go" href="instagram://story-camera"></a><p id="alt"></p>
<script>
var l=(navigator.language||'').toLowerCase(),T=l.indexOf('ru')===0?['Открыть сторис Instagram','Instagram не открылся? Открой его сам: + → История.','Открыть сайт Instagram']
 :l.indexOf('uz')===0||!/^en/.test(l)?['Instagram Story ochish',"Instagram ochilmadimi? O'zingiz oching: + → Story.",'Instagram saytini ochish']
 :['Open Instagram Story','Instagram did not open? Open it yourself: + → Story.','Open the Instagram website'];
document.getElementById('go').textContent=T[0];
var a=document.getElementById('alt');a.innerHTML=T[1]+'<br><a href="https://www.instagram.com/">'+T[2]+'</a>';
setTimeout(function(){a.style.display='block'},1500);
location.href='instagram://story-camera';
</script>`);
    }
    const SITE = 'https://' + (String(req.headers.host || '').split(':')[0] || 'www.archa.site');
    if (req.method === 'GET' && url.pathname === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'public, max-age=86400' });
      return res.end(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
    }
    // the public pages, for search engines
    if (req.method === 'GET' && url.pathname === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=86400' });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/play', '/tabrik'].map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
    }
    // some apps and browsers ask for /favicon.ico whatever the page says: the Archa mark as a small PNG
    if (req.method === 'GET' && url.pathname === '/favicon.ico') {
      const ico = await faviconPng().catch(() => null);
      if (!ico) { res.writeHead(302, { location: '/logo.svg' }); return res.end(); }
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': ico.length, 'cache-control': 'public, max-age=604800' });
      return res.end(ico);
    }
    // a tree's code typed straight after the address (archa.site/AbC123): that tree; anything else that doesn't exist
    // gets the "not found" page at the end
    const bare = req.method === 'GET' && /^\/([A-Za-z0-9]{4,12})\/?$/.exec(url.pathname);
    if (bare && !ASSETS.files.has(url.pathname) && await getTree(bare[1]).catch(() => null)) {
      res.writeHead(302, { location: `/?t=${bare[1]}`, 'cache-control': 'public, max-age=3600' }); return res.end();
    }
    // the app opened in a normal browser forwards here: straight into the bot (on a tree if one was given)
    if (req.method === 'GET' && url.pathname === '/go') {
      const t = url.searchParams.get('t');
      let target = deepLink(t && /^[A-Za-z0-9]{4,12}$/.test(t) ? t : '');
      const w = await webUser(req).catch(() => null);
      // ?pay=card|tree|pro: the website's pay button. Paying happens in the mini app, where the bot can tell them the
      // answer to their receipt; their website account (tree, games, purchases) comes along in the same link
      const pay = /^(card|tree|pro)$/.test(url.searchParams.get('pay') || '') ? '-pay-' + url.searchParams.get('pay') : '';
      if (w && w.id < 0) { target = deepLink('w' + hopToken(w.id) + pay); } else if (pay) { target = deepLink(pay.slice(1)); }
      res.writeHead(302, { location: target, 'cache-control': 'no-store' }); return res.end();
    }
    const wl = req.method === 'GET' && /^\/w\/([0-9a-z_]{10,40})$/.exec(url.pathname);
    if (wl) {
      const id = hopCheck(wl[1], false);
      if (!id) { res.writeHead(302, { location: '/' }); return res.end(); }
      const t = (await q('SELECT code FROM trees WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', [id]).catch(() => ({ rows: [] }))).rows[0];
      res.writeHead(302, { location: t ? `/?t=${t.code}` : '/play', 'set-cookie': webCookie(id), 'cache-control': 'no-store' }); return res.end();
    }
    const tl = req.method === 'GET' && /^\/t\/([A-Za-z0-9]{4,12})$/.exec(url.pathname);
    // a story link: the game opens right here in the browser (Instagram's own browser included);
    // link-preview robots (Telegram, WhatsApp, Instagram DMs) get a page with the tree owner's name
    if (tl) {
      const bot = /bot|facebookexternalhit|WhatsApp|TelegramBot|Twitterbot|Slackbot|Discordbot|preview|crawler|spider/i.test(String(req.headers['user-agent'] || ''));
      if (!bot) { res.writeHead(302, { location: `/?t=${tl[1]}`, 'cache-control': 'public, max-age=3600' }); return res.end(); }
      const tr = await getTree(tl[1]).catch(() => null);
      const name = tr ? String(tr.owner_name).replace(/[<>&"]/g, '') : '';
      const title = tr ? `${name}ning archasi 🎄` : 'Archa 🎄';
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=600' });
      return res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title>
<meta property="og:title" content="${title}"><meta property="og:description" content="Mening archamda sening joying qayerda? 10 ta savol, kim meni yaxshiroq bilsa, o'sha tepada.">
<meta property="og:url" content="${SHARE_URL}/t/${tl[1]}"><meta property="og:site_name" content="Archa"><meta name="twitter:card" content="summary">
<meta http-equiv="refresh" content="0;url=/?t=${tl[1]}">`);
    }
    if (req.method === 'GET' && url.pathname === '/health') { return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && WEBHOOK_SECRET && url.pathname === `/bot/${WEBHOOK_SECRET}`) {
      if (req.headers['x-telegram-bot-api-secret-token'] !== WEBHOOK_SECRET) { return send(res, 403, { error: 'forbidden' }); }
      const update = await readBody(req);
      send(res, 200, { ok: true });
      return onUpdate(update).catch((e) => console.warn('[bot]', e.message));
    }
    const dbg = WEBHOOK_SECRET && new RegExp(`^/debug/${WEBHOOK_SECRET}/img/([a-f0-9]{24})$`).exec(url.pathname);
    if (req.method === 'GET' && dbg) {
      const x = getImage(dbg[1]);
      if (!x) { return send(res, 404, { error: 'not found' }); }
      const buf = x.buf, out = { bytes: buf.length, soi: buf[0] === 0xff && buf[1] === 0xd8, eoi: buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9, progressive: buf.includes(Buffer.from([0xff, 0xc2])) };
      try {
        const img = require('jpeg-js').decode(buf, { useTArray: true, tolerantDecoding: true });
        out.size = [img.width, img.height]; out.bands = [];
        for (let b = 0; b < 10; b++) {
          let rr = 0, gg = 0, bb = 0, n = 0;
          for (let y = Math.floor(b * img.height / 10); y < Math.floor((b + 1) * img.height / 10); y += 4) {
            for (let x = 0; x < img.width; x += 8) { const k = (y * img.width + x) * 4; rr += img.data[k]; gg += img.data[k + 1]; bb += img.data[k + 2]; n++; }
          }
          out.bands.push([Math.round(rr / n), Math.round(gg / n), Math.round(bb / n)]);
        }
      } catch (e) { out.decodeError = e.message; }
      return send(res, 200, out);
    }
    const img = /^\/img\/([a-f0-9]{24})\.jpg$/.exec(url.pathname);
    if (req.method === 'GET' && img) {
      const x = getImage(img[1]);
      const fromTg = /TelegramBot/i.test(req.headers['user-agent'] || '');
      if (fromTg) { if (x) { linkStat.fetched++; x.fetchedAt = Date.now(); linkStat.oldest = Math.max(linkStat.oldest, Date.now() - (x.linkedAt || x.at)); } else { linkStat.gone++; } }
      if (!x) { return send(res, 404, { error: 'not found' }); }
      const buf = x.buf;
      res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': buf.length, 'cache-control': 'public, max-age=86400' });
      return res.end(buf);
    }
    if (url.pathname.startsWith('/api/')) {
      for (const r of routes) {
        const m = r.method === req.method && r.re.exec(url.pathname);
        if (m) {
          const out = await r.fn(req, m.groups || {});
          if (out && out.__cookie) { const c = out.__cookie; delete out.__cookie; return send(res, 200, out, { 'set-cookie': c }); }
          if (out && out.__cache) { const cc = out.__cache; delete out.__cache; return send(res, 200, out, { 'cache-control': cc }); }
          return send(res, 200, out);
        }
      }
      return send(res, 404, { error: 'not found' });
    }
    if (req.method === 'GET' && url.pathname === '/investor') { return serveStatic(req, res, '/investor.html'); }
    if (req.method === 'GET') { return serveStatic(req, res, url.pathname); }
    send(res, 405, { error: 'method not allowed' });
  } catch (e) {
    // the phone went away mid-request (closed the app, lost signal during a picture upload): nobody is left to answer.
    // These used to be logged as "[db] unavailable: ECONNRESET aborted", which hid real database trouble.
    if ((e && e.code === 'ECONNRESET' && /aborted/i.test(String(e.message))) || !res.socket || res.socket.destroyed) { health.gone++; return res.destroy(); }
    let status = e.status || 500;
    if (status === 500 && isDbDown(e)) {
      status = 503;
      if (Date.now() - dbDownLogged > 5000) { dbDownLogged = Date.now(); console.warn('[db] unavailable:', e.code || '', e.message); }
    } else if (status === 500) { console.error(e); }
    send(res, status, { error: status === 503 ? 'busy' : status === 500 ? 'server error' : e.message });
  }
});

// The proxy in front (Caddy) reuses idle connections to us for up to 2 minutes; Node closes idle ones after 5 s by
// default, and a request sent down a connection we just closed comes back to the visitor as a 502.
server.keepAliveTimeout = 125 * 1000;
server.headersTimeout = 130 * 1000;

// Postgres restarting / not reachable: the request never touched the data, so it's safe to try again
let dbDownLogged = 0;
function isDbDown(e) {
  return ['57P01', '57P02', '57P03', '53300', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOENT'].includes(e.code) ||
    /Connection terminated|connection timeout|terminating connection|not yet accepting|recovery mode/i.test(String(e.message));
}

/** Points the bot at this server on every start: webhook, menu button, commands. Safe to repeat. */
/** Invites counted before card_invites existed (new users whose source is i<inviter>) move into it; harmless to repeat. */
setTimeout(() => q(`INSERT INTO card_invites (inviter, friend, at) SELECT substr(source, 2)::bigint, id, created_at FROM users
  WHERE source ~ '^i[0-9]{3,15}$' ON CONFLICT DO NOTHING`).then((r) => console.log('[invites] carried over', r.rowCount)).catch((e) => console.warn('[invites]', e.message)), 20000).unref();
// chat_member: joins and leaves in channels where the bot is admin, to count partner subscribers (Telegram sends these
// only when asked for by name)
const BOT_UPDATES = ['message', 'channel_post', 'callback_query', 'my_chat_member', 'chat_member', 'chat_join_request', 'inline_query', 'pre_checkout_query'];
const BOT_POLL = process.env.BOT_POLL !== '0';
let pollOffset = 0, pollRunning = false;
/** Long polling: ask Telegram for up to 100 updates at a time and handle each without waiting for the others. */
async function pollUpdates() {
  if (pollRunning) { return; }
  pollRunning = true;
  for (;;) {
    let j;
    try {
      const res = await fetch(`${(process.env.TG_API || 'https://api.telegram.org').replace(/\/$/, '')}/bot${process.env.BOT_TOKEN}/getUpdates`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ offset: pollOffset, limit: 100, timeout: 20, allowed_updates: BOT_UPDATES }),
        signal: AbortSignal.timeout(30000)
      });
      j = await res.json();
    } catch (e) { console.warn('[poll]', e.message); await sleep(1000); continue; }
    // 409: the previous version is still polling for a few seconds during a deploy
    if (!j.ok) { if (j.error_code !== 409) { console.warn('[poll]', j.description); } await sleep(j.error_code === 409 ? 1500 : 3000); continue; }
    for (const u of j.result) {
      pollOffset = Math.max(pollOffset, u.update_id + 1);
      onUpdate(u).catch((e) => console.warn('[bot]', e.message));
    }
    health.updates = (health.updates || 0) + j.result.length;
  }
}
/** /stats for admins in the bot: a few cheap counts (users table, indexed events, small card tables), counted
 *  once and reused for 60 s, so pressing it often never adds load at peak. */
let botStatsCache = null, botStatsAt = 0, botStatsBusy = null;
async function botStats() {
  if (botStatsCache && Date.now() - botStatsAt < 60000) { return botStatsCache; }
  if (botStatsBusy) { return botStatsBusy; }
  const DAY0 = "(date_trunc('day', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent')";
  // the website was only ever promoted on Instagram: phone browsers (Instagram's own, and Chrome/Safari opened
  // from an Instagram link) count as Instagram; Telegram's browser and computers (LinkedIn) don't
  const IGV = "(via LIKE 'instagram%' OR via LIKE '%\\_android' OR via LIKE '%\\_ios') AND via NOT LIKE 'telegram%'";
  botStatsBusy = (async () => {
    const u = (await q(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE created_at >= ${DAY0})::int AS today,
        count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS hour,
        count(*) FILTER (WHERE id < 0)::int AS web,
        count(*) FILTER (WHERE id < 0 AND created_at >= ${DAY0})::int AS web_today,
        count(*) FILTER (WHERE id < 0 AND ${IGV})::int AS ig,
        count(*) FILTER (WHERE id < 0 AND ${IGV} AND created_at >= ${DAY0})::int AS ig_today,
        count(*) FILTER (WHERE id < 0 AND ${IGV} AND created_at > now() - interval '1 hour')::int AS ig_hour,
        count(*) FILTER (WHERE id < 0 AND via LIKE 'instagram%')::int AS ig_app,
        count(*) FILTER (WHERE id < 0 AND via LIKE 'telegram%')::int AS tg_browser,
        count(*) FILTER (WHERE id < 0 AND via LIKE '%desktop')::int AS desktop
      FROM users`)).rows[0];
    const g = (await q(`SELECT (SELECT count(*) FROM trees WHERE deleted_at IS NULL)::int AS trees,
        (SELECT count(*) FROM trees WHERE created_at >= ${DAY0})::int AS trees_today,
        (SELECT count(*) FROM plays WHERE finished_at IS NOT NULL)::int AS games,
        (SELECT count(*) FROM plays WHERE finished_at >= ${DAY0})::int AS games_today`)).rows[0];
    const e = (await q("SELECT type, n FROM stat_days WHERE day = (now() AT TIME ZONE 'Asia/Tashkent')::date")).rows;
    const ev = {}; for (const x of e) { ev[x.type] = { n: x.n, people: x.n }; }
    const c = (await q(`SELECT (SELECT count(*) FROM card_invites)::int AS inv, (SELECT count(*) FROM card_invites WHERE at >= ${DAY0})::int AS inv_today,
        (SELECT count(*) FROM (SELECT inviter FROM card_invites GROUP BY inviter HAVING count(*) >= ${Cards.Art.UNLOCK}) x)::int AS unlocked,
        (SELECT count(*) FROM card_premium)::int AS paid, (SELECT coalesce(sum(stars), 0) FROM card_premium)::int AS stars`)).rows[0];
    const n = (x) => Number(x || 0).toLocaleString('en-US'), p = (o, k) => (o[k] ? o[k] : { n: 0, people: 0 });
    const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '—');
    const when = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' });
    const text = `📊 <b>Archa · ${when}</b>

👥 <b>Users</b>: ${n(u.total)}
today +${n(u.today)} · last hour +${n(u.hour)}

📸 <b>Instagram</b>: ${n(u.ig)} (${pct(u.ig, u.total)})
today +${n(u.ig_today)} · last hour +${n(u.ig_hour)}
Instagram's own browser ${n(u.ig_app)} · opened in Chrome/Safari ${n(u.ig - u.ig_app)}
other website: Telegram browser ${n(u.tg_browser)} · computer ${n(u.desktop)}
Instagram story taps today: ${n(p(ev, 'insta').n)} · friends' result stories: ${n(p(ev, 'insta_friend').n)}
moved to Telegram today: ${n(p(ev, 'web_to_tg').n)}\nfollow ask ${IGF ? '@' + IGF + ' ON' : 'OFF'}: seen ${n(p(ev, 'igf_show').n)} · tapped follow ${n(p(ev, 'igf_tap').n)} · went on ${n(p(ev, 'igf_done').n)}

🎄 <b>Game</b>
trees: ${n(g.trees)} · today +${n(g.trees_today)}
games: ${n(g.games)} · today +${n(g.games_today)}
shared by message today: ${n(p(ev, 'share').n)}

🎁 <b>Tabriknoma today</b>
opened maker: ${n(p(ev, 'card_open_bot').n)} · cards drawn: ${n(p(ev, 'card_bot').n)}
sent with 📤: ${n(p(ev, 'card_send').n)} · website cards: ${n(p(ev, 'card_make').n)}
invite opens: ${n(c.inv)} · today +${n(c.inv_today)}
premium: ${n(c.unlocked)} by invites · ${n(c.paid)} paid (${n(c.stars)} ⭐) · ${n(p(ev, 'card_pay_open').n)} payment opens today

🎅 <b>Qorbobo today</b> (more in /qstats)
opened the button: ${n(p(ev, 'qb_open').n)} · new groups: ${n(p(ev, 'qb_group_new').n)}
lobbies: ${n(p(ev, 'qb_lobby').n)} · started: ${n(p(ev, 'qb_start').n)} (${pct(p(ev, 'qb_start').n, p(ev, 'qb_lobby').n)}) · finished: ${n(p(ev, 'qb_finish').n)} (${pct(p(ev, 'qb_finish').n, p(ev, 'qb_start').n)})
players: ${n(p(ev, 'qb_players').n)} · daily questions posted: ${n(p(ev, 'qb_daily').n)}`;
    botStatsCache = { text }; botStatsAt = Date.now();
    return botStatsCache;
  })().finally(() => { botStatsBusy = null; });
  return botStatsBusy;
}

/** The command menu in the bot's private chat: the tree, and the group game while it is switched on. */
const START_CMD = { uz: '🎄 Archani ochish', ru: '🎄 Открыть ёлку', en: '🎄 Open the tree' };
async function privateCommands(only) {
  for (const lg of only ? [only] : ['uz', 'ru', 'en']) {
    const commands = [{ command: 'start', description: START_CMD[lg] }], extra = QB.privateCommand(lg);
    if (extra) { commands.push(extra); }
    await tg.call('setMyCommands', lg === 'uz' ? { commands } : { language_code: lg, commands });
  }
}
/** A viewer's own command menu in the bot: the tree and the investor page. Telegram refuses it until they have started the bot. */
async function investorMenu(id, on) {
  const r = await tg.call(on ? 'setMyCommands' : 'deleteMyCommands', Object.assign({ scope: { type: 'chat', chat_id: Number(id) } },
    on ? { commands: [{ command: 'start', description: '🎄 Archani ochish' }, { command: 'investor', description: '📊 Investor page' }] } : {})).catch(() => null);
  return !!(r && r.ok);
}
async function setupBot() {
  if (!process.env.BOT_TOKEN) { return; }
  // the real username comes from Telegram, so share links always point at this bot
  const meInfo = await tg.call('getMe', {});
  if (meInfo.ok) { BOT_ID = meInfo.result.id; INLINE = !!meInfo.result.supports_inline_queries; console.log('[bot] inline mode', INLINE ? 'on' : 'off'); }
  if (meInfo.ok && meInfo.result.username && meInfo.result.username !== BOT_USERNAME) {
    console.log(`[bot] username is @${meInfo.result.username} (BOT_USERNAME said @${BOT_USERNAME})`);
    BOT_USERNAME = meInfo.result.username;
  }
  // inline mode is switched on in @BotFather; look again every 5 min so the Send button upgrades without a restart
  if (!setupBot.watch) { setupBot.watch = setInterval(() => tg.call('getMe', {}).then((m) => { if (m.ok && !!m.result.supports_inline_queries !== INLINE) { INLINE = !!m.result.supports_inline_queries; console.log('[bot] inline mode', INLINE ? 'on' : 'off'); } }).catch(() => {}), 5 * 60000); setupBot.watch.unref(); }
  if (BOT_POLL) {
    // updates are pulled straight from Telegram: the webhook went through the hosting proxy, which slow picture
    // uploads clogged at peak, so button presses arrived after Telegram's 15 s limit (786 updates waiting)
    const d = await tg.call('deleteWebhook', { drop_pending_updates: false });
    console.log('[bot] polling for updates', d.ok ? '' : d.description);
    pollUpdates();
  } else {
    if (!WEBHOOK_SECRET || !/^https:/.test(APP_URL)) { return; }
    const r = await tg.call('setWebhook', { url: `${APP_URL}/bot/${WEBHOOK_SECRET}`, secret_token: WEBHOOK_SECRET, allowed_updates: BOT_UPDATES, max_connections: 100 });
    console.log('[bot] webhook', r.ok ? 'set' : r.description);
  }
  if (!/^https:/.test(APP_URL)) { return; }
  await tg.call('setChatMenuButton', { menu_button: { type: 'web_app', text: '🎄 Archa', web_app: { url: `${APP_URL}/` } } });
  await privateCommands('uz');
  for (const id of ADMIN_IDS) {
    await tg.call('setMyCommands', { scope: { type: 'chat', chat_id: Number(id) }, commands: [{ command: 'start', description: '🎄 Archani ochish' }, { command: 'stats', description: '📊 Statistika' }, { command: 'igfollow', description: 'Instagram follow: /igfollow @name yoki off' }, { command: 'join', description: 'Must-join: /join @kanal yoki /join off' }, { command: 'groupmsg', description: '📣 Guruh va kanallarga xabar' }, { command: 'channels', description: '📢 Archa joylangan kanallar' }, { command: 'qorbobo', description: 'Qorbobo: /qorbobo off | test | on' }, { command: 'investor', description: '📊 Investor sahifasi' }] });
  }
  await privateCommands('ru'); await privateCommands('en');
  for (const id of await Investor.loadViewers().catch(() => [])) { if (!ADMIN_IDS.has(id)) { await investorMenu(id, true); } }
  const ABOUT = {
    uz: "Do'stlaring seni qanchalik biladi? Yangi yil archasida tekshirib ko'ramiz ;)",
    ru: 'Кто из друзей знает тебя лучше всех? Проверим на новогодней ёлке ;)',
    en: 'how well do your friends actually know you? let\'s check it on a New Year tree ;)'
  };
  const DESC = {
    uz: "Yangi yil archasi, lekin do'stlar bilan 🎄\n\nO'zing haqingda 10 ta savolga javob berasan, archang bezaladi. Keyin havolani do'stlaringga tashlaysan.\n\nKim nechta to'g'ri topsa, o'yinchog'i shuncha balandda osiladi. 10/10 topgan yulduzning tagida turadi.\n\nBepul, obuna yo'q. Shunchaki o'yin ;)\n\n«Archa» tugmasini bos va boshla.",
    ru: 'Новогодняя ёлка, но с друзьями 🎄\n\nОтвечаешь на 10 вопросов о себе, ёлка наряжается. Потом кидаешь ссылку друзьям.\n\nСколько они угадают, на такой ветке и будет их шарик. Кто угадал 10/10, висит прямо под звездой.\n\nБесплатно, без подписок. Просто игра ;)\n\nЖми «Archa» и начинай.',
    en: "a New Year tree, but with friends 🎄\n\nyou answer 10 questions about yourself, your tree gets decorated. then you send the link to friends.\n\nhowever many they guess right, that's the branch their bauble hangs on. 10/10 hangs right under the star.\n\nfree, no subscription. just a game ;)\n\ntap «Archa» to start."
  };
  const NAME = 'Archa 🎄';
  const same = async (get, field, want, extra) => { const r = await tg.call(get, extra || {}); return r.ok && r.result[field] === want; };
  if (!(await same('getMyName', 'name', NAME))) { await tg.call('setMyName', { name: NAME }); }
  for (const l of ['', 'uz', 'ru', 'en']) {
    const lc = l ? { language_code: l } : {}, txt = l || 'uz';
    if (!(await same('getMyDescription', 'description', DESC[txt], lc))) { await tg.call('setMyDescription', { description: DESC[txt], ...lc }); }
    if (!(await same('getMyShortDescription', 'short_description', ABOUT[txt], lc))) { await tg.call('setMyShortDescription', { short_description: ABOUT[txt], ...lc }); }
  }
}

migrate().then(() => q("SELECT value FROM settings WHERE key='storage_chat'")).then(async (r) => {
  // check the storage list before taking any traffic, so nothing is ever posted into a public channel
  if (r.rows[0]) { STORAGE = r.rows[0].value.split(',').filter(Boolean); await cleanStorage().catch((e) => console.warn('[storage]', e.message)); }
  const jr = (await q("SELECT value FROM settings WHERE key='join_channel'")).rows[0];
  if (jr) { try { JOIN = JSON.parse(jr.value); } catch (e) { JOIN = null; } }
  const ig = (await q("SELECT value FROM settings WHERE key='ig_follow'")).rows[0];
  if (ig) { IGF = ig.value; }
  { const r = (await q("SELECT value FROM settings WHERE key='m2_landing'")).rows[0]; if (r && ['on', 'off', 'auto'].includes(r.value)) { MILLION.mode = r.value; } }
  await M2.load().catch((e) => console.warn('[m2]', e.message));
  server.listen(PORT, () => console.log(`archa listening on :${PORT} (${APP_URL})`));
  setTimeout(() => backfillShortCodes().catch((e) => console.warn('[codes]', e.message)), 60000);
  setTimeout(() => buildIndexes().catch((e) => console.warn('[db] index build:', e.message)), 60000);
  Partners.load().catch((e) => console.warn('[partners] load', e.message)).then(() => setInterval(() => Partners.recount().catch(() => {}), 60000));
  GroupMsg.load().catch((e) => console.warn('[groupmsg] load', e.message));
  // the live posts are read once at start; right after a deploy the database is often too busy for that read, and a failed
  // one used to leave every channel post frozen until the next restart: try again until it works
  (function loadChannels(n) {
    Channels.load().then(() => setInterval(() => Channels.tick().catch(() => {}), 20000))
      .catch((e) => { console.warn('[channels] load', e.message, '· again in', 15 * Math.min(n + 1, 4), 's'); setTimeout(() => loadChannels(n + 1), 15000 * Math.min(n + 1, 4)); });
  })(0);
  Daily.load().catch((e) => console.warn('[daily] load', e.message)).then(() => setInterval(() => Daily.tick().catch((e) => console.warn('[daily]', e.message)), 30000));
  Regions.start();
  Pay.start().catch((e) => console.warn('[pay]', e.message));
  Letters.start().catch((e) => console.warn('[letters]', e.message));
  setTimeout(() => Top.start(), Number(process.env.TOP_DELAY_MS) || 90000); // after the start-up rush
  WebAds.start();
  setInterval(() => backfillShortCodes().catch((e) => console.warn('[codes]', e.message)), 15 * 60000);
  setInterval(() => {
    if (nudgeBusy) { return; } // the last sweep is still sending
    nudgeBusy = true;
    nudgeSweep().catch((e) => console.warn('[nudge]', e.message)).finally(() => { nudgeBusy = false; });
  }, 60 * 1000);
  setInterval(imageSweep, 5 * 60 * 1000);
  setInterval(() => flushEvents().catch((e) => console.warn('[log]', e.message)), 1000);
  Prune.start(); // old activity-log rows, only when EVENTS_KEEP_DAYS is set (src/prune.js)
  // a restart mid-broadcast picks up where it stopped; nobody gets it twice
  q("SELECT id FROM broadcasts WHERE status='sending'").then((r) => r.rows.forEach((b) => runBroadcast(b.id).catch((e) => console.warn('[broadcast]', e.message))));
  QB.start().catch((e) => console.warn('[qorbobo] start', e.message)).then(() => setupBot()).catch((e) => console.warn('[bot] setup', e.message));
}).catch((e) => { console.error('migration failed', e); process.exit(1); });
