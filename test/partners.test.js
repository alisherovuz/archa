// Paid partner channels against a pretend database and a pretend Telegram: node test/partners.test.js
'use strict';
const assert = require('assert');
const { create } = require('../src/partners.js');

const CH = -1001234567890;
function world() {
  const w = { t: Date.parse('2026-12-03T00:00:00Z'), settings: new Map(), joins: new Map(), users: new Set([1, 2, 3, 4, 5, 6]), members: new Set(), botAdmin: false, canInvite: true,
    calls: [], stats: {}, tgDown: false, gone: new Set(), flood: 0, editFails: false, slept: 0 };
  w.q = async (sql, p) => {
    const s = sql.replace(/\s+/g, ' ');
    if (/FROM settings/.test(s)) { return { rows: w.settings.has('partners') ? [{ value: w.settings.get('partners') }] : [] }; }
    if (/INTO settings/.test(s)) { w.settings.set(p[0], p[1]); return { rows: [] }; }
    if (/INSERT INTO channel_joins/.test(s)) {
      const key = p[0] + '|' + p[1];
      if (!w.users.has(p[1]) || w.joins.has(key)) { return { rowCount: 0, rows: [] }; }
      w.joins.set(key, { chat: p[0], user: p[1], joined: p[2] * 1000, left: null, pending: /TRUE WHERE EXISTS/.test(s) }); return { rowCount: 1, rows: [] };
    }
    if (/SELECT 1 FROM channel_joins WHERE chat_id=\$1 AND user_id=\$2/.test(s)) { return { rows: w.joins.has(p[0] + '|' + p[1]) ? [{}] : [] }; }
    if (/UPDATE channel_joins SET pending=FALSE WHERE chat_id=\$1 AND user_id=\$2/.test(s)) { const j = w.joins.get(p[0] + '|' + p[1]); if (j) { j.pending = false; } return { rows: [] }; }
    if (/UPDATE channel_joins SET pending=FALSE WHERE chat_id=\$1 AND user_id = ANY/.test(s)) { for (const u of p[1]) { const j = w.joins.get(p[0] + '|' + u); if (j) { j.pending = false; } } return { rows: [] }; }
    if (/SELECT user_id FROM channel_joins WHERE chat_id=\$1 AND pending/.test(s)) { return { rows: [...w.joins.values()].filter((j) => j.chat === p[0] && j.pending).slice(0, 200).map((j) => ({ user_id: j.user })) }; }
    if (/count\(\*\)::int AS n FROM channel_joins WHERE chat_id=\$1 AND pending/.test(s)) { return { rows: [{ n: [...w.joins.values()].filter((j) => j.chat === p[0] && j.pending).length }] }; }
    if (/UPDATE channel_joins SET left_at/.test(s)) { const j = w.joins.get(p[0] + '|' + p[1]); if (j && !j.left) { j.left = p[2] * 1000; } return { rows: [] }; }
    if (/kept3/.test(s)) {
      const day = 86400000, rows = [];
      p[0].forEach((key, i) => {
        const id = p[1][i], f = Date.parse(p[2][i]), t = p[3][i] ? Date.parse(p[3][i]) : Infinity;
        const r = { key, joined: 0, day: 0, stay: 0, old1: 0, kept1: 0, old3: 0, kept3: 0, pend: 0 };
        for (const j of w.joins.values()) {
          if (j.chat !== id || j.joined < f || j.joined >= t) { continue; }
          r.joined++; if (j.joined > w.t - day) { r.day++; } if (!j.left) { r.stay++; } if (j.pending) { r.pend++; }
          if (j.joined < w.t - day) { r.old1++; if (!j.left || j.left > j.joined + day) { r.kept1++; } }
          if (j.joined < w.t - 3 * day) { r.old3++; if (!j.left || j.left > j.joined + 3 * day) { r.kept3++; } }
        }
        rows.push(r);
      });
      return { rows };
    }
    if (/AS n FROM unnest/.test(s)) {
      return { rows: p[0].map((id, i) => ({ chat_id: id, n: [...w.joins.values()].filter((j) => j.chat === id && j.joined >= Date.parse(p[1][i])).length })) };
    }
    throw new Error('unexpected query: ' + s);
  };
  w.tg = { call: async (method, body) => {
    w.calls.push({ method, body });
    if (method === 'getChat') { return body.chat_id === '@partner' || String(body.chat_id) === String(CH) ? { ok: true, result: { id: CH, title: 'Partner Kanal', username: 'partner' } } : { ok: false }; }
    if (method === 'getChatMember') {
      if (body.user_id === 999) { return w.botAdmin ? { ok: true, result: { status: 'administrator', can_invite_users: w.canInvite } } : { ok: true, result: { status: 'left' } }; }
      if (w.tgDown) { return { ok: false, description: 'Bad Request: PARTICIPANT_ID_INVALID' }; }
      return { ok: true, result: { status: w.members.has(body.user_id) ? 'member' : 'left' } };
    }
    if (method === 'createChatInviteLink') { return { ok: true, result: { invite_link: 'https://t.me/+ArchaLink', name: body.name } }; }
    if (method === 'editChatInviteLink') { return w.editFails ? { ok: false, description: 'Bad Request: INVITE_HASH_EXPIRED' } : { ok: true, result: { invite_link: body.invite_link } }; }
    if (method === 'approveChatJoinRequest') {
      if (w.flood) { w.flood--; return { ok: false, error_code: 429, parameters: { retry_after: 2 } }; }
      if (w.gone.has(body.user_id)) { return { ok: false, error_code: 400, description: 'Bad Request: HIDE_REQUESTER_MISSING' }; }
      w.members.add(body.user_id); return { ok: true, result: true };
    }
    return { ok: true, result: {} };
  } };
  w.boot = async () => { w.p = create({ q: w.q, tg: w.tg, botId: 999, now: () => w.t, sleep: async (ms) => { w.slept += ms; w.t += ms; }, stat: (k) => { w.stats[k] = (w.stats[k] || 0) + 1; }, admins: new Set(['1']) }); await w.p.load(); return w.p; };
  w.say = async (text) => { await w.p.command({ chat: { id: 1 }, from: { id: 1 }, text }); return w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 1).pop().body.text; };
  // Telegram's chat_member update: someone went from `from` to `to`, through `link`
  w.member = (user, from, to, link) => w.p.onChatMember({ chat: { id: CH }, date: Math.floor(w.t / 1000), from: { id: user },
    old_chat_member: { status: from, user: { id: user } }, new_chat_member: { status: to, user: { id: user } }, invite_link: link ? { invite_link: link } : undefined });
  // Telegram's chat_join_request update: someone asked to join through `link`
  w.request = (user, link) => w.p.onJoinRequest({ chat: { id: CH }, date: Math.floor(w.t / 1000), from: { id: user }, user_chat_id: user, invite_link: link ? { invite_link: link } : undefined });
  // a message to the bot from an admin of the partner channel (not an Archa admin)
  w.owner = async (text) => {
    const call = w.tg.call;
    w.tg.call = async (m, b) => (m === 'getChatMember' && b.user_id === 4242 ? { ok: true, result: { status: 'creator' } } : call(m, b));
    const handled = await w.p.ownerCommand({ chat: { id: 4242 }, from: { id: 4242 }, text });
    w.tg.call = call;
    return { handled, texts: w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 4242).map((c) => c.body.text) };
  };
  return w;
}
const OURS = 'https://t.me/+ArchaLink';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('adding a partner: refused until the bot is an admin who can invite, then it makes its own "Archa" invite link', async () => {
  const w = world(); await w.boot();
  assert(/must be an admin/.test(await w.say('/partner @partner 70000 limit 20000')));
  w.botAdmin = true; w.canInvite = false;
  assert(/right to invite users/.test(await w.say('/partner @partner 70000')));
  w.canInvite = true;
  const ok = await w.say('/partner @partner 70 000 limit 20,000');
  assert(/Partner Kanal<\/b> is a partner/.test(ok) && /70,000 so'm per 1,000/.test(ok) && /stop at 20,000/.test(ok), ok);
  assert.strictEqual(w.calls.filter((c) => c.method === 'createChatInviteLink').length, 1);
  assert.strictEqual(w.calls.find((c) => c.method === 'createChatInviteLink').body.name, 'Archa');
  const saved = JSON.parse(w.settings.get('partners'))[0];
  assert.deepStrictEqual([saved.id, saved.price, saved.limit, saved.link, saved.on], [CH, 70000, 20000, OURS, true]);
  assert(w.p.active());
  // changing the price keeps the same link
  await w.say('/partner @partner 90000'); assert.strictEqual(w.calls.filter((c) => c.method === 'createChatInviteLink').length, 1);
  assert.strictEqual(JSON.parse(w.settings.get('partners'))[0].price, 90000);
});

test('the gate: asks for the partner channel through our link, lets members through, and never blocks on Telegram trouble', async () => {
  const w = world(); w.botAdmin = true; await w.boot(); await w.say('/partner @partner 70000');
  assert.deepStrictEqual(await w.p.gate(1), { ok: false, channel: 'Partner Kanal', url: OURS });
  w.members.add(2); assert.strictEqual(await w.p.gate(2), null, 'already a member: through');
  w.tgDown = true; assert.strictEqual(await w.p.gate(3), null, 'Telegram cannot tell: through');
  assert.strictEqual(w.stats['pt_show_' + CH], 1, 'shown counted once per person');
  await w.p.gate(1); assert.strictEqual(w.stats['pt_show_' + CH], 1);
});

test('counting is fair: only joins through our link, once per person, only Archa players, only people who were not in already', async () => {
  const w = world(); w.botAdmin = true; await w.boot(); await w.say('/partner @partner 70000');
  await w.member(1, 'left', 'member', OURS);
  await w.member(2, 'left', 'member', 'https://t.me/+SomeoneElse');   // another link: not ours
  await w.member(3, 'left', 'member');                               // found the channel by name: not ours
  await w.member(777, 'left', 'member', OURS);                       // our link, but never played Archa (link passed around)
  await w.member(4, 'member', 'administrator', OURS);                // already in, only promoted
  await w.member(1, 'member', 'left'); await w.member(1, 'left', 'member', OURS); // left and came back: still one
  assert.deepStrictEqual([...w.joins.keys()], [CH + '|1']);
  assert.strictEqual(w.stats['pt_join_' + CH], 1);
  assert.strictEqual(w.joins.get(CH + '|1').left !== null, true, 'the leave is remembered (the first one)');
  assert.strictEqual(await w.p.onChatMember({ chat: { id: -100555 }, new_chat_member: { status: 'member', user: { id: 5 } }, old_chat_member: { status: 'left' } }), false, 'other chats are ignored');
});

test('the report: joined, still in, stayed a day and three days, and what is owed', async () => {
  const w = world(); w.botAdmin = true; await w.boot(); await w.say('/partner @partner 70000 limit 1000');
  const day = 86400000, start = w.t;
  w.t = start - 5 * day; for (const u of [1, 2, 3, 4]) { await w.member(u, 'left', 'member', OURS); }   // four, five days ago
  w.t = start - 5 * day + 3600000; await w.member(4, 'member', 'left');                            // one left within the hour
  w.t = start - 5 * day + 2 * day; await w.member(3, 'member', 'left');                            // one left on day two
  w.t = start - 3600000; for (const u of [5, 6]) { await w.member(u, 'left', 'member', OURS); }    // two in the last hour
  w.t = start;
  const r = await w.say('/partner');
  assert(/Joined through Archa's link: <b>6<\/b> of 1,000 · last 24 h 2/.test(r), r);
  assert(/Still in the channel now: 4 \(67%\)/.test(r), r);
  assert(/Stayed a day: 75% · stayed 3 days: 50%/.test(r), r);
  assert(/To pay at 70,000 so'm per 1,000: <b>420 so'm<\/b> \(for those still in: 280\)/.test(r), r);
  assert(/Invite links → "Archa"/.test(r));
});

test('a second deal: after the first is done, a new limit counts from zero; the first deal stays in the report', async () => {
  const w = world(); w.botAdmin = true; w.users = new Set([1, 2, 3, 4, 5, 6, 7, 8]); await w.boot();
  await w.say('/partner @partner 70000 limit 3');
  for (const u of [1, 2, 3]) { w.t += 60000; await w.member(u, 'left', 'member', OURS); }
  await w.p.recount(); assert(!w.p.active(), 'deal 1 done');
  w.t += 3600000;
  const ok = await w.say('/partner @partner 80000 limit 20000');
  assert(/new deal 2/.test(ok) && /Counting starts from 0/.test(ok) && /80,000 so'm per 1,000/.test(ok), ok);
  assert(w.p.active(), 'sending again');
  w.t += 60000; await w.member(4, 'left', 'member', OURS); await w.member(5, 'left', 'member', OURS);
  w.t += 60000; await w.member(2, 'member', 'left'); await w.member(2, 'left', 'member', OURS); // rejoined: never counted twice
  const r = await w.say('/partner');
  assert(/deal 2 since/.test(r) && /Joined through Archa's link: <b>2<\/b> of 20,000/.test(r), r);
  assert(/To pay at 80,000 so'm per 1,000: <b>160 so'm<\/b>/.test(r), r);
  assert(/Deal 1 \(.+\): 3 of 3 · 210 so'm at 70,000 · still in 67%/.test(r), r);
  // changing the price in the middle of a deal is not a new deal
  await w.say('/partner @partner 90000 limit 20000');
  assert.strictEqual(JSON.parse(w.settings.get('partners'))[0].deals.length, 1);
  // "new" starts one by hand even when the deal is not done
  const n = await w.say('/partner @partner 90000 limit 5000 new'); assert(/new deal 3/.test(n), n);
  const tgCall = w.tg.call;
  w.tg.call = async (m, b) => (m === 'getChatMember' && b.user_id === 4242 ? { ok: true, result: { status: 'creator' } } : tgCall(m, b));
  assert.strictEqual(await w.p.ownerCommand({ chat: { id: 4242 }, from: { id: 4242 }, text: '/hisobot' }), true);
  const h = w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 4242).pop().body.text;
  assert(/3-kelishuv/.test(h) && /1-kelishuv .*: 3 ta \(kelishuv: 3\)/.test(h) && /2-kelishuv .*: 2 ta/.test(h), h);
});

test('a channel that collects requests: a real request counts and opens the gate at once, nothing is accepted until the owner says so', async () => {
  const w = world(); w.botAdmin = true; w.users = new Set([1, 2, 3, 4, 5, 6, 7]); await w.boot();
  const ok = await w.say('/partner @partner 70000 limit 20000 request');
  assert(/send a join request/.test(ok) && /does not accept requests/.test(ok) && /\/qabul/.test(ok), ok);
  assert.strictEqual(w.calls.find((c) => c.method === 'createChatInviteLink').body.creates_join_request, true);
  // at the gate: told to send a request; tapping "done" without one does not get through
  assert.deepStrictEqual(await w.p.gate(2), { ok: false, channel: 'Partner Kanal', url: OURS, req: true });
  // a request through some other link, or from someone who is not a player, is not ours
  await w.request(2, 'https://t.me/+Other'); await w.request(99, OURS);
  assert.strictEqual(w.joins.size, 0); assert.strictEqual((await w.p.gate(2)).ok, false);
  // the real thing: Telegram reports the request, the person is counted and goes on, and nobody was accepted
  await w.request(2, OURS); await w.request(3, OURS); await w.request(2, OURS);
  assert.strictEqual(w.joins.size, 2, 'once per person'); assert.strictEqual(await w.p.gate(2), null); assert.strictEqual(await w.p.gate(3), null);
  assert(!w.calls.some((c) => c.method === 'approveChatJoinRequest'), 'the bot never accepts by itself');
  assert.strictEqual(w.stats['pt_join_' + CH], 2);
  // after a restart the gate still knows who sent a request
  await w.boot(); assert.strictEqual(await w.p.gate(3), null); assert.strictEqual((await w.p.gate(4)).req, true);
  // the owner accepts one in Telegram: it is no longer waiting, and is not counted twice
  w.members.add(3); await w.member(3, 'left', 'member', OURS);
  const r = await w.say('/partner');
  assert(/Requests sent through Archa's link: <b>2<\/b> of 20,000/.test(r) && /Waiting to be accepted: 1 · accepted: 1/.test(r) && /To pay at 70,000 so'm per 1,000: <b>140 so'm<\/b>/.test(r), r);
  const h = await w.owner('/hisobot');
  assert(h.handled && /So'rov yubordi: <b>2<\/b> ta \(kelishuv: 20,000\)/.test(h.texts.pop()) , 'the owner sees requests');
});

test('/qabul: the owner accepts every waiting request in one go, through slow-downs, and requests that are gone are dropped', async () => {
  const w = world(); w.botAdmin = true; w.users = new Set(Array.from({ length: 40 }, (_, i) => i + 1)); await w.boot();
  await w.say('/partner @partner 70000 request');
  for (let u = 2; u <= 26; u++) { await w.request(u, OURS); }
  w.gone = new Set([5, 6]); w.flood = 3;
  const start = await w.owner('/qabul');
  assert(start.handled && /25 ta so'rov qabul qilinyapti/.test(start.texts.pop()));
  for (let i = 0; i < 200 && !/qabul qilindi\./.test((w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 4242).pop() || { body: { text: '' } }).body.text); i++) { await new Promise((r) => setImmediate(r)); }
  const done = w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 4242).pop().body.text;
  assert(/23 ta so'rov qabul qilindi\. 2 tasi allaqachon yo'q edi/.test(done), done);
  assert.strictEqual([...w.joins.values()].filter((j) => j.pending).length, 0); assert(w.members.has(26) && !w.members.has(5));
  assert(w.slept >= 2500, 'waited when Telegram said to slow down');
  assert.strictEqual(w.joins.size, 25, 'accepted or gone, they stay counted as requests');
  const none = await w.owner('/qabul'); assert(/kutayotgan so'rov yo'q/.test(none.texts.pop()));
  // someone who is not an admin of the channel gets nothing from /qabul
  assert.strictEqual(await w.p.ownerCommand({ chat: { id: 7 }, from: { id: 7 }, text: '/qabul' }), false);
});

test('an existing partner switches to requests and back on the same link; a channel without requests has nothing to accept', async () => {
  const w = world(); w.botAdmin = true; await w.boot();
  await w.say('/partner @partner 70000 limit 100');
  assert.strictEqual((await w.p.gate(2)).req, undefined);
  assert(/so'rov yig'ish rejimida emas/.test((await w.owner('/qabul')).texts.pop()));
  const on = await w.say('/partner @partner 70000 limit 100 request');
  const ed = w.calls.filter((c) => c.method === 'editChatInviteLink').pop();
  assert(ed.body.invite_link === OURS && ed.body.creates_join_request === true); assert.strictEqual((await w.p.gate(2)).req, true);
  assert.strictEqual(JSON.parse(w.settings.get('partners'))[0].deals, undefined, 'not a new deal'); assert(/is a partner/.test(on));
  await w.say('/partner @partner 70000 limit 100 direct');
  assert.strictEqual(w.calls.filter((c) => c.method === 'editChatInviteLink').pop().body.creates_join_request, false); assert.strictEqual((await w.p.gate(2)).req, undefined);
});

test('at the agreed number the gate stops sending people there and the admin is told; /partner off stops it too', async () => {
  const w = world(); w.botAdmin = true; await w.boot(); await w.say('/partner @partner 70000 limit 2');
  await w.member(1, 'left', 'member', OURS); await w.member(2, 'left', 'member', OURS);
  await w.p.recount();
  assert.strictEqual(await w.p.gate(3), null, 'full: nobody else is sent');
  assert(!w.p.active());
  assert(w.calls.some((c) => c.method === 'sendMessage' && /agreed 2 subscribers are reached/.test(c.body.text)));
  await w.member(3, 'left', 'member', OURS); assert.strictEqual(w.joins.size, 3, 'someone who still had the link is counted, honestly');
  const w2 = world(); w2.botAdmin = true; await w2.boot(); await w2.say('/partner @partner 70000');
  await w2.say('/partner @partner off'); assert.strictEqual(await w2.p.gate(1), null); assert(!w2.p.active());
  await w2.say('/partner @partner on'); assert(w2.p.active(), 'and back on with the same price');
  assert.strictEqual(JSON.parse(w2.settings.get('partners'))[0].price, 70000);
});

test('/hisobot: the partner channel admins see their numbers in Uzbek; anyone else gets nothing', async () => {
  const w = world(); w.botAdmin = true; await w.boot(); await w.say('/partner @partner 70000 limit 20000');
  await w.member(1, 'left', 'member', OURS); await w.member(2, 'left', 'member', OURS); await w.member(2, 'member', 'left');
  const tgCall = w.tg.call;
  w.tg.call = async (m, b) => (m === 'getChatMember' && b.user_id === 4242 ? { ok: true, result: { status: 'creator' } } : tgCall(m, b));
  assert.strictEqual(await w.p.ownerCommand({ chat: { id: 4242 }, from: { id: 4242 }, text: '/hisobot' }), true);
  const r = w.calls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === 4242).pop().body.text;
  assert(/Qo'shildi: <b>2<\/b> ta \(kelishuv: 20,000\)/.test(r) && /qolganlar: 1 ta \(50%\)/.test(r) && /Hisob: 140 so'm/.test(r) && /Odam yuborilyapti/.test(r), r);
  assert.strictEqual(await w.p.ownerCommand({ chat: { id: 5 }, from: { id: 5 }, text: '/hisobot' }), false, 'not an admin there');
});

test('a private channel (no @name) is added by its id, and people are sent through the bot\'s own link', async () => {
  const w = world(); w.botAdmin = true; await w.boot();
  const ok = await w.say('/partner ' + CH + ' 70000 limit 5000');
  assert(/Partner Kanal<\/b> is a partner/.test(ok), ok);
  assert.deepStrictEqual(await w.p.gate(1), { ok: false, channel: 'Partner Kanal', url: OURS });
  await w.member(1, 'left', 'member', OURS); assert.strictEqual(w.joins.size, 1);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('  ok  ' + name); } catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.stack || e).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(failed ? `\n${failed} of ${tests.length} failed` : `\nall ${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
