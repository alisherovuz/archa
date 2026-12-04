// Telegram helpers: Mini App initData validation and a tiny Bot API client.
const crypto = require('crypto');

const TOKEN = process.env.BOT_TOKEN || '';
const API = (process.env.TG_API || 'https://api.telegram.org').replace(/\/$/, ''); // a stand-in Telegram for tests

/** Validates Telegram.WebApp.initData; returns {user, startParam} or null. */
function validateInitData(initData, maxAgeSec = 86400) {
  if (!initData || !TOKEN) { return null; }
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) { return null; }
  params.delete('hash');
  const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) { return null; }
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) { return null; }
  let user;
  try { user = JSON.parse(params.get('user') || 'null'); } catch (e) { return null; }
  if (!user || !user.id) { return null; }
  return { user, startParam: params.get('start_param') || null };
}

async function call(method, body) {
  if (!TOKEN) { return { ok: false, description: 'BOT_TOKEN not set' }; }
  try {
    const res = await fetch(`${API}/bot${TOKEN}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000) // never leave a person waiting on a slow Telegram
    });
    const json = await res.json();
    if (!json.ok) { console.warn(`[bot] ${method} failed:`, json.description); }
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
    const res = await fetch(`${API}/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(6000) });
    const json = await res.json();
    if (!json.ok) { console.warn('[bot] sendPhoto failed:', json.description); }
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
    const res = await fetch(`${API}/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(15000) });
    const json = await res.json();
    if (!json.ok) { console.warn('[bot] sendPhoto failed:', json.description); }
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
    const res = await fetch(`${API}/bot${TOKEN}/editMessageMedia`, { method: 'POST', body: form, signal: AbortSignal.timeout(15000) });
    const json = await res.json();
    if (!json.ok) { console.warn('[bot] editMessageMedia failed:', json.description); }
    return json;
  } catch (e) {
    console.warn('[bot] editMessageMedia error:', e.message);
    return { ok: false, description: e.message };
  }
}

module.exports = { validateInitData, call, uploadPhoto, sendPhotoTo, editPhoto };
