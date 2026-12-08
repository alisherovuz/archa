'use strict';
// Paying with Click without receipts (Click SHOP-API, docs.click.uz/en/?p=15 and ?p=101).
//
// 1. The app asks for a payment link (link): an order row is made in pay_orders with status 'click', and the player
//    goes to my.click.uz/services/pay with the order id as transaction_param.
// 2. Click calls Prepare (action 0) and then Complete (action 1) on our server, each signed with the secret key.
//    Complete with no error means the money is ours: the item is granted at once and the player gets a bot message.
//
// Telegram's own payments (BotFather → Payments → CLICK) can't be used for this: Telegram's smallest UZS payment is
// 12,981 so'm (core.telegram.org/bots/payments/currencies.json), and Archa's prices are 5,000–10,000.
//
// Needs CLICK_SERVICE_ID, CLICK_MERCHANT_ID and CLICK_SECRET in the environment (the secret never goes in the repo
// or a chat). Without them the app keeps the card-and-receipt way.
const crypto = require('crypto');
const Shop = require('../public/catalog.js');

const E = { OK: 0, SIGN: -1, AMOUNT: -2, ACTION: -3, PAID: -4, ORDER: -5, TRANS: -6, BAD: -8, CANCELLED: -9 };

function create({ q, pay, tg, log = () => {}, appUrl = '', env = process.env }) {
  const cfg = () => ({ service: String(env.CLICK_SERVICE_ID || ''), merchant: String(env.CLICK_MERCHANT_ID || ''), secret: String(env.CLICK_SECRET || '') });
  const on = () => { const c = cfg(); return !!(c.service && c.merchant && c.secret); };
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');

  /** A new order and the Click page that pays it. */
  async function link(userId, item, returnUrl) {
    if (!on()) { const e = new Error('click is off'); e.status = 503; throw e; }
    const amount = Shop.parse(String(item || '')) ? pay.priceFor(userId, item) : 0;
    if (!amount) { const e = new Error('bad item'); e.status = 400; throw e; }
    if (await pay.has(userId, item)) { const e = new Error('already yours'); e.status = 409; throw e; }
    // one open Click order per person and item: tapping Pay again reuses it
    let o = (await q("SELECT id FROM pay_orders WHERE user_id=$1 AND item=$2 AND status='click' AND amount=$3 AND created_at > now() - interval '1 day' ORDER BY id DESC LIMIT 1",
      [userId, item, amount])).rows[0];
    if (!o) { o = (await q("INSERT INTO pay_orders (user_id, item, amount, status) VALUES ($1,$2,$3,'click') RETURNING id", [userId, item, amount])).rows[0]; }
    const c = cfg();
    const url = 'https://my.click.uz/services/pay?service_id=' + encodeURIComponent(c.service) + '&merchant_id=' + encodeURIComponent(c.merchant) +
      '&amount=' + amount.toFixed(2) + '&transaction_param=' + o.id + (returnUrl || appUrl ? '&return_url=' + encodeURIComponent(returnUrl || appUrl) : '');
    log({ id: userId }, 'click_link', null, { item, order: o.id });
    return { order: o.id, url, amount };
  }

  /** Prepare (action 0) and Complete (action 1) from Click. Always answers 200 with Click's error codes. */
  async function callback(b) {
    const c = cfg();
    const base = { click_trans_id: b.click_trans_id, merchant_trans_id: b.merchant_trans_id };
    const say = (error, note, extra) => Object.assign({}, base, extra || {}, { error, error_note: note });
    if (!on()) { return say(E.BAD, 'Not configured'); }
    const need = ['click_trans_id', 'service_id', 'merchant_trans_id', 'amount', 'action', 'sign_time', 'sign_string'];
    if (need.some((k) => b[k] === undefined || b[k] === '')) { return say(E.BAD, 'Error in request from click'); }
    const action = String(b.action);
    if (action !== '0' && action !== '1') { return say(E.ACTION, 'Action not found'); }
    const signed = md5(String(b.click_trans_id) + String(b.service_id) + c.secret + String(b.merchant_trans_id) +
      (action === '1' ? String(b.merchant_prepare_id || '') : '') + String(b.amount) + action + String(b.sign_time));
    const given = String(b.sign_string).toLowerCase();
    if (given.length !== signed.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(signed))) { return say(E.SIGN, 'SIGN CHECK FAILED!'); }
    if (String(b.service_id) !== c.service) { return say(E.BAD, 'Wrong service'); }
    const id = /^\d{1,10}$/.test(String(b.merchant_trans_id)) ? Number(b.merchant_trans_id) : 0;
    const o = id && (await q('SELECT id, user_id, item, amount, status FROM pay_orders WHERE id=$1', [id])).rows[0];
    if (!o) { return say(E.ORDER, 'Order not found'); }
    if (Math.abs(Number(b.amount) - Number(o.amount)) > 0.009) { return say(E.AMOUNT, 'Incorrect parameter amount'); }

    if (action === '0') {
      if (o.status === 'ok') { return say(E.PAID, 'Already paid'); }
      if (o.status === 'cancel') { return say(E.CANCELLED, 'Transaction cancelled'); }
      if (o.status !== 'click') { return say(E.ORDER, 'Order not found'); }
      return say(E.OK, 'Success', { merchant_prepare_id: o.id });
    }
    // Complete
    if (String(b.merchant_prepare_id) !== String(o.id)) { return say(E.TRANS, 'Transaction does not exist'); }
    if (o.status === 'ok') { return say(E.PAID, 'Already paid', { merchant_confirm_id: o.id }); }
    if (o.status === 'cancel') { return say(E.CANCELLED, 'Transaction cancelled'); }
    if (Number(b.error) < 0) {
      // Click says the payment failed (card declined, not enough money…): the order is closed, nothing is granted
      await q("UPDATE pay_orders SET status='cancel', decided_at=now() WHERE id=$1 AND status='click'", [o.id]);
      log({ id: Number(o.user_id) }, 'click_fail', null, { order: o.id, error: Number(b.error), note: String(b.error_note || '').slice(0, 80) });
      return say(E.CANCELLED, 'Transaction cancelled');
    }
    const done = (await q("UPDATE pay_orders SET status='ok', decided_at=now(), hash=$2, told=true WHERE id=$1 AND status='click' RETURNING id",
      [o.id, 'click:' + String(b.click_trans_id)])).rows[0];
    if (!done) { return say(E.PAID, 'Already paid', { merchant_confirm_id: o.id }); }
    await pay.grant(Number(o.user_id), o.item, 'click#' + o.id);
    log({ id: Number(o.user_id) }, 'click_paid', null, { order: o.id, item: o.item, amount: o.amount, click: String(b.click_trans_id) });
    if (Number(o.user_id) > 0 && pay.paidMessage) { pay.paidMessage(Number(o.user_id), o.item).catch(() => {}); }
    return say(E.OK, 'Success', { merchant_confirm_id: o.id });
  }

  return { on, link, callback, E };
}

/** Click posts application/x-www-form-urlencoded; JSON is accepted too. */
function parseBody(raw, type) {
  const s = raw.toString('utf8');
  if (/json/i.test(type || '') || /^\s*\{/.test(s)) { try { return JSON.parse(s); } catch (e) { return {}; } }
  const out = {};
  for (const [k, v] of new URLSearchParams(s)) { out[k] = v; }
  return out;
}

module.exports = { create, parseBody, E };
