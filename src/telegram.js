// Telegram helpers: Mini App initData validation and a tiny Bot API client.
const crypto = require('crypto');

const TOKEN = process.env.BOT_TOKEN || '';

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
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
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
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(6000) });
    const json = await res.json();
    if (!json.ok) { console.warn('[bot] sendPhoto failed:', json.description); }
    return json;
  } catch (e) {
    console.warn('[bot] sendPhoto error:', e.message);
    return { ok: false, description: e.message };
  }
}

module.exports = { validateInitData, call, uploadPhoto };
