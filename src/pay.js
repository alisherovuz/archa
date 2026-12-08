// Paying by card: people send money to the admin's own bank card (Payme, Click, any bank app), upload the receipt
// screenshot in the app, and the admin taps ✅ or ❌ under it in the bot. Nothing is charged by us and no card details
// of the payer ever reach us: only the picture they choose to send.
//
// What can be bought (public/catalog.js): all tree styles ("tree"), all premium card designs ("card"), or both ("pro"),
// each with one payment; asking for one style or design sells its whole kind. Bundles always cover what is added later.
// Inviting 5 friends opens all styles and designs for free (the same invite link as the greeting cards).
// The card number, the name on it and the prices live in the settings table and are set from the bot with /pay, so
// nothing here needs a deploy.
'use strict';
const crypto = require('crypto');
const Shop = require('../public/catalog.js');

const DEFAULT_PRICES = Shop.PRICES;
const FRIENDS = { card: Shop.FRIENDS, tree: Shop.FRIENDS }; // friends who opened your invite link: tier 1 opens free
const SKINS = Shop.TREES.length;          // 0 = the classic green (follows the tree's level), then the styles
const MAX_IMG = 1.6e6;
// Telegram Stars for each kind. A buyer pays about $0.02 a Star in Telegram, so 30 Stars ≈ 7 000 so'm for them;
// we receive less (Telegram and the app stores take their part). Changed with /pay stars <kind> <n>.
const DEFAULT_STARS = { tree: 25, card: 25, pro: 45, retry: 20 };                    // bytes of the receipt picture
const PER_HOUR = 6;
const AD_PER_DAY = 3;                     // reward ads one person can turn into a style a day                       // receipts one person can send in an hour

const TX = {
  uz: { got: '🧾 Chek keldi, rahmat! Tekshirib, shu yerda xabar beramiz. Odatda 1 soat ichida.',
    ok: (n) => `✅ To'lov tasdiqlandi, rahmat! 🎉\n<b>${n}</b> ochildi.`,
    no: '❌ Bu chekni tasdiqlay olmadik: pul kelib tushmagan ko\'rinadi.\n\nTo\'lagan bo\'lsangiz, to\'g\'ri chekni qayta yuboring 🙏',
    cardBtn: '🎁 Tabriknoma yasash', treeBtn: '🎄 Archa turini tanlash', again: '🧾 Chekni qayta yuborish',
    ask: '🔑 Pulni karta raqamiga emas, telefon raqamga (Click) yuboribsiz. Bunday pul faqat siz Click\'da qo\'ygan <b>3 xonali maxfiy kod</b> bilan yetib keladi, aks holda sizga qaytib ketadi.\n\nShu kodni hozir shu yerga yozing (faqat 3 ta raqam) 👇',
    thanks: '✅ Kod qabul qilindi, rahmat! Pulni olib, shu yerda xabar beramiz.',
    only3: 'Faqat 3 xonali maxfiy kodni yozing, masalan: 123' },
  ru: { got: '🧾 Чек получен, спасибо! Проверим и напишем здесь. Обычно в течение часа.',
    ok: (n) => `✅ Оплата подтверждена, спасибо! 🎉\n<b>${n}</b>: открыто.`,
    no: '❌ Не получилось подтвердить этот чек: деньги не пришли.\n\nЕсли вы оплатили, пришлите правильный чек ещё раз 🙏',
    cardBtn: '🎁 Сделать открытку', treeBtn: '🎄 Выбрать вид ёлки', again: '🧾 Отправить чек ещё раз',
    ask: '🔑 Вы отправили деньги не на номер карты, а на номер телефона (Click). Такой перевод доходит только с <b>3-значным секретным кодом</b>, который вы задали в Click, иначе деньги вернутся к вам.\n\nНапишите этот код сюда (только 3 цифры) 👇',
    thanks: '✅ Код получен, спасибо! Заберём перевод и напишем здесь.',
    only3: 'Напишите только 3-значный секретный код, например: 123' },
  en: { got: '🧾 Receipt received, thank you! We\'ll check it and tell you here, usually within an hour.',
    ok: (n) => `✅ Payment confirmed, thank you! 🎉\n<b>${n}</b> unlocked.`,
    no: '❌ We couldn\'t confirm this receipt: the money hasn\'t arrived.\n\nIf you did pay, please send the right receipt again 🙏',
    cardBtn: '🎁 Make a greeting card', treeBtn: '🎄 Pick a tree style', again: '🧾 Send the receipt again',
    ask: '🔑 You sent the money to a phone number (Click), not to the card number. A transfer like that only arrives with the <b>3-digit secret code</b> you set in Click; without it the money goes back to you.\n\nPlease type that code here (just the 3 digits) 👇',
    thanks: '✅ Code received, thank you! We\'ll collect the transfer and tell you here.',
    only3: 'Please type just the 3-digit secret code, for example: 123' }
};
const tx = (l) => TX[l] || TX.uz;
const nameOf = (item, l) => Shop.name(item, l);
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

