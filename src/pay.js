// Paying by card: people send money to the admin's own bank card (Payme, Click, any bank app), upload the receipt
// screenshot in the app, and the admin taps ✅ or ❌ under it in the bot. Nothing is charged by us and no card details
// of the payer ever reach us: only the picture they choose to send.
//
// What can be bought: premium greeting-card designs ("card"), the tree styles ("tree"), or both together ("pro").
// Each has a free way too: invite friends (the same invite link as the greeting cards). The card number, the name on it
// and the prices live in the settings table and are set from the bot with /pay, so nothing here needs a deploy.
'use strict';
const crypto = require('crypto');

const ITEMS = ['card', 'tree', 'pro'];
const DEFAULT_PRICES = { card: 5000, tree: 5000, pro: 7000 };
const FRIENDS = { card: 5, tree: 5 };     // friends who opened your invite link: the free way (cards: Art.UNLOCK)
const SKINS = 6;                          // 0 = the classic green (follows the tree's level), 1-5 = styles
const MAX_IMG = 1.6e6;                    // bytes of the receipt picture
const PER_HOUR = 6;                       // receipts one person can send in an hour

const NAMES = {
  uz: { card: 'Premium tabriknomalar', tree: 'Archa turlari', pro: 'Hammasi birga' },
  ru: { card: 'Премиум-открытки', tree: 'Виды ёлок', pro: 'Всё вместе' },
  en: { card: 'Premium cards', tree: 'Tree styles', pro: 'Everything' }
};
const TX = {
  uz: { got: '🧾 Chek keldi, rahmat! Tekshirib, shu yerda xabar beramiz. Odatda 1 soat ichida.',
    ok: (n) => `✅ To'lov tasdiqlandi, rahmat! 🎉\n<b>${n}</b> ochildi.`,
    no: '❌ Bu chekni tasdiqlay olmadik: pul kelib tushmagan ko\'rinadi.\n\nTo\'lagan bo\'lsangiz, to\'g\'ri chekni qayta yuboring 🙏',
    cardBtn: '🎁 Tabriknoma yasash', treeBtn: '🎄 Archa turini tanlash', again: '🧾 Chekni qayta yuborish' },
  ru: { got: '🧾 Чек получен, спасибо! Проверим и напишем здесь. Обычно в течение часа.',
    ok: (n) => `✅ Оплата подтверждена, спасибо! 🎉\n<b>${n}</b>: открыто.`,
    no: '❌ Не получилось подтвердить этот чек: деньги не пришли.\n\nЕсли вы оплатили, пришлите правильный чек ещё раз 🙏',
    cardBtn: '🎁 Сделать открытку', treeBtn: '🎄 Выбрать вид ёлки', again: '🧾 Отправить чек ещё раз' },
  en: { got: '🧾 Receipt received, thank you! We\'ll check it and tell you here, usually within an hour.',
    ok: (n) => `✅ Payment confirmed, thank you! 🎉\n<b>${n}</b> unlocked.`,
    no: '❌ We couldn\'t confirm this receipt: the money hasn\'t arrived.\n\nIf you did pay, please send the right receipt again 🙏',
    cardBtn: '🎁 Make a greeting card', treeBtn: '🎄 Pick a tree style', again: '🧾 Send the receipt again' }
};
const tx = (l) => TX[l] || TX.uz;
const nameOf = (item, l) => (NAMES[l] || NAMES.uz)[item] || item;
const som = (n) => Number(n).toLocaleString('en-US').replace(/,/g, ' ') + " so'm";
const escH = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/** Which network a card number belongs to, from its first digits (what the card picture says in the corner). */
function bankOf(num) {
  if (/^9860/.test(num)) { return 'HUMO'; }
  if (/^(8600|5614|6262)/.test(num)) { return 'UZCARD'; }
  if (/^4/.test(num)) { return 'VISA'; }
  if (/^(5[1-5]|2[2-7])/.test(num)) { return 'MASTERCARD'; }
  return '';
}

