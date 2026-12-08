'use strict';
// Paying with Payme without receipts (Payme Merchant API, developer.help.paycom.uz).
//
// 1. The app asks for a payment link (link): an order row in pay_orders with status 'payme', and the player goes to
//    checkout.paycom.uz/<base64 of m=…;ac.order_id=…;a=…;c=…>.
// 2. Payme calls POST /payme (JSON-RPC 2.0, Basic auth "Paycom:<key>"): CheckPerformTransaction, CreateTransaction,
//    PerformTransaction, CancelTransaction, CheckTransaction, GetStatement. PerformTransaction means the money is ours:
//    the item is granted at once and the player gets the usual bot message.
//
// Payme's own transaction ids, states and times live in payme_tx (one row per Payme transaction).
// Needs PAYME_MERCHANT_ID and PAYME_KEY (the test key while testing on test.paycom.uz) in the environment; the key
// never goes in the repo or a chat. Without them the app keeps the other ways to pay.
const crypto = require('crypto');
const Shop = require('../public/catalog.js');

const TIMEOUT = 12 * 3600 * 1000;   // a created transaction that isn't performed within 12 hours can't be any more
const ERR = {
  AUTH: -32504, METHOD: -32601, PARSE: -32700, AMOUNT: -31001, NO_TX: -31003, CANT_CANCEL: -31007, CANT_DO: -31008, ORDER: -31050
};
const msg = (uz, ru, en) => ({ uz, ru, en });
const MSG = {
  [ERR.AUTH]: msg('Ruxsat yo\'q', 'Недостаточно привилегий', 'Insufficient privileges'),
  [ERR.METHOD]: msg('Metod topilmadi', 'Метод не найден', 'Method not found'),
  [ERR.PARSE]: msg('So\'rov xato', 'Ошибка запроса', 'Bad request'),
  [ERR.AMOUNT]: msg('Summa noto\'g\'ri', 'Неверная сумма', 'Wrong amount'),
  [ERR.NO_TX]: msg('Tranzaksiya topilmadi', 'Транзакция не найдена', 'Transaction not found'),
  [ERR.CANT_CANCEL]: msg('Bekor qilib bo\'lmaydi', 'Невозможно отменить', 'Cannot cancel'),
  [ERR.CANT_DO]: msg('Bajarib bo\'lmaydi', 'Невозможно выполнить операцию', 'Cannot perform'),
  [ERR.ORDER]: msg('Buyurtma topilmadi', 'Заказ не найден', 'Order not found')
};
class RpcError extends Error { constructor(code, data) { super(String(code)); this.code = code; this.data = data; } }

