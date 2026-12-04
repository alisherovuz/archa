// Telegram helpers: Mini App initData validation and a tiny Bot API client.
const crypto = require('crypto');

const TOKEN = process.env.BOT_TOKEN || '';
const API = (process.env.TG_API || 'https://api.telegram.org').replace(/\/$/, ''); // a stand-in Telegram for tests

/** Validates Telegram.WebApp.initData; returns {user, startParam} or null. */
// Every request from the Mini App carries the same initData string for the whole session, so the check is done once
// per string and kept (two HMACs, a sort and a JSON parse on every tap were about 3% of the server's core at peak).
const SECRET = TOKEN ? crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest() : null;
const checked = new Map(); // initData → { v, authDate } (v is the result, or null for a bad one)
function validateInitData(initData, maxAgeSec = 86400) {
  if (!initData || !TOKEN) { return null; }
  const hit = checked.get(initData);
  if (hit) { return hit.v && Date.now() / 1000 - hit.authDate <= maxAgeSec ? hit.v : null; }
  const out = checkInitData(initData);
  if (checked.size > 60000) { checked.clear(); }
  checked.set(initData, out);
  return out.v && Date.now() / 1000 - out.authDate <= maxAgeSec ? out.v : null;
}
function checkInitData(initData) {
  const bad = { v: null, authDate: 0 };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) { return bad; }
  params.delete('hash');
  const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const calc = crypto.createHmac('sha256', SECRET).update(dataCheck).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) { return bad; }
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate) { return bad; }
  let user;
  try { user = JSON.parse(params.get('user') || 'null'); } catch (e) { return bad; }
  if (!user || !user.id) { return bad; }
  return { v: { user, startParam: params.get('start_param') || null }, authDate };
}

// The everyday refusals (someone blocked the bot, a message was already edited, a channel removed the bot...) were
// hundreds of log lines a minute, each one written out by the server. They are counted and summed up once a minute.
const QUIET = /blocked by the user|user is deactivated|chat not found|not modified|kicked from|not a member|can't initiate|message to (edit|delete) not found|MESSAGE_ID_INVALID|not enough rights|have no rights|Too Many Requests|canceled by new edit/;
const quiet = new Map();
function warn(what, why) {
  const d = String(why || '');
  if (QUIET.test(d)) { const k = d.replace(/retry after \d+/, 'retry after N').slice(0, 80); quiet.set(k, (quiet.get(k) || 0) + 1); return; }
  console.warn(what, d);
}
setInterval(() => {
  if (!quiet.size) { return; }
  const top = [...quiet].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${n}× ${k}`).join(' · ');
  console.log('[bot] refused this minute: ' + top);
  quiet.clear();
}, 60000).unref();

// At most this many requests to Telegram at once; the rest wait their turn here. Bursts (after a restart, at peak)
// opened hundreds of connections at the same moment, and at 22:47 on 4 December every call timed out for a minute.
const MAX_OPEN = Number(process.env.TG_MAX_OPEN || 64), MAX_WAITING = 3000;
let open = 0;
const waiting = [];
/** One request to Telegram, waiting for a free place first; the time limit starts once it's actually sent. */
async function tgJson(url, init, ms) {
  if (open >= MAX_OPEN) {
    // Telegram is stuck and thousands are queued: answer 'busy' at once rather than keep everyone waiting
    if (waiting.length >= MAX_WAITING) { throw new Error('too many waiting for Telegram'); }
    await new Promise((r) => waiting.push(r));
  } else { open++; }
  try {
    const res = await fetch(url, Object.assign({}, init, { signal: AbortSignal.timeout(ms) }));
    return await res.json();
  } finally { const next = waiting.shift(); if (next) { next(); } else { open--; } }
}

async function call(method, body) {
  if (!TOKEN) { return { ok: false, description: 'BOT_TOKEN not set' }; }
  try {
    // never leave a person waiting on a slow Telegram: 10 s once the request is on its way
    const json = await tgJson(`${API}/bot${TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 10000);
    if (!json.ok) { warn(`[bot] ${method} failed:`, json.description); }
    return json;
  } catch (e) {
    console.warn(`[bot] ${method} error:`, e.message);
    return { ok: false, description: e.message };
  }
}

/** Uploads a JPEG to Telegram (multipart) and returns the API reply. */
async function uploadPhoto(chatId, buf, caption) {
  if (!TOKEN) { return { ok: false, description: 'BOT_TOKEN not set' }; }
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('disable_notification', 'true');
    if (caption) { form.append('caption', String(caption).slice(0, 1000)); }
    form.append('photo', new Blob([buf], { type: 'image/jpeg' }), 'archa.jpg');
    const json = await tgJson(`${API}/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form }, 6000);
    if (!json.ok) { warn('[bot] sendPhoto failed:', json.description); }
    return json;
  } catch (e) {
    console.warn('[bot] sendPhoto error:', e.message);
    return { ok: false, description: e.message };
  }
}

/** Sends a picture to a chat with a caption and buttons (multipart upload, or a Telegram file_id). */
async function sendPhotoTo(chatId, photo, opts = {}) {
  if (!TOKEN) { return { ok: false, description: 'BOT_TOKEN not set' }; }
  if (typeof photo === 'string') { return call('sendPhoto', Object.assign({ chat_id: chatId, photo }, opts)); }
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    for (const [k, v] of Object.entries(opts)) { form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v)); }
    form.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'tabriknoma.jpg');
    const json = await tgJson(`${API}/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form }, 15000);
    if (!json.ok) { warn('[bot] sendPhoto failed:', json.description); }
    return json;
  } catch (e) {
    console.warn('[bot] sendPhoto error:', e.message);
    return { ok: false, description: e.message };
  }
}

/** Replaces the picture (and caption, buttons) of a message the bot sent, so a card updates in place. */
async function editPhoto(chatId, messageId, photo, opts = {}) {
  if (!TOKEN) { return { ok: false, description: 'BOT_TOKEN not set' }; }
  const media = { type: 'photo', media: typeof photo === 'string' ? photo : 'attach://pic' };
  if (opts.caption !== undefined) { media.caption = opts.caption; }
  if (opts.parse_mode) { media.parse_mode = opts.parse_mode; }
  if (typeof photo === 'string') { return call('editMessageMedia', { chat_id: chatId, message_id: messageId, media, reply_markup: opts.reply_markup }); }
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('message_id', String(messageId));
    form.append('media', JSON.stringify(media));
    if (opts.reply_markup) { form.append('reply_markup', JSON.stringify(opts.reply_markup)); }
    form.append('pic', new Blob([photo], { type: 'image/jpeg' }), 'tabriknoma.jpg');
    const json = await tgJson(`${API}/bot${TOKEN}/editMessageMedia`, { method: 'POST', body: form }, 15000);
    if (!json.ok) { warn('[bot] editMessageMedia failed:', json.description); }
    return json;
  } catch (e) {
    console.warn('[bot] editMessageMedia error:', e.message);
    return { ok: false, description: e.message };
  }
}

module.exports = { validateInitData, call, uploadPhoto, sendPhotoTo, editPhoto };