function create({ q, tg, adminIds = new Set(), appUrl = '', inviteLink = () => '', friends = async () => 0, log = () => {}, clickOn = null, paymeOn = null }) {
  let cfg = { card: '', name: '', bank: '', prices: Object.assign({}, DEFAULT_PRICES), stars: Object.assign({}, DEFAULT_STARS), admin: null, ads: { reward: '', share: 10 } };
  const skins = new Map();   // owner id → style (only owners who picked one; read on every tree view)
  let skinsAt = null;        // the newest change already read
  const tries = new Map();   // user id → times of their receipts (last hour)
  const adSkins = new Map(); // owner id → { skin, until } for a style that is only theirs for 24 h (a reward ad)
  const asking = new Map();  // user id → { id: order id, at } after an admin tapped 🔑 (the code they set in Click)

  async function load() {
    const r = (await q("SELECT value FROM settings WHERE key='pay'")).rows[0];
    if (r) { try { const v = JSON.parse(r.value); cfg = Object.assign(cfg, v, { prices: Object.assign({}, DEFAULT_PRICES, v.prices || {}), stars: Object.assign({}, DEFAULT_STARS, v.stars || {}) }); } catch (e) { /* keep defaults */ } }
    // 5 Dec: from three cheap bundles to one price per style and design. The bundles now cover 11 styles and 9 designs,
    // so their old prices (7 000-10 000) would undercut every single item: start from the new list once.
    if (!cfg.shop2) { cfg.shop2 = true; }
    // 5 Dec evening: back to one payment per kind. The few who bought one style or design get the whole kind, and
    // receipts still waiting for one item now wait for its kind.
    if (!cfg.shop3) {
      cfg.prices = Object.assign({}, DEFAULT_PRICES); cfg.shop3 = true;
      if (r) {
        await q("INSERT INTO pay_owned (user_id, item, via) SELECT user_id, split_part(item, ':', 1), via FROM pay_owned WHERE item LIKE '%:%' ON CONFLICT DO NOTHING");
        await q("UPDATE pay_orders SET item = split_part(item, ':', 1) WHERE status = 'wait' AND item LIKE '%:%'");
        await save(); console.log('[pay] back to one payment per kind');
      }
    }
    // 8 Dec: styles sell best at 5 000; a single retake (4 000) next to Pro; Stars follow the so'm prices
    if (!cfg.shop4) {
      cfg.prices = Object.assign({}, cfg.prices, { tree: 5000, retry: cfg.prices.retry || 4000 });
      cfg.stars = Object.assign({}, cfg.stars, { tree: 25, card: 25, retry: (cfg.stars || {}).retry || 20 });
      cfg.shop4 = true;
      if (r) { await save(); console.log('[pay] prices: styles 5 000, one retake 4 000'); }
    }
    await readSkins();
    await readAdSkins().catch((e) => console.warn('[pay] ad styles', e.message));
  }
  /** Styles in use that are only open through a reward ad (not bought, not from friends' bundle): when they end. */
  async function readAdSkins() {
    const r = await q(`SELECT a.user_id, a.item, a.until FROM ad_unlocks a JOIN tree_skins s ON s.user_id = a.user_id
                       WHERE a.until > now() - interval '1 day' AND a.item LIKE 'tree:%'`);
    for (const row of r.rows) {
      const i = Shop.treeIndex(row.item.slice(5));
      if (i > 0) { adSkins.set(Number(row.user_id), { skin: i, until: new Date(row.until).getTime() }); }
    }
  }
  async function noteAdSkin(userId, skin) {
    const id = Number(userId);
    if (!skin) { adSkins.delete(id); return; }
    const item = 'tree:' + Shop.TREES[skin].id;
    const r = await q(`SELECT until FROM ad_unlocks WHERE user_id=$1 AND item=$2 AND until > now()
                         AND NOT EXISTS (SELECT 1 FROM pay_owned WHERE user_id=$1 AND item IN ($2, 'tree', 'pro'))`, [id, item]);
    if (r.rows[0]) { adSkins.set(id, { skin, until: new Date(r.rows[0].until).getTime() }); } else { adSkins.delete(id); }
    if (adSkins.size > 200000) { adSkins.delete(adSkins.keys().next().value); }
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
  /** Prices and the card as saved in settings: a change made straight in the table works within a minute, no restart. */
  async function refresh() {
    const r = (await q("SELECT value FROM settings WHERE key='pay'")).rows[0];
    if (!r) { return; }
    try { const v = JSON.parse(r.value); cfg = Object.assign(cfg, v, { prices: Object.assign({}, DEFAULT_PRICES, v.prices || {}), stars: Object.assign({}, DEFAULT_STARS, v.stars || {}) }); } catch (e) { /* keep what we have */ }
  }
  function start() {
    const t = setInterval(() => { readSkins().catch(() => {}); refresh().catch(() => {}); }, 60000);
    if (t.unref) { t.unref(); }
    return load();
  }

  const on = () => !!cfg.card;
  /** The owner's style. One opened by a reward ad shows for its 24 hours, then the tree is the classic green again. */
  const skinOf = (userId) => {
    const id = Number(userId), sk = skins.get(id) || 0, ad = sk && adSkins.get(id);
    if (ad && ad.skin === sk && ad.until < Date.now()) { return 0; }
    return sk;
  };

  /** What this person has bought (a Stars purchase of premium cards from before counts as "card"). */
  async function paid(userId) {
    const r = await q(`SELECT item FROM pay_owned WHERE user_id=$1
                       UNION ALL SELECT 'card' FROM card_premium WHERE user_id=$1
                       UNION ALL SELECT item FROM ad_unlocks WHERE user_id=$1 AND until > now()`, [userId]);
    return new Set(r.rows.map((x) => x.item));
  }
  /** A bundle: bought. One style or design ('tree:olov', 'card:gold'): bought, in a bundle bought, or tier 1 with 5 friends. */
  async function has(userId, item, known) {
    const p = known || await paid(userId), it = Shop.parse(item);
    if (!it || p.has('pro') || p.has(item)) { return !!it; }
    if (it.kind === 'bundle') { return false; }
    if (p.has(it.kind)) { return true; }
    return it.tier <= Shop.FREE_TIER && (await friends(userId)) >= Shop.FRIENDS;
  }
  const priceOf = (item) => Shop.price(item, cfg.prices);
  // ── price test: half the Telegram players (by id) see the B prices; the same person always sees the same ──
  const armOf = (userId) => (cfg.test && cfg.test.on && Number(userId) !== 0 ? (Math.abs(Number(userId)) % 2 ? 'b' : 'a') : 'a');
  const pricesFor = (userId) => (armOf(userId) === 'b' ? Object.assign({}, cfg.prices, cfg.test.b || {}) : cfg.prices);
  const starsTable = (userId) => (armOf(userId) === 'b' ? Object.assign({}, cfg.stars, cfg.test.bStars || {}) : cfg.stars);
  const priceFor = (userId, item) => Shop.price(item, pricesFor(userId));
  /** One-more-go purchases not used yet. */
  async function retriesLeft(userId) {
    const r = (await q('SELECT bought - used AS n FROM retry_credits WHERE user_id=$1', [userId])).rows[0];
    return r ? Math.max(0, Number(r.n)) : 0;
  }
  /** Uses one if there is one (src/server.js retry route); false when none is left. */
  async function useRetry(userId) {
    return !!(await q('UPDATE retry_credits SET used = used + 1 WHERE user_id=$1 AND bought > used RETURNING used', [userId])).rows[0];
  }
  async function giveBackRetry(userId) { await q('UPDATE retry_credits SET used = used - 1 WHERE user_id=$1 AND used > 0', [userId]); }

  /** Everything the checkout needs, for one person. */
  async function state(userId) {
    const [p, n, w, last] = await Promise.all([paid(userId), friends(userId),
      q("SELECT id, item, created_at FROM pay_orders WHERE user_id=$1 AND status='wait' ORDER BY id DESC LIMIT 1", [userId]),
      // the latest answer (3 days): the website shows it, since nobody can be told in the bot there
      q("SELECT id, item, status, told FROM pay_orders WHERE user_id=$1 AND status IN ('ok','no') AND decided_at > now() - interval '3 days' ORDER BY id DESC LIMIT 1", [userId])]);
    const owned = { pro: p.has('pro'), tree: p.has('pro') || p.has('tree'), card: p.has('pro') || p.has('card'), trees: [], cards: [] };
    Shop.TREES.forEach((x, i) => { if (i && Shop.opens('tree:' + x.id, p, n)) { owned.trees.push(x.id); } });
    Shop.CARDS.forEach((x) => { if (x.tier && Shop.opens('card:' + x.id, p, n)) { owned.cards.push(x.id); } });
    return {
      on: on(),
      card: on() ? { number: cfg.card, name: cfg.name, bank: cfg.bank } : null,
      prices: pricesFor(userId), need: FRIENDS, friends: n, freeTier: Shop.FREE_TIER, retries: await retriesLeft(userId),
      owned,
      wait: w.rows[0] ? { id: w.rows[0].id, item: w.rows[0].item, at: w.rows[0].created_at } : null,
      last: last.rows[0] ? { id: last.rows[0].id, item: last.rows[0].item, ok: last.rows[0].status === 'ok', told: last.rows[0].told === true } : null,
      skin: skinOf(userId), link: inviteLink(userId),
      ads: adsFor(userId),
      click: !!(clickOn && clickOn()),
      stars: Number(userId) > 0 && cfg.starsOn !== false ? Object.assign({}, starsTable(userId)) : null,
      payme: !!(paymeOn && paymeOn())
    };
  }

  /** The owner picks a style for their tree (0 always; the others once tree styles are theirs). */
  async function setSkin(userId, skin) {
    skin = Number(skin);
    if (!Number.isInteger(skin) || skin < 0 || skin >= SKINS) { const e = new Error('bad style'); e.status = 400; throw e; }
    if (skin && !(await has(userId, 'tree:' + Shop.TREES[skin].id))) { const e = new Error('locked'); e.status = 402; throw e; }
    await q(`INSERT INTO tree_skins (user_id, skin) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET skin=EXCLUDED.skin, at=now()`, [userId, skin]);
    if (skin) { skins.set(Number(userId), skin); } else { skins.delete(Number(userId)); }
    await noteAdSkin(userId, skin);
    log({ id: userId }, 'skin_pick', null, { skin });
    return { ok: true, skin };
  }

  const receivers = () => (cfg.admin ? [String(cfg.admin)] : [...adminIds]);
  const decideKb = (id) => ({ inline_keyboard: [[{ text: '✅ Approve', callback_data: 'po:y:' + id }, { text: '❌ Reject', callback_data: 'po:n:' + id }],
    [{ text: '🔑 Paid to my phone: ask for the Click code', callback_data: 'po:k:' + id }]] });

  async function caption(o, u) {
    // where this person first showed up (src/server.js's uaKind): still useful once they've hopped from the
    // website into a real Telegram account, since by then u.id is positive and tells us nothing about that
    const vr = (await q('SELECT via FROM users WHERE id=$1', [u.id]).catch(() => ({ rows: [] }))).rows[0];
    const via = (vr && vr.via) || '';
    const lines = [`🧾 <b>#${o.id}</b> · ${escH(nameOf(o.item, 'en'))} · <b>${som(o.amount)}</b>`,
      `👤 ${escH(u.name)}${u.username ? ' (@' + escH(u.username) + ')' : ''} · <code>${u.id}</code> · ${u.lang || 'uz'}`];
    if (Number(u.id) < 0) { lines.push('🌐 From the website (no Telegram): they see the answer when they open archa.site again'); }
    else if (/^instagram/.test(via)) { lines.push('📸 Came in through Instagram, paying inside Telegram now'); }
    else if (via && !/^telegram/.test(via)) { lines.push('🌐 Came in through the website, paying inside Telegram now'); }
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
    if (!Shop.parse(String(body.item || ''))) { const e = new Error('bad item'); e.status = 400; throw e; }
    const item = Shop.sellAs(String(body.item));
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(body.img || ''));
    const buf = m ? Buffer.from(m[2], 'base64') : null;
    if (!buf || buf.length < 2000 || buf.length > MAX_IMG) { const e = new Error('bad picture'); e.status = 400; throw e; }
    // a picture of one flat colour (its fingerprint is all zeros) is a phone that drew the screenshot as nothing:
    // the person is told to send it again, instead of the admins getting a white page (7 Dec)
    if (body.hash === '0000000000000000') { const e = new Error('blank picture'); e.status = 400; throw e; }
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
      [user.id, item, priceFor(user.id, item), hash])).rows[0];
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
    if (user.id > 0) { tg.call('sendMessage', { chat_id: user.id, text: tx(user.lang).got }).catch(() => {}); }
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
    if (item === 'retry') {
      await q('INSERT INTO retry_credits (user_id, bought) VALUES ($1, 1) ON CONFLICT (user_id) DO UPDATE SET bought = retry_credits.bought + 1', [userId]);
      return;
    }
    const list = item === 'pro' ? ['card', 'tree', 'pro'] : [item];
    for (const it of list) { await q('INSERT INTO pay_owned (user_id, item, via) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, it, via]); }
  }

  /** ✅ / ❌ under a receipt. The first admin to tap decides; a second tap just says so. */
  async function onCallback(cb) {
    const m = /^po:(y|n|k):(\d+)$/.exec(cb.data || '');
    if (!m) { return false; }
    const who = String(cb.from.id);
    if (!adminIds.has(who) && who !== String(cfg.admin)) { await tg.call('answerCallbackQuery', { callback_query_id: cb.id }); return true; }
    if (m[1] === 'k') {
      const r = await askCode(Number(m[2]), cb.from.first_name || who);
      await tg.call('answerCallbackQuery', { callback_query_id: cb.id, text: r.text, show_alert: !r.ok });
      return true;
    }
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
    // the answer goes to them as a bot message; a network hiccup is tried once more. If the bot can't reach them
    // (never pressed Start, blocked it) or they are a website visitor, told stays false and the app shows the answer
    // on their next open (payAnswer in public/app.js)
    const tell = async (body) => {
      let r = await tg.call('sendMessage', body);
      if (r && !r.ok && !/Forbidden|chat not found|initiate/i.test(r.description || '')) { r = await tg.call('sendMessage', body); }
      return !!(r && r.ok);
    };
    let told = false;
    if (yes) { await grant(o.user_id, o.item, 'card#' + id); }
    if (o.user_id > 0 && yes) {
      const rows = [], it = Shop.parse(o.item) || {}, kind = it.kind === 'bundle' ? o.item : it.kind;
      if (kind !== 'tree') { rows.push([{ text: t.cardBtn, callback_data: 'cpay' }]); }
      if (kind !== 'card') { rows.push([{ text: t.treeBtn, web_app: { url: `${appUrl}/?pay=skin` } }]); }
      told = await tell({ chat_id: o.user_id, text: t.ok(escH(nameOf(o.item, lang))), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
    } else if (o.user_id > 0) {
      told = await tell({ chat_id: o.user_id, text: t.no, reply_markup: { inline_keyboard: [[{ text: t.again, web_app: { url: `${appUrl}/?pay=${encodeURIComponent(o.item)}` } }]] } });
    }
    await q('UPDATE pay_orders SET told=$2 WHERE id=$1', [id, told]).catch(() => {});
    const when = new Date(Date.now() + 5 * 3600000).toISOString().slice(11, 16);
    closeMsgs(o.msgs, `${yes ? '✅ Approved' : '❌ Rejected'} by ${cb.from.first_name || who} · ${when}` + (told ? ' · 📩 told' : o.user_id < 0 ? ' · 🌐 website: shown on next visit' : ' · ⚠️ bot can\'t reach them: shown in the app on next open'));
    log({ id: o.user_id }, yes ? 'pay_ok' : 'pay_no', null, { item: o.item, amount: o.amount, id });
    return true;
  }

  /** The "it's yours" bot message after an automatic payment (src/click.js), the same as after an approved receipt. */
  async function paidMessage(userId, item) {
    const u = (await q('SELECT lang FROM users WHERE id=$1', [userId])).rows[0] || {};
    const lang = u.lang || 'uz', t = tx(lang);
    const rows = [], it = Shop.parse(item) || {}, kind = it.kind === 'bundle' ? item : it.kind;
    if (item === 'retry') { const r = await tg.call('sendMessage', { chat_id: userId, text: t.ok(escH(nameOf(item, lang))), parse_mode: 'HTML' }); return !!(r && r.ok); }
    if (kind !== 'tree') { rows.push([{ text: t.cardBtn, callback_data: 'cpay' }]); }
    if (kind !== 'card') { rows.push([{ text: t.treeBtn, web_app: { url: `${appUrl}/?pay=skin` } }]); }
    const r = await tg.call('sendMessage', { chat_id: userId, text: t.ok(escH(nameOf(item, lang))), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
    return !!(r && r.ok);
  }

  // ── Telegram Stars for shop items ──
  // The price always comes from here (never from the app); Telegram must charge exactly that many Stars for this
  // order to this person, checked again at pre-checkout and when the payment lands; one charge grants once.
  const starsOf = (item, userId) => { const b = Shop.sellAs(item); const n = Number((starsTable(userId) || {})[b]); return n > 0 && n <= 10000 ? Math.round(n) : 0; };
  async function starsLink(userId, item) {
    if (!(Number(userId) > 0) || cfg.starsOn === false) { const e = new Error('stars are off'); e.status = 503; throw e; }
    const it = String(item || ''), n = Shop.parse(it) ? starsOf(it, userId) : 0;
    if (!n) { const e = new Error('bad item'); e.status = 400; throw e; }
    if (await has(userId, it)) { const e = new Error('already yours'); e.status = 409; throw e; }
    let o = (await q("SELECT id FROM pay_orders WHERE user_id=$1 AND item=$2 AND status='stars' AND stars=$3 AND created_at > now() - interval '1 day' ORDER BY id DESC LIMIT 1",
      [userId, it, n])).rows[0];
    if (!o) { o = (await q("INSERT INTO pay_orders (user_id, item, amount, stars, status) VALUES ($1,$2,0,$3,'stars') RETURNING id", [userId, it, n])).rows[0]; }
    const lang = ((await q('SELECT lang FROM users WHERE id=$1', [userId])).rows[0] || {}).lang || 'uz';
    const title = String(nameOf(it, lang)).slice(0, 32), r = await tg.call('createInvoiceLink', {
      title, description: String(nameOf(it, lang) + ' · Archa 🎄').slice(0, 255), payload: 'shop:' + o.id,
      currency: 'XTR', prices: [{ label: title, amount: n }]
    });
    if (!(r && r.ok && r.result)) { const e = new Error('invoice failed'); e.status = 502; throw e; }
    log({ id: userId }, 'stars_link', null, { item: it, order: o.id, stars: n });
    return { order: o.id, url: r.result, stars: n };
  }
  /** Before Telegram takes the Stars: this order, this person, exactly this amount, not paid yet. */
  async function starsCheck(pq) {
    const m = /^shop:(\d{1,10})$/.exec(pq.invoice_payload || '');
    if (!m || pq.currency !== 'XTR') { return false; }
    const o = (await q('SELECT user_id, item, stars, status FROM pay_orders WHERE id=$1', [Number(m[1])])).rows[0];
    return !!(o && o.status === 'stars' && Number(o.user_id) === Number(pq.from && pq.from.id) && Number(o.stars) === Number(pq.total_amount) && Number(o.stars) > 0);
  }
  /** The Stars landed: grant once per charge, and only for the exact amount of that order. */
  async function starsPaid(msg) {
    const p = msg.successful_payment || {}, m = /^shop:(\d{1,10})$/.exec(p.invoice_payload || '');
    if (!m || p.currency !== 'XTR') { return false; }
    const charge = String(p.telegram_payment_charge_id || '');
    const o = (await q(`UPDATE pay_orders SET status='ok', decided_at=now(), told=true, hash=$4
                        WHERE id=$1 AND status='stars' AND user_id=$2 AND stars=$3 RETURNING id, user_id, item, stars`,
      [Number(m[1]), msg.from.id, Number(p.total_amount), 'stars:' + charge])).rows[0];
    if (!o) {
      // paid, but not as expected (already granted, another person, another amount): kept for the admin to check
      log({ id: msg.from.id }, 'stars_odd', null, { order: Number(m[1]), stars: p.total_amount, charge });
      const done = (await q("SELECT 1 FROM pay_orders WHERE id=$1 AND hash=$2", [Number(m[1]), 'stars:' + charge])).rows[0];
      if (!done) { tg.call('sendMessage', { chat_id: cfg.admin || [...adminIds][0], text: `⚠️ Stars payment that matched no open order: #${Number(m[1])}, ${p.total_amount} ⭐, from ${msg.from.id}, charge ${charge}` }).catch(() => {}); }
      return true;
    }
    await grant(Number(o.user_id), o.item, 'stars#' + o.id);
    log({ id: Number(o.user_id) }, 'stars_paid', null, { order: o.id, item: o.item, stars: o.stars, charge });
    paidMessage(Number(o.user_id), o.item).catch(() => {});
    return true;
  }

  /** The price test: for each half, how many opened the shop, paid, and what it brought per 1 000 openers. */
  async function testReport() {
    const T = cfg.test || {}, since = T.since || new Date(Date.now() - 86400000).toISOString();
    const fmt = (P) => ['retry', 'tree', 'card', 'pro'].map((k) => `${k} ${som(P[k] || 0)}`).join(' · ');
    const opens = (await q(`SELECT abs(user_id) % 2 AS arm, count(DISTINCT user_id)::int AS u FROM events
                            WHERE type='pay_open' AND at > $1 AND user_id > 0 GROUP BY 1`, [since])).rows;
    const sold = (await q(`SELECT abs(user_id) % 2 AS arm, item, count(*)::int AS n, coalesce(sum(amount),0)::bigint AS s, coalesce(sum(stars),0)::int AS st
                           FROM pay_orders WHERE status='ok' AND created_at > $1 AND user_id > 0 GROUP BY 1, 2`, [since])).rows;
    const arm = (a) => {
      const u = (opens.find((x) => Number(x.arm) === a) || {}).u || 0, rows = sold.filter((x) => Number(x.arm) === a);
      const s = rows.reduce((t, x) => t + Number(x.s), 0), st = rows.reduce((t, x) => t + x.st, 0), n = rows.reduce((t, x) => t + x.n, 0);
      return `opened the shop ${u} · paid ${n} (${u ? (n * 100 / u).toFixed(2) : 0}%) · ${som(s)} + ${st} ⭐ · <b>${u ? som(Math.round(s * 1000 / u)) : '–'} per 1 000 openers</b>\n` +
        (rows.length ? '   ' + rows.map((x) => `${x.item} ${x.n}`).join(', ') : '');
    };
    return [
      '🧪 <b>Price test</b> · ' + (T.on ? 'on since ' + String(since).slice(0, 16).replace('T', ' ') + ' UTC' : 'off (everyone sees A)'),
      `A (even ids): ${fmt(cfg.prices)}`, '   ' + arm(0),
      `B (odd ids): ${fmt(Object.assign({}, cfg.prices, T.b || {}))}`, '   ' + arm(1),
      '',
      '/pay test on · /pay test off · /pay test b pro 15000 retry 4000 · /pay test b stars pro 70'
    ].join('\n');
  }

  /** Reward ads (AdsGram): on for a share of Telegram players, chosen by their id so it stays the same for them. */
  function adsFor(userId) {
    const a = cfg.ads || {};
    if (!a.reward || Number(userId) <= 0) { return null; }
    return (Number(userId) % 100) < Number(a.share || 0) ? { reward: String(a.reward) } : null;
  }
  /** Watched a whole reward ad: one tree style is theirs for 24 hours (at most AD_PER_DAY a day). The ad network's
   *  answer is checked in the app only; the prize is small, so a person faking it gets a style for a day. */
  async function adReward(userId, item) {
    if (!adsFor(userId)) { const e = new Error('ads are off'); e.status = 403; throw e; }
    const it = Shop.parse(String(item || ''));
    if (!it || it.kind !== 'tree' || !it.tier) { const e = new Error('bad item'); e.status = 400; throw e; }
    const n = (await q("SELECT count(*)::int AS n FROM ad_unlocks WHERE user_id=$1 AND at > now() - interval '1 day'", [userId])).rows[0].n;
    if (n >= AD_PER_DAY) { log({ id: userId }, 'ad_limit', null, { item: String(item) }); const e = new Error('too many'); e.status = 429; throw e; }
    const r = (await q(`INSERT INTO ad_unlocks (user_id, item, until) VALUES ($1, $2, now() + interval '24 hours')
                        ON CONFLICT (user_id, item) DO UPDATE SET until = now() + interval '24 hours', at = now() RETURNING until`, [userId, String(item)])).rows[0];
    log({ id: userId }, 'ad_reward', null, { item: String(item) });
    return { ok: true, item: String(item), until: r.until };
  }

  /** How reward ads are doing: the steps from the button to the style, the last 24 hours and today (Tashkent). */
  async function adReport() {
    const r = (await q(`SELECT type, count(*)::int AS n, count(DISTINCT user_id)::int AS u,
                               count(*) FILTER (WHERE at >= date_trunc('day', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent')::int AS today
                        FROM events WHERE type IN ('ad_show','ad_open','ad_reward','ad_skip','ad_limit','ad_verified') AND at > now() - interval '1 day'
                        GROUP BY type`)).rows;
    const g = (t) => r.find((x) => x.type === t) || { n: 0, u: 0, today: 0 };
    const pct = (a, b) => (b ? Math.round(a * 100 / b) + '%' : '–');
    const show = g('ad_show'), open = g('ad_open'), done = g('ad_reward'), skip = g('ad_skip'), lim = g('ad_limit'), ver = g('ad_verified');
    const why = (await q(`SELECT coalesce(data->>'why', '?') AS why, count(*)::int AS n FROM events
                          WHERE type='ad_skip' AND at > now() - interval '1 day' GROUP BY 1 ORDER BY 2 DESC LIMIT 4`)).rows;
    const styles = (await q(`SELECT item, count(*)::int AS n FROM ad_unlocks WHERE at > now() - interval '1 day' GROUP BY 1 ORDER BY 2 DESC LIMIT 5`)).rows;
    const live = (await q('SELECT count(DISTINCT user_id)::int AS n FROM ad_unlocks WHERE until > now()')).rows[0].n;
    const bought = (await q(`SELECT count(DISTINCT o.user_id)::int AS n FROM pay_owned o JOIN ad_unlocks a ON a.user_id = o.user_id
                             WHERE o.at > a.at AND a.at > now() - interval '7 days'`).catch(() => ({ rows: [{ n: '?' }] }))).rows[0].n;
    return [
      '<b>Last 24 h</b> (today since 00:00 in brackets)',
      `👀 Saw the button: ${show.n} (${show.today}) · ${show.u} people`,
      `👆 Tapped it: ${open.n} (${open.today}) · ${pct(open.n, show.n)} of views`,
      `✅ Watched to the end, style opened: ${done.n} (${done.today}) · ${done.u} people · ${pct(done.n, open.n)} of taps`,
      `↩️ Closed early or no ad to show: ${skip.n}` + (why.length ? ' · ' + why.map((w) => `${escH(w.why)} ${w.n}`).join(', ') : ''),
      `⛔ Hit the 3-a-day limit: ${lim.n}`,
      `📡 AdsGram's own count of finished ads: ${ver.n}`,
      '',
      `🎄 Styles opened: ${styles.length ? styles.map((x) => `${escH(Shop.name ? Shop.name(x.item, 'uz') : x.item)} ${x.n}`).join(', ') : 'none yet'}`,
      `Using an ad style right now: ${live} people · bought something after watching an ad (7 days): ${bought}`,
      '',
      'Money per view is in the AdsGram dashboard (partner.adsgram.ai), with a day\'s delay.'
    ].join('\n');
  }

  /** Someone paid with Click's "send to a phone number": that transfer only reaches the admin with the 3-digit code
   *  the sender chose, and goes back to them unclaimed otherwise (7 Dec: 18 of them waiting in one evening). The bot
   *  asks them for it, and their answer comes back under the receipt. */
  async function askCode(id, by) {
    const o = (await q("SELECT id, user_id, status, msgs FROM pay_orders WHERE id=$1", [id])).rows[0];
    if (!o) { return { ok: false, text: 'Receipt not found' }; }
    const uid = Number(o.user_id);
    if (uid < 0) { return { ok: false, text: 'A website visitor: the bot can\'t write to them' }; }
    const u = (await q('SELECT lang FROM users WHERE id=$1', [uid])).rows[0] || {};
    const r = await tg.call('sendMessage', { chat_id: uid, text: tx(u.lang).ask, parse_mode: 'HTML' });
    if (!(r && r.ok)) { return { ok: false, text: 'The bot can\'t reach them (blocked it or never pressed Start)' }; }
    asking.set(uid, { id: o.id, at: Date.now() });
    if (asking.size > 5000) { asking.delete(asking.keys().next().value); }
    note(o.msgs, `🔑 Asked for the Click code by ${by} · waiting for their answer`);
    log({ id: uid }, 'pay_code_ask', null, { id: o.id });
    return { ok: true, text: '🔑 Asked. Their code will appear under this receipt.' };
  }
  /** A line under the receipt in every admin's chat, buttons kept. */
  function note(msgs, line) {
    let list = msgs;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
    for (const [chat, mid] of list || []) {
      tg.call('sendMessage', { chat_id: chat, text: line, parse_mode: 'HTML', reply_to_message_id: mid, allow_sending_without_reply: true }).catch(() => {});
    }
  }
  /** A plain message from a player: their Click code, if we asked for it (or 3 digits right after a receipt). */
  async function onText(msg) {
    if (!msg || !msg.from || !msg.text || /^\//.test(msg.text)) { return false; }
    const uid = Number(msg.from.id), text = String(msg.text).trim();
    const digits = /^\d[\d\s-]{1,6}$/.test(text) ? text.replace(/\D/g, '') : '';
    let want = asking.get(uid);
    if (want && Date.now() - want.at > 3 * 86400000) { asking.delete(uid); want = null; }
    if (!want && digits.length !== 3) { return false; }
    const lang = ((await q('SELECT lang FROM users WHERE id=$1', [uid])).rows[0] || {}).lang;
    if (digits.length !== 3) {
      // asked, but they sent something else (a phone number, a question): ask once more and still show it to the admin
      const o = (await q('SELECT msgs FROM pay_orders WHERE id=$1', [want.id])).rows[0];
      if (o) { note(o.msgs, `💬 They answered (not a 3-digit code): <code>${escH(text.slice(0, 200))}</code>`); }
      await tg.call('sendMessage', { chat_id: uid, text: tx(lang).only3 }).catch(() => {});
      return true;
    }
    const o = (await q(want
      ? 'SELECT id, msgs FROM pay_orders WHERE id=$1'
      : "SELECT id, msgs FROM pay_orders WHERE user_id=$1 AND status IN ('wait','no') AND created_at > now() - interval '3 days' ORDER BY id DESC LIMIT 1",
    [want ? want.id : uid])).rows[0];
    if (!o) { return false; }
    asking.delete(uid);
    note(o.msgs, `🔑 Click code for #${o.id}: <code>${digits}</code>`);
    await tg.call('sendMessage', { chat_id: uid, text: tx(lang).thanks }).catch(() => {});
    log({ id: uid }, 'pay_code', null, { id: o.id });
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
    const pm = /^(?:price|narx)\s+(pro|tree|card)\s+(\d{3,7})$/i.exec(arg);
    if (pm) { const k = pm[1].toLowerCase(); cfg.prices[k] = Number(pm[2]); await save(); return say(`✅ ${nameOf(k, 'en')}: ${som(pm[2])}`); }
    const tm = /^test(?:\s+(on|off|b)(.*))?$/i.exec(arg);
    if (tm) {
      const k = (tm[1] || '').toLowerCase();
      cfg.test = Object.assign({ on: false, b: { pro: 15000 }, bStars: { pro: 70 } }, cfg.test || {});
      if (k === 'on') { cfg.test.on = true; cfg.test.since = new Date().toISOString(); await save(); }
      else if (k === 'off') { cfg.test.on = false; await save(); }
      else if (k === 'b') {
        // /pay test b pro 15000 retry 4000 · /pay test b stars pro 70
        const stars = /\bstars\b/i.test(tm[2]), pairs = [...String(tm[2]).matchAll(/(tree|card|pro|retry)\s+(\d{1,7})/gi)];
        if (!pairs.length) { return say('e.g. /pay test b pro 15000 retry 4000 · /pay test b stars pro 70'); }
        for (const [, it, n] of pairs) { cfg.test[stars ? 'bStars' : 'b'][it.toLowerCase()] = Number(n); }
        await save();
      }
      return say(await testReport());
    }
    const sm = /^stars(?:\s+(tree|card|pro|on|off)(?:\s+(\d{1,5}))?)?$/i.exec(arg);
    if (sm) {
      const k = (sm[1] || '').toLowerCase();
      if (k === 'on' || k === 'off') { cfg.starsOn = k === 'on'; await save(); }
      else if (k) { const n = Number(sm[2]); if (!(n >= 1 && n <= 10000)) { return say('Stars from 1 to 10000, e.g. /pay stars tree 30'); } cfg.stars = Object.assign({}, cfg.stars, { [k]: n }); await save(); }
      const st = (await q("SELECT count(*)::int AS n, coalesce(sum(stars),0)::int AS s FROM pay_orders WHERE status='ok' AND hash LIKE 'stars:%'")).rows[0];
      return say([
        '⭐ <b>Telegram Stars</b> · ' + (cfg.starsOn === false ? 'off' : 'on (Telegram players, second option)'),
        `Style ${cfg.stars.tree} ⭐ · Design ${cfg.stars.card} ⭐ · Everything ${cfg.stars.pro} ⭐`,
        `Paid so far: ${st.n} orders, ${st.s} ⭐`,
        '',
        '/pay stars tree 30 · /pay stars card 30 · /pay stars pro 45',
        '/pay stars off · /pay stars on'
      ].join('\n'));
    }
    const am = /^ads(?:\s+(reward|share|off)(?:\s+(\S+))?)?$/i.exec(arg);
    if (am) {
      const a = cfg.ads = Object.assign({ reward: '', share: 10 }, cfg.ads || {}), k = (am[1] || '').toLowerCase(), v = am[2] || '';
      if (k === 'reward') { if (!/^\d{1,12}$/.test(v)) { return say('The reward block ID is a number, e.g. /pay ads reward 12345'); } a.reward = v; await save(); }
      else if (k === 'share') { const p = Number(v); if (!(p >= 0 && p <= 100)) { return say('A share from 0 to 100, e.g. /pay ads share 10'); } a.share = p; await save(); }
      else if (k === 'off') { a.reward = ''; await save(); }
      return say([
        '🎬 <b>Reward ads (AdsGram)</b>',
        a.reward ? `On · block <code>${escH(a.reward)}</code> · shown to ${a.share}% of Telegram players` : 'Off',
        'The reward: the locked tree style they tapped, on their tree for 24 hours (3 a day at most).',
        '',
        await adReport(),
        '',
        '/pay ads reward 12345 · the Reward block ID from AdsGram (turns it on)',
        '/pay ads share 10 · the % of players who see it (0–100)',
        '/pay ads off'
      ].join('\n'));
    }
    const km = /^(?:code|kod)\s+#?(\d+)$/i.exec(arg);
    if (km) { const r = await askCode(Number(km[1]), msg.from.first_name || String(msg.from.id)); return say(r.text); }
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
    const pr = (k) => som(Shop.price(k, cfg.prices));
    return say([
      '💳 <b>Card payments</b>',
      on() ? `Card: <code>${cfg.card.replace(/(\d{4})(?=\d)/g, '$1 ')}</code> · ${escH(cfg.name)}${cfg.bank ? ' · ' + cfg.bank : ''}` : 'Card: not set, so people only see the invite-friends way.',
      '',
      `🎄 All ${Shop.TREES.length - 1} tree styles: ${pr('tree')}`,
      `🎁 All ${Shop.CARDS.filter((x) => x.tier).length} premium card designs: ${pr('card')}`,
      `⭐ Everything: ${pr('pro')}`,
      `👥 ${Shop.FRIENDS} friends open all styles and designs for free`,
      '',
      `⏳ Waiting: <b>${s.wait}</b>${s.wait ? ' → /pay waiting' : ''}`,
      `Today: ${s.ok_day} approved · ${som(s.sum_day)}${s.no_day ? ' · ' + s.no_day + ' rejected' : ''}`,
      `All time: ${s.ok_all} approved · ${som(s.sum_all)}`,
      '',
      '/pay card 8600 1234 5678 9012 FULL NAME · set the card (receipts then come to you)',
      '/pay price tree 7000 · tree, card or pro',
      '/pay waiting · the waiting receipts again',
      '/pay ads · reward ads: a tree style for 24 h after one ad',
      '/pay stars · Telegram Stars prices and on/off',
      '/pay test · price test: half the players see other prices, and which half earns more',
      '/pay code 123 · receipt #123 was paid to your phone number: the bot asks them for the Click code',
      '/pay off · hide card payments'
    ].join('\n'));
  }

  return { start, load, on, state, receipt, priceFor, retriesLeft, useRetry, giveBackRetry, armOf, onCallback, onText, command, adReward, paidMessage, starsLink, starsCheck, starsPaid, setSkin, skinOf, has, grant, priceOf, FRIENDS, _cfg: () => cfg };
}

module.exports = { create, bankOf, DEFAULT_PRICES, FRIENDS, SKINS };