function create({ q, pay, log = () => {}, appUrl = '', env = process.env, now = () => Date.now() }) {
  const cfg = () => ({ merchant: String(env.PAYME_MERCHANT_ID || ''), key: String(env.PAYME_KEY || ''),
    checkout: String(env.PAYME_CHECKOUT || 'https://checkout.paycom.uz') });
  const on = () => { const c = cfg(); return !!(c.merchant && c.key); };

  /** A new order and the Payme page that pays it. */
  async function link(userId, item, returnUrl) {
    if (!on()) { const e = new Error('payme is off'); e.status = 503; throw e; }
    const amount = Shop.parse(String(item || '')) ? pay.priceFor(userId, item) : 0;
    if (!amount) { const e = new Error('bad item'); e.status = 400; throw e; }
    if (await pay.has(userId, item)) { const e = new Error('already yours'); e.status = 409; throw e; }
    let o = (await q("SELECT id FROM pay_orders WHERE user_id=$1 AND item=$2 AND status='payme' AND amount=$3 AND created_at > now() - interval '1 day' ORDER BY id DESC LIMIT 1",
      [userId, item, amount])).rows[0];
    if (!o) { o = (await q("INSERT INTO pay_orders (user_id, item, amount, status) VALUES ($1,$2,$3,'payme') RETURNING id", [userId, item, amount])).rows[0]; }
    const c = cfg();
    const params = `m=${c.merchant};ac.order_id=${o.id};a=${amount * 100}` + (returnUrl || appUrl ? `;c=${returnUrl || appUrl}` : '');
    log({ id: userId }, 'payme_link', null, { item, order: o.id });
    return { order: o.id, url: c.checkout.replace(/\/$/, '') + '/' + Buffer.from(params).toString('base64'), amount };
  }

  function authorized(header) {
    const m = /^Basic\s+(.+)$/i.exec(String(header || ''));
    if (!m) { return false; }
    const got = Buffer.from(Buffer.from(m[1], 'base64').toString('utf8'));
    const want = Buffer.from('Paycom:' + cfg().key);
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  }

  async function orderFor(account, amount) {
    const id = account && /^\d{1,10}$/.test(String(account.order_id)) ? Number(account.order_id) : 0;
    const o = id && (await q('SELECT id, user_id, item, amount, status FROM pay_orders WHERE id=$1', [id])).rows[0];
    if (!o || (o.status !== 'payme' && o.status !== 'ok')) { throw new RpcError(ERR.ORDER, 'order_id'); }
    if (Number(amount) !== Number(o.amount) * 100) { throw new RpcError(ERR.AMOUNT); }
    return o;
  }
  const txOf = async (id) => (await q('SELECT * FROM payme_tx WHERE id=$1', [String(id || '')])).rows[0];
  const view = (t) => ({ create_time: Number(t.create_time), perform_time: Number(t.perform_time || 0), cancel_time: Number(t.cancel_time || 0),
    transaction: String(t.order_id), state: t.state, reason: t.reason === null || t.reason === undefined ? null : t.reason });

  async function cancelTimedOut(t) {
    await q('UPDATE payme_tx SET state=-1, reason=4, cancel_time=$2 WHERE id=$1 AND state=1', [t.id, now()]);
    await q("UPDATE pay_orders SET status='cancel', decided_at=now() WHERE id=$1 AND status='payme'", [t.order_id]);
  }

  const methods = {
    async CheckPerformTransaction(p) {
      const o = await orderFor(p.account, p.amount);
      if (o.status !== 'payme') { throw new RpcError(ERR.CANT_DO); }
      const busy = (await q('SELECT 1 FROM payme_tx WHERE order_id=$1 AND state IN (1,2)', [o.id])).rows[0];
      if (busy) { throw new RpcError(ERR.ORDER - 1, 'order_id'); } // -31051: another payment for this order is in progress
      return { allow: true };
    },
    async CreateTransaction(p) {
      const t = await txOf(p.id);
      if (t) {
        if (t.state !== 1) { throw new RpcError(ERR.CANT_DO); }
        if (now() - Number(t.create_time) > TIMEOUT) { await cancelTimedOut(t); throw new RpcError(ERR.CANT_DO); }
        return { create_time: Number(t.create_time), transaction: String(t.order_id), state: 1 };
      }
      const o = await orderFor(p.account, p.amount);
      if (o.status !== 'payme') { throw new RpcError(ERR.CANT_DO); }
      const busy = (await q('SELECT 1 FROM payme_tx WHERE order_id=$1 AND state IN (1,2)', [o.id])).rows[0];
      if (busy) { throw new RpcError(ERR.ORDER - 1, 'order_id'); }
      const at = now();
      await q('INSERT INTO payme_tx (id, order_id, amount, state, create_time, payme_time) VALUES ($1,$2,$3,1,$4,$5)',
        [String(p.id), o.id, Number(p.amount), at, Number(p.time) || at]);
      return { create_time: at, transaction: String(o.id), state: 1 };
    },
    async PerformTransaction(p) {
      const t = await txOf(p.id);
      if (!t) { throw new RpcError(ERR.NO_TX); }
      if (t.state === 2) { return { transaction: String(t.order_id), perform_time: Number(t.perform_time), state: 2 }; }
      if (t.state !== 1) { throw new RpcError(ERR.CANT_DO); }
      if (now() - Number(t.create_time) > TIMEOUT) { await cancelTimedOut(t); throw new RpcError(ERR.CANT_DO); }
      const at = now();
      const done = (await q('UPDATE payme_tx SET state=2, perform_time=$2 WHERE id=$1 AND state=1 RETURNING order_id', [t.id, at])).rows[0];
      if (!done) { const t2 = await txOf(p.id); return { transaction: String(t2.order_id), perform_time: Number(t2.perform_time), state: t2.state }; }
      const o = (await q("UPDATE pay_orders SET status='ok', decided_at=now(), hash=$2, told=true WHERE id=$1 RETURNING id, user_id, item, amount",
        [t.order_id, 'payme:' + t.id])).rows[0];
      if (o) {
        await pay.grant(Number(o.user_id), o.item, 'payme#' + o.id);
        log({ id: Number(o.user_id) }, 'payme_paid', null, { order: o.id, item: o.item, amount: o.amount, payme: t.id });
        if (Number(o.user_id) > 0 && pay.paidMessage) { pay.paidMessage(Number(o.user_id), o.item).catch(() => {}); }
      }
      return { transaction: String(t.order_id), perform_time: at, state: 2 };
    },
    async CancelTransaction(p) {
      const t = await txOf(p.id);
      if (!t) { throw new RpcError(ERR.NO_TX); }
      if (t.state < 0) { return { transaction: String(t.order_id), cancel_time: Number(t.cancel_time), state: t.state }; }
      const at = now();
      if (t.state === 1) {
        await q('UPDATE payme_tx SET state=-1, reason=$2, cancel_time=$3 WHERE id=$1', [t.id, Number(p.reason) || null, at]);
        await q("UPDATE pay_orders SET status='cancel', decided_at=now() WHERE id=$1 AND status='payme'", [t.order_id]);
        return { transaction: String(t.order_id), cancel_time: at, state: -1 };
      }
      // a refund after the item was given: the item is taken back (digital, nothing was shipped)
      await q('UPDATE payme_tx SET state=-2, reason=$2, cancel_time=$3 WHERE id=$1', [t.id, Number(p.reason) || null, at]);
      const o = (await q("UPDATE pay_orders SET status='refund', decided_at=now() WHERE id=$1 RETURNING user_id, item", [t.order_id])).rows[0];
      if (o) {
        await q('DELETE FROM pay_owned WHERE user_id=$1 AND via=$2', [o.user_id, 'payme#' + t.order_id]);
        log({ id: Number(o.user_id) }, 'payme_refund', null, { order: t.order_id, item: o.item });
      }
      return { transaction: String(t.order_id), cancel_time: at, state: -2 };
    },
    async CheckTransaction(p) {
      const t = await txOf(p.id);
      if (!t) { throw new RpcError(ERR.NO_TX); }
      return view(t);
    },
    async GetStatement(p) {
      const r = await q('SELECT * FROM payme_tx WHERE payme_time BETWEEN $1 AND $2 ORDER BY payme_time', [Number(p.from) || 0, Number(p.to) || 0]);
      return { transactions: r.rows.map((t) => Object.assign({ id: t.id, time: Number(t.payme_time), amount: Number(t.amount),
        account: { order_id: String(t.order_id) } }, view(t))) };
    }
  };

  /** One JSON-RPC call from Payme. Always answered with HTTP 200. */
  async function rpc(body, authHeader) {
    const id = body && body.id !== undefined ? body.id : null;
    const fail = (code, data) => ({ jsonrpc: '2.0', id, error: { code, message: MSG[code] || MSG[ERR.ORDER], data: data || null } });
    if (!on()) { return fail(ERR.AUTH); }
    if (!authorized(authHeader)) { return fail(ERR.AUTH); }
    if (!body || typeof body !== 'object' || !body.method) { return fail(ERR.PARSE); }
    const fn = methods[body.method];
    if (!fn) { return fail(ERR.METHOD, body.method); }
    try { return { jsonrpc: '2.0', id, result: await fn(body.params || {}) }; } catch (e) {
      if (e instanceof RpcError) { return fail(e.code, e.data); }
      console.warn('[payme]', e.message);
      return fail(ERR.CANT_DO);
    }
  }

  return { on, link, rpc, ERR };
}

module.exports = { create, ERR, TIMEOUT };
