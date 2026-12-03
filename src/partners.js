// Paid partner channels: someone pays for subscribers, and Archa sends players to their channel through the same gate
// that asks for the admin's own channel before a tree is made.
//
// Counting is meant to be fair to both sides and checkable by the partner:
//  · the gate opens the partner's channel through an invite link the bot made for Archa ("Archa" in the channel's
//    invite links), so Telegram itself counts the joins and the partner sees the same number in their channel
//  · the bot counts a person only when Telegram reports them joining through that link, only once per person ever, only if
//    they were not in the channel just before, and only if they are an Archa player
//  · leaving is recorded too, so the report shows how many stayed (after a day, after three days) next to how many came
//  · at the agreed number the gate stops sending people there by itself
//
//  · a channel can buy again: when a deal is done (or with "new"), the next deal counts from zero, from that moment;
//    earlier deals stay in the report with their own numbers, and nobody is counted twice across deals
//
// Admin commands in the private chat: /partner (report), /partner @channel 70000 [limit 20000] [new], /partner @channel off
'use strict';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
// Tashkent time, e.g. "2026-12-03 18:05"
const tash = (iso) => new Date(Date.parse(iso) + 5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');

function create(opts) {
  const q = opts.q, tg = opts.tg, botId = () => (typeof opts.botId === 'function' ? opts.botId() : opts.botId);
  const now = opts.now || (() => Date.now());
  const stat = opts.stat || (() => {});
  const admins = opts.admins || new Set();

  let list = []; // { id, chat, title, link, price, limit, on, started, full, from, deals: [{ from, to, price, limit }] }
  const EVER = '1970-01-01T00:00:00Z';
  const fromOf = (p) => p.from || EVER;          // the current deal counts joins from this moment (the first deal: all of them)
  const shownFrom = (p) => p.from || p.started;   // ...and this is the moment shown in reports
  const counted = new Map(); // partner id → joins counted so far (refreshed every minute)
  const memberUntil = new Map(); // "chat|user" → time we trust "is a member" until
  const shown = new Set(); // "chat|user" seen at the gate this run, for the shown count

  const save = () => q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', ['partners', JSON.stringify(list)]);
  async function load() {
    const r = (await q("SELECT value FROM settings WHERE key='partners'")).rows[0];
    if (r) { try { list = JSON.parse(r.value) || []; } catch (e) { list = []; } }
    await recount();
  }
  async function recount() {
    if (!list.length) { return; }
    // joins in the current deal only
    const rows = (await q(`SELECT x.id AS chat_id, (SELECT count(*) FROM channel_joins j WHERE j.chat_id = x.id AND j.joined_at >= x.f)::int AS n
      FROM unnest($1::bigint[], $2::timestamptz[]) AS x(id, f)`, [list.map((p) => p.id), list.map(fromOf)])).rows;
    for (const p of list) { counted.set(p.id, Number((rows.find((r) => Number(r.chat_id) === p.id) || {}).n || 0)); }
    for (const p of list) {
      if (p.on && p.limit && !p.full && counted.get(p.id) >= p.limit) {
        p.full = true; await save();
        for (const a of admins) {
          await tg.call('sendMessage', { chat_id: Number(a), text: `✅ ${p.title}: the agreed ${fmt(p.limit)} subscribers are reached (${fmt(counted.get(p.id))}). The gate no longer sends people there. /partner for the report.` }).catch(() => {});
        }
      }
    }
  }
  const active = () => list.filter((p) => p.on && !p.full);

  /** The next partner channel this person still has to join, or null. Never blocks on Telegram's own trouble. */
  async function gate(userId) {
    for (const p of active()) {
      const key = p.id + '|' + userId;
      if ((memberUntil.get(key) || 0) > now()) { continue; }
      const r = await tg.call('getChatMember', { chat_id: p.id, user_id: userId }).catch(() => ({ ok: false }));
      if (!r.ok) { memberUntil.set(key, now() + 30 * 60000); continue; }
      const st = r.result.status;
      if (['member', 'administrator', 'creator'].includes(st) || (st === 'restricted' && r.result.is_member)) {
        memberUntil.set(key, now() + 30 * 60000); continue;
      }
      if (!shown.has(key)) { shown.add(key); if (shown.size > 500000) { shown.clear(); } stat('pt_show_' + p.id); }
      return { ok: false, channel: p.title, url: p.link };
    }
    return null;
  }

  /** chat_member updates: a join through our link is counted once per person; leaving is noted. */
  async function onChatMember(cm) {
    const p = list.find((x) => x.id === Number(cm.chat.id));
    if (!p) { return false; }
    const user = cm.new_chat_member && cm.new_chat_member.user;
    if (!user || user.is_bot) { return true; }
    const isIn = (m) => m && (['member', 'administrator', 'creator'].includes(m.status) || (m.status === 'restricted' && m.is_member));
    const was = isIn(cm.old_chat_member), is = isIn(cm.new_chat_member);
    if (!was && is) {
      if (!cm.invite_link || cm.invite_link.invite_link !== p.link) { return true; } // came some other way: not ours
      const r = await q(`INSERT INTO channel_joins (chat_id, user_id, joined_at)
                         SELECT $1, $2, to_timestamp($3) WHERE EXISTS (SELECT 1 FROM users WHERE id = $2)
                         ON CONFLICT (chat_id, user_id) DO NOTHING`, [p.id, user.id, cm.date || Math.floor(now() / 1000)]);
      if (r.rowCount) { counted.set(p.id, (counted.get(p.id) || 0) + 1); stat('pt_join_' + p.id); }
    } else if (was && !is) {
      await q('UPDATE channel_joins SET left_at = to_timestamp($3) WHERE chat_id=$1 AND user_id=$2 AND left_at IS NULL', [p.id, user.id, cm.date || Math.floor(now() / 1000)]);
    }
    return true;
  }

  const ZERO = { joined: 0, day: 0, stay: 0, old1: 0, kept1: 0, old3: 0, kept3: 0 };
  // numbers for time windows: [{ key, id, from, to }] (to null = up to now)
  async function counts(wins) {
    if (!wins.length) { return () => ZERO; }
    const rows = (await q(`SELECT x.k AS key,
        count(j.user_id)::int AS joined,
        (count(j.user_id) FILTER (WHERE j.joined_at > now() - interval '24 hours'))::int AS day,
        (count(j.user_id) FILTER (WHERE j.left_at IS NULL))::int AS stay,
        (count(j.user_id) FILTER (WHERE j.joined_at < now() - interval '24 hours'))::int AS old1,
        (count(j.user_id) FILTER (WHERE j.joined_at < now() - interval '24 hours' AND (j.left_at IS NULL OR j.left_at > j.joined_at + interval '24 hours')))::int AS kept1,
        (count(j.user_id) FILTER (WHERE j.joined_at < now() - interval '3 days'))::int AS old3,
        (count(j.user_id) FILTER (WHERE j.joined_at < now() - interval '3 days' AND (j.left_at IS NULL OR j.left_at > j.joined_at + interval '3 days')))::int AS kept3
      FROM unnest($1::text[], $2::bigint[], $3::timestamptz[], $4::timestamptz[]) AS x(k, id, f, t)
      LEFT JOIN channel_joins j ON j.chat_id = x.id AND j.joined_at >= x.f AND (x.t IS NULL OR j.joined_at < x.t)
      GROUP BY x.k`, [wins.map((w) => w.key), wins.map((w) => w.id), wins.map((w) => w.from), wins.map((w) => w.to || null)])).rows;
    return (key) => rows.find((x) => x.key === key) || ZERO;
  }
  // the current deal and the earlier ones of these partners
  const windows = (ps) => ps.flatMap((p) => [{ key: p.id + ':now', id: p.id, from: fromOf(p), to: null },
    ...(p.deals || []).map((d, i) => ({ key: p.id + ':' + i, id: p.id, from: i ? d.from : EVER, to: d.to }))]);
  const pc = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');

  async function report() {
    if (!list.length) { return 'No partner channels yet.\n\n/partner @channel 70000 · add one, paying 70,000 so\'m per 1,000 subscribers\n/partner @channel 70000 limit 20000 · stop at 20,000'; }
    const of = await counts(windows(list));
    const out = ['🤝 <b>Partner channels</b>', ''];
    for (const p of list) {
      const r = of(p.id + ':now'), deals = p.deals || [];
      out.push(`<b>${p.title}</b> ${p.on ? (p.full ? '· done ✅' : '· sending') : '· off'} · ${deals.length ? `deal ${deals.length + 1} since ${tash(shownFrom(p))}` : `since ${tash(shownFrom(p)).slice(0, 10)}`}`,
        `Joined through Archa's link: <b>${fmt(r.joined)}</b>${p.limit ? ` of ${fmt(p.limit)}` : ''} · last 24 h ${fmt(r.day)}`,
        `Still in the channel now: ${fmt(r.stay)} (${pc(r.stay, r.joined)})`,
        `Stayed a day: ${pc(r.kept1, r.old1)} · stayed 3 days: ${pc(r.kept3, r.old3)}`,
        `To pay at ${fmt(p.price)} so'm per 1,000: <b>${fmt(r.joined / 1000 * p.price)} so'm</b>` + (r.stay !== r.joined ? ` (for those still in: ${fmt(r.stay / 1000 * p.price)})` : ''));
      deals.forEach((d, i) => {
        const e = of(p.id + ':' + i);
        out.push(`Deal ${i + 1} (${tash(d.from)} → ${tash(d.to)}): ${fmt(e.joined)}${d.limit ? ` of ${fmt(d.limit)}` : ''} · ${fmt(e.joined / 1000 * d.price)} so'm at ${fmt(d.price)} · still in ${pc(e.stay, e.joined)}`);
      });
      out.push(`They can check it: channel → Manage → Invite links → "Archa", or send /hisobot to the bot.`, '');
    }
    out.push('/partner @channel off · stop sending people there', '/partner @channel 70000 limit 20000 new · start a new deal from zero');
    return out.join('\n');
  }

  /** /partner commands. Returns true when handled. */
  async function command(msg) {
    const m = /^\/partner(?:@\w+)?(?:\s+(.*))?$/s.exec(msg.text || '');
    if (!m) { return false; }
    const say = (text) => tg.call('sendMessage', { chat_id: msg.chat.id, text, parse_mode: 'HTML', disable_web_page_preview: true });
    const arg = (m[1] || '').trim();
    if (!arg) { await say(await report()); return true; }
    const a = /^(@\w{4,}|-100\d+)\s+(off|on|\d[\d\s,]*?)(?:\s+limit\s+(\d[\d\s,]*?))?(?:\s+(new))?$/i.exec(arg);
    if (!a) { await say('Write it like this:\n/partner @channel 70000 · price in so\'m per 1,000 subscribers\n/partner @channel 70000 limit 20000 · stop at 20,000\n/partner @channel 70000 limit 20000 new · a new deal, counted from zero\n/partner @channel off'); return true; }
    const num = (s) => Number(String(s || '').replace(/[\s,]/g, ''));
    const c = await tg.call('getChat', { chat_id: a[1] });
    if (!c.ok) { await say(`I can't see ${a[1]}. Add the bot to the channel as an admin first.`); return true; }
    const id = Number(c.result.id);
    let p = list.find((x) => x.id === id);
    if (/^off$/i.test(a[2])) {
      if (!p) { await say('That channel is not a partner.'); return true; }
      p.on = false; await save(); await say(`${p.title}: off. People are no longer sent there; the count is kept.\n\n` + await report()); return true;
    }
    if (/^on$/i.test(a[2]) && !p) { await say('Give a price: /partner @channel 70000'); return true; }
    const me = await tg.call('getChatMember', { chat_id: id, user_id: botId() });
    if (!me.ok || !['administrator', 'creator'].includes(me.result.status) || (me.result.status === 'administrator' && !me.result.can_invite_users)) {
      await say(`The bot must be an admin of ${c.result.title} with the right to invite users (it makes its own "Archa" invite link there).`); return true;
    }
    const existed = !!p;
    if (!p) {
      const link = await tg.call('createChatInviteLink', { chat_id: id, name: 'Archa' });
      if (!link.ok) { await say('Telegram did not let me make an invite link: ' + (link.description || '')); return true; }
      p = { id, chat: c.result.username ? '@' + c.result.username : String(id), title: c.result.title, link: link.result.invite_link, price: 0, limit: 0, on: true, started: new Date(now()).toISOString(), full: false };
      list.push(p);
    }
    // a new deal: the last one is done and a new number is given, or "new" is written. It counts from zero from now on;
    // the earlier deal is kept with its own price and numbers
    let fresh = false;
    if (existed && (a[4] || (p.full && a[3] !== undefined)) && !/^on$/i.test(a[2])) {
      const at = new Date(now()).toISOString();
      p.deals = (p.deals || []).concat([{ from: shownFrom(p), to: at, price: p.price, limit: p.limit }]);
      p.from = at; fresh = true;
    }
    if (!/^on$/i.test(a[2])) { p.price = num(a[2]); }
    if (a[3] !== undefined) { p.limit = num(a[3]); p.full = false; }
    p.on = true; await save(); await recount();
    const n = (p.deals || []).length;
    await say(`🤝 <b>${p.title}</b> ${fresh ? `· new deal ${n + 1} ✅\nCounting starts from 0 now. People from earlier deals are not counted again.` : 'is a partner ✅'}\nPrice: ${fmt(p.price)} so'm per 1,000 · ${p.limit ? `stop at ${fmt(p.limit)}` : 'no limit'}${fresh ? '' : `\n\nBefore making a tree, people are asked to join it after your own channel, through the bot's link: ${p.link}\nOnly joins through that link count, once per person. Leaving is recorded.`}${!fresh && n ? `\nDeal ${n + 1} so far: ${fmt(counted.get(p.id))}` : ''}\n\n/partner for the report.`);
    return true;
  }

  /** /hisobot from the partner's side: any admin of a partner channel gets their own channel's numbers, live, in Uzbek. */
  async function ownerCommand(msg) {
    if (!/^\/hisobot(?:@\w+)?\s*$/.test(msg.text || '')) { return false; }
    const mine = [];
    for (const p of list) {
      const r = await tg.call('getChatMember', { chat_id: p.id, user_id: msg.from.id }).catch(() => null);
      if (r && r.ok && ['creator', 'administrator'].includes(r.result.status)) { mine.push(p); }
    }
    if (!mine.length) { return false; }
    const of = await counts(windows(mine));
    const out = [];
    for (const p of mine) {
      const r = of(p.id + ':now'), deals = p.deals || [];
      out.push(`📊 <b>${p.title}</b> · Archa orqali`, '');
      if (deals.length) { out.push(`${deals.length + 1}-kelishuv, ${tash(shownFrom(p))} dan:`); }
      out.push(`Qo'shildi: <b>${fmt(r.joined)}</b> ta${p.limit ? ` (kelishuv: ${fmt(p.limit)})` : ''}`,
        `Oxirgi 24 soatda: ${fmt(r.day)} ta`,
        `Hozir kanalda qolganlar: ${fmt(r.stay)} ta (${pc(r.stay, r.joined)})`,
        `1 kundan keyin qolganlar: ${pc(r.kept1, r.old1)} · 3 kundan keyin: ${pc(r.kept3, r.old3)}`,
        `Hisob: ${fmt(r.joined / 1000 * p.price)} so'm (1 000 tasiga ${fmt(p.price)} so'm)`,
        p.on ? (p.full ? 'Kelishilgan son to\'ldi ✅' : 'Odam yuborilyapti 🟢') : 'Hozircha to\'xtatilgan ⏸');
      deals.forEach((d, i) => {
        const e = of(p.id + ':' + i);
        out.push('', `${i + 1}-kelishuv (${tash(d.from)} – ${tash(d.to)}): ${fmt(e.joined)} ta${d.limit ? ` (kelishuv: ${fmt(d.limit)})` : ''} · ${fmt(e.joined / 1000 * d.price)} so'm · qolganlar ${pc(e.stay, e.joined)}`);
      });
      out.push('', `Har bir odam faqat "Archa" havolasi orqali kirganda va faqat bir marta sanaladi. Telegramda ham tekshirsangiz bo'ladi: kanal → Boshqarish → Taklif havolalari → "Archa".`, '');
    }
    out.push('Yangilash uchun yana /hisobot yuboring.');
    await tg.call('sendMessage', { chat_id: msg.chat.id, text: out.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true });
    return true;
  }

  return { load, recount, gate, onChatMember, command, ownerCommand, report, active: () => active().length > 0, _list: () => list };
}

module.exports = { create };