function create({ q, tg, adminIds = new Set(), appUrl = '', inviteLink = () => '', friends = async () => 0, log = () => {} }) {
  let cfg = { card: '', name: '', bank: '', prices: Object.assign({}, DEFAULT_PRICES), admin: null };
  const skins = new Map();   // owner id → style (only owners who picked one; read on every tree view)
  let skinsAt = null;        // the newest change already read
  const tries = new Map();   // user id → times of their receipts (last hour)

  async function load() {
    const r = (await q("SELECT value FROM settings WHERE key='pay'")).rows[0];
    if (r) { try { const v = JSON.parse(r.value); cfg = Object.assign(cfg, v, { prices: Object.assign({}, DEFAULT_PRICES, v.prices || {}) }); } catch (e) { /* keep defaults */ } }
    await readSkins();
  }
  async function save() {
    await q("INSERT INTO settings (key, value) VALUES ('pay', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(cfg)]);
  }
  /** Picked styles: all at start, then only what changed (another server during a deploy may have saved some). */
  async function readSkins() {
    const r = skinsAt
      ? await q('SELECT user_id, skin, at FROM tree_skins WHERE at > $1', [skinsAt])
      : await q('SELECT user_id, skin, at FROM tree_skins');
    for (const row of r.rows) {
      if (row.skin) { skins.set(Number(row.user_id), Number(row.skin)); } else { skins.delete(Number(row.user_id)); }
      if (!skinsAt || row.at > skinsAt) { skinsAt = row.at; }
    }
  }
  function start() {
    const t = setInterval(() => { readSkins().catch(() => {}); }, 60000);
    if (t.unref) { t.unref(); }
    return load();
  }

  const on = () => !!cfg.card;
  const skinOf = (userId) => skins.get(Number(userId)) || 0;

  /** What this person has bought (a Stars purchase of premium cards from before counts as "card"). */
  async function paid(userId) {
    const r = await q(`SELECT item FROM pay_owned WHERE user_id=$1
                       UNION ALL SELECT 'card' FROM card_premium WHERE user_id=$1`, [userId]);
    return new Set(r.rows.map((x) => x.item));
  }
  /** Bought, or opened free with enough friends. */
  async function has(userId, item, known) {
    const p = known || await paid(userId);
    if (p.has(item) || p.has('pro')) { return true; }
    return FRIENDS[item] ? (await friends(userId)) >= FRIENDS[item] : false;
  }

  /** Everything the checkout needs, for one person. */
  async function state(userId) {
    const [p, n, w] = await Promise.all([paid(userId), friends(userId),
      q("SELECT id, item, created_at FROM pay_orders WHERE user_id=$1 AND status='wait' ORDER BY id DESC LIMIT 1", [userId])]);
    const open = (item) => p.has(item) || p.has('pro') || (FRIENDS[item] ? n >= FRIENDS[item] : false);
    return {
      on: on(),
      card: on() ? { number: cfg.card, name: cfg.name, bank: cfg.bank } : null,
      prices: cfg.prices, need: FRIENDS, friends: n,
      owned: { card: open('card'), tree: open('tree') },
      wait: w.rows[0] ? { id: w.rows[0].id, item: w.rows[0].item, at: w.rows[0].created_at } : null,
      skin: skinOf(userId), link: inviteLink(userId)
    };
  }

  /** The owner picks a style for their tree (0 always; the others once tree styles are theirs). */
  async function setSkin(userId, skin) {
    skin = Number(skin);
    if (!Number.isInteger(skin) || skin < 0 || skin >= SKINS) { const e = new Error('bad style'); e.status = 400; throw e; }
    if (skin && !(await has(userId, 'tree'))) { const e = new Error('locked'); e.status = 402; throw e; }
    await q(`INSERT INTO tree_skins (user_id, skin) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET skin=EXCLUDED.skin, at=now()`, [userId, skin]);
    if (skin) { skins.set(Number(userId), skin); } else { skins.delete(Number(userId)); }
    log({ id: userId }, 'skin_pick', null, { skin });
    return { ok: true, skin };
  }

  const receivers = () => (cfg.admin ? [String(cfg.admin)] : [...adminIds]);
  const decideKb = (id) => ({ inline_keyboard: [[{ text: '✅ Approve', callback_data: 'po:y:' + id }, { text: '❌ Reject', callback_data: 'po:n:' + id }]] });

  async function caption(o, u) {
    const lines = [`🧾 <b>#${o.id}</b> · ${escH(nameOf(o.item, 'en'))} · <b>${som(o.amount)}</b>`,
      `👤 ${escH(u.name)}${u.username ? ' (@' + escH(u.username) + ')' : ''} · <code>${u.id}</code> · ${u.lang || 'uz'}`];
    const [dup, back] = await Promise.all([
      o.hash ? q("SELECT id FROM pay_orders WHERE hash=$1 AND user_id<>$2 AND id<>$3 ORDER BY id LIMIT 1", [o.hash, u.id, o.id]) : { rows: [] },
      q("SELECT count(*) FILTER (WHERE status='no')::int AS no, count(*) FILTER (WHERE status='ok')::int AS ok FROM pay_orders WHERE user_id=$1 AND id<>$2", [u.id, o.id])
    ]);
    if (dup.rows[0]) { lines.push(`⚠️ The same picture came from someone else before (#${dup.rows[0].id})`); }
    if (back.rows[0].no) { lines.push(`⚠️ ${back.rows[0].no} earlier receipt(s) rejected`); }
    if (back.rows[0].ok) { lines.push(`✓ ${back.rows[0].ok} earlier payment(s) approved`); }
    return lines.join('\n');
  }

  /** A receipt from the app: kept as the admin's Telegram message (the picture is not stored here). */
  async function receipt(user, body) {
    if (!on()) { const e = new Error('payments are off'); e.status = 503; throw e; }
    const item = String(body.item || '');
    if (!ITEMS.includes(item)) { const e = new Error('bad item'); e.status = 400; throw e; }
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(body.img || ''));
    const buf = m ? Buffer.from(m[2], 'base64') : null;
    if (!buf || buf.length < 2000 || buf.length > MAX_IMG) { const e = new Error('bad picture'); e.status = 400; throw e; }
    const now = Date.now(), mine = (tries.get(user.id) || []).filter((x) => now - x < 3600000);
    if (mine.length >= PER_HOUR) { const e = new Error('too many'); e.status = 429; throw e; }
    mine.push(now); tries.set(user.id, mine);
    if (tries.size > 20000) { tries.delete(tries.keys().next().value); }

    const ul = (await q('SELECT lang FROM users WHERE id=$1', [user.id])).rows[0];
    user = Object.assign({}, user, { lang: ul && ul.lang ? ul.lang : user.lang });
    const hash = /^[0-9a-f]{16}$/.test(body.hash || '') ? body.hash : crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
    // a new receipt replaces one still waiting (a wrong picture, or a different choice)
    const old = (await q("UPDATE pay_orders SET status='old', decided_at=now() WHERE user_id=$1 AND status='wait' RETURNING id, msgs", [user.id])).rows;
    const o = (await q('INSERT INTO pay_orders (user_id, item, amount, hash) VALUES ($1,$2,$3,$4) RETURNING id, item, amount, hash',
      [user.id, item, cfg.prices[item], hash])).rows[0];
    const cap = await caption(o, user);
    const msgs = [];
    let photo = null;
    for (const chat of receivers()) {
      const r = await tg.sendPhotoTo(chat, photo || buf, { caption: cap, parse_mode: 'HTML', reply_markup: decideKb(o.id) });
      if (r && r.ok) {
        msgs.push([chat, r.result.message_id]);
        if (!photo && r.result.photo) { photo = r.result.photo[r.result.photo.length - 1].file_id; }
      }
    }
    if (!msgs.length) {
      await q("UPDATE pay_orders SET status='lost' WHERE id=$1", [o.id]);
      const e = new Error('could not reach the admin'); e.status = 502; throw e;
    }
    await q('UPDATE pay_orders SET photo=$2, msgs=$3 WHERE id=$1', [o.id, photo, JSON.stringify(msgs)]);
    for (const x of old) { closeMsgs(x.msgs, `♻️ Replaced by #${o.id}`); }
    log(user, 'pay_receipt', null, { item, amount: o.amount, id: o.id });
    tg.call('sendMessage', { chat_id: user.id, text: tx(user.lang).got }).catch(() => {});
    return { ok: true, id: o.id, wait: { id: o.id, item, at: new Date().toISOString() } };
  }

  /** Adds a line under the receipt in every admin's chat and takes the buttons away. */
  function closeMsgs(msgs, line) {
    let list = msgs;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
    for (const [chat, mid] of list || []) {
      tg.call('editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [] } })
        .then(() => tg.call('sendMessage', { chat_id: chat, text: line, reply_to_message_id: mid, disable_notification: true }))
        .catch(() => {});
    }
  }

  async function grant(userId, item, via) {
    const list = item === 'pro' ? ['card', 'tree', 'pro'] : [item];
    for (const it of list) { await q('INSERT INTO pay_owned (user_id, item, via) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, it, via]); }
  }

  /** ✅ / ❌ under a receipt. The first admin to tap decides; a second tap just says so. */
  async function onCallback(cb) {
    const m = /^po:(y|n):(\d+)$/.exec(cb.data || '');
    if (!m) { return false; }
    const who = String(cb.from.id);
    if (!adminIds.has(who) && who !== String(cfg.admin)) { await tg.call('answerCallbackQuery', { callback_query_id: cb.id }); return true; }
    const yes = m[1] === 'y', id = Number(m[2]);
    const o = (await q(`UPDATE pay_orders SET status=$2, decided_at=now(), decided_by=$3 WHERE id=$1 AND status='wait'
                        RETURNING user_id, item, amount, msgs`, [id, yes ? 'ok' : 'no', cb.from.id])).rows[0];
    if (!o) {
      const s = (await q('SELECT status FROM pay_orders WHERE id=$1', [id])).rows[0];
      await tg.call('answerCallbackQuery', { callback_query_id: cb.id, text: s ? `Already decided: ${s.status}` : 'Not found', show_alert: false });
      return true;
    }
    o.user_id = Number(o.user_id);
    await tg.call('answerCallbackQuery', { callback_query_id: cb.id, text: yes ? '✅ Approved' : '❌ Rejected' });
    const u = (await q('SELECT lang FROM users WHERE id=$1', [o.user_id])).rows[0] || {};
    const lang = u.lang || 'uz', t = tx(lang);
    if (yes) {
      await grant(o.user_id, o.item, 'card#' + id);
      const rows = [];
      if (o.item !== 'tree') { rows.push([{ text: t.cardBtn, callback_data: 'cpay' }]); }
      if (o.item !== 'card') { rows.push([{ text: t.treeBtn, web_app: { url: `${appUrl}/?pay=skin` } }]); }
      await tg.call('sendMessage', { chat_id: o.user_id, text: t.ok(escH(nameOf(o.item, lang))), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
    } else {
      await tg.call('sendMessage', { chat_id: o.user_id, text: t.no, reply_markup: { inline_keyboard: [[{ text: t.again, web_app: { url: `${appUrl}/?pay=${o.item}` } }]] } });
    }
    const when = new Date(Date.now() + 5 * 3600000).toISOString().slice(11, 16);
    closeMsgs(o.msgs, `${yes ? '✅ Approved' : '❌ Rejected'} by ${cb.from.first_name || who} · ${when}`);
    log({ id: o.user_id }, yes ? 'pay_ok' : 'pay_no', null, { item: o.item, amount: o.amount, id });
    return true;
  }

  /** /pay for admins: see everything, set the card and prices, get waiting receipts again. */
  async function command(msg) {
    const say = (text) => tg.call('sendMessage', { chat_id: msg.chat.id, text, parse_mode: 'HTML', disable_web_page_preview: true });
    const arg = String(msg.text || '').replace(/^\/pay(@\w+)?\s*/, '').trim();
    const cm = /^(?:card|karta)\s+([\d\s]{16,23})\s+(.{2,40})$/i.exec(arg);
    if (cm) {
      const num = cm[1].replace(/\s/g, '');
      if (!/^\d{16}$/.test(num)) { return say('That card number should have 16 digits.'); }
      Object.assign(cfg, { card: num, name: cm[2].trim().toUpperCase(), bank: bankOf(num), admin: msg.from.id });
      await save();
      return say(`✅ Card payments are on.\n\n💳 ${num.replace(/(\d{4})(?=\d)/g, '$1 ')} · ${escH(cfg.name)}${cfg.bank ? ' · ' + cfg.bank : ''}\nReceipts come to you, here.`);
    }
    const pm = /^(?:price|narx)\s+(card|tree|pro)\s+(\d{3,7})$/i.exec(arg);
    if (pm) { cfg.prices[pm[1].toLowerCase()] = Number(pm[2]); await save(); return say(`✅ ${nameOf(pm[1].toLowerCase(), 'en')}: ${som(pm[2])}`); }
    if (/^off$/i.test(arg)) { cfg.card = ''; await save(); return say('Card payments are off. People only see the invite-friends way now.'); }
    if (/^(waiting|kutish)$/i.test(arg)) {
      const r = (await q("SELECT o.id, o.item, o.amount, o.hash, o.photo, o.user_id, u.first_name AS name, u.username, u.lang FROM pay_orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.status='wait' ORDER BY o.id LIMIT 20")).rows;
      if (!r.length) { return say('Nothing waiting ✨'); }
      for (const o of r) {
        if (!o.photo) { continue; }
        const res = await tg.sendPhotoTo(msg.chat.id, o.photo, { caption: await caption(o, { id: o.user_id, name: o.name || '?', username: o.username, lang: o.lang }), parse_mode: 'HTML', reply_markup: decideKb(o.id) });
        if (res && res.ok) { await q("UPDATE pay_orders SET msgs = coalesce(msgs, '[]'::jsonb) || $2::jsonb WHERE id=$1", [o.id, JSON.stringify([[msg.chat.id, res.result.message_id]])]); }
      }
      return true;
    }
    const s = (await q(`SELECT count(*) FILTER (WHERE status='wait')::int AS wait,
        count(*) FILTER (WHERE status='ok' AND decided_at > date_trunc('day', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent')::int AS ok_day,
        coalesce(sum(amount) FILTER (WHERE status='ok' AND decided_at > date_trunc('day', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent'), 0)::bigint AS sum_day,
        count(*) FILTER (WHERE status='no' AND decided_at > date_trunc('day', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent')::int AS no_day,
        count(*) FILTER (WHERE status='ok')::int AS ok_all, coalesce(sum(amount) FILTER (WHERE status='ok'), 0)::bigint AS sum_all
      FROM pay_orders`)).rows[0];
    const P = cfg.prices;
    return say([
      '💳 <b>Card payments</b>',
      on() ? `Card: <code>${cfg.card.replace(/(\d{4})(?=\d)/g, '$1 ')}</code> · ${escH(cfg.name)}${cfg.bank ? ' · ' + cfg.bank : ''}` : 'Card: not set, so people only see the invite-friends way.',
      `Prices: tabriknoma ${som(P.card)} · tree styles ${som(P.tree)} · everything ${som(P.pro)}`,
      `Free with friends: tabriknoma ${FRIENDS.card} · tree styles ${FRIENDS.tree}`,
      '',
      `⏳ Waiting: <b>${s.wait}</b>${s.wait ? ' → /pay waiting' : ''}`,
      `Today: ${s.ok_day} approved · ${som(s.sum_day)}${s.no_day ? ' · ' + s.no_day + ' rejected' : ''}`,
      `All time: ${s.ok_all} approved · ${som(s.sum_all)}`,
      '',
      '/pay card 8600 1234 5678 9012 FULL NAME · set the card (receipts then come to you)',
      '/pay price tree 5000 · card, tree or pro',
      '/pay waiting · the waiting receipts again',
      '/pay off · hide card payments'
    ].join('\n'));
  }

  return { start, load, on, state, receipt, onCallback, command, setSkin, skinOf, has, grant, ITEMS, FRIENDS, _cfg: () => cfg };
}

module.exports = { create, bankOf, DEFAULT_PRICES, FRIENDS, SKINS };
