// Milestone players (3,000,000 as of 6 Dec; it ran for the first million and the two million too): a countdown in the app over the last
// 10,000, and a one-time show for everyone who was here before the moment (public/app.js draws both). There is no
// switch: it runs by the numbers and stays for two days.
//
//  · the count is the live one (the last full count plus the players this server created since), so the moment is seen
//    within the same second, not at the next count a minute later
//  · the Nth player is whoever's arrival made the count reach the number. If a full recount jumped over it (or the
//    server was deployed after it), the player is looked up by the time people joined, and the moment is their arrival
//  · that player gets a crown on their tree for good, a message from the bot, and the admins are told who it is
//  · bumping to the next milestone (server.js's MILLION_N): change the number, then clear m2_at/m2_who/m2_off in
//    settings (and m2_landing back to 'auto' if the big tree was turned off) so it arms fresh for the new target

const TEXT = (big) => ({
  uz: { who: `👑 sen Archa'ning ${big}-o'yinchisi bo'lding!\n\nrostdan ham, aynan sen. archangda endi toj bor, do'stlaringga ko'rsat ;)`, btn: '🎄 Archani ochish' },
  ru: { who: `👑 ты стал ${big}-м игроком Archa!\n\nправда, именно ты. на твоей ёлке теперь корона, покажи друзьям ;)`, btn: '🎄 Открыть Archa' },
  en: { who: `👑 you are player number ${big} of Archa!\n\nreally, exactly you. your tree has a crown now, show your friends ;)`, btn: '🎄 Open Archa' }
});
const PARTY = '5046509860389126442'; // Telegram's own 🎉 effect on a private message

function create(opts) {
  const { q, tg, admins, live, pace, appUrl } = opts;
  const N = opts.n || 3000000, NEAR = opts.near || 10000, FAR = opts.far || 100000, STAYS = opts.stays || 48 * 3600 * 1000;
  const now = opts.now || (() => Date.now());
  const st = { at: 0, who: 0, busy: false, off: false }; // off: the admin ended the show early (/m2 off)
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

  async function load() {
    for (const r of (await q("SELECT key, value FROM settings WHERE key IN ('m2_at', 'm2_who', 'm2_off')")).rows) {
      if (r.key === 'm2_at') { st.at = Number(r.value) || 0; } else if (r.key === 'm2_off') { st.off = r.value === '1'; } else { st.who = Number(r.value) || 0; }
    }
  }
  const near = () => !st.at && live() >= N - NEAR;
  const on = () => !st.off && (st.at ? now() - st.at < STAYS : live() >= N - FAR);
  /** /m2 off · /m2 on: end the show for everyone now (or bring it back while its two days last). */
  async function setOff(off) {
    st.off = !!off;
    await q("INSERT INTO settings (key, value) VALUES ('m2_off', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [off ? '1' : '0']);
  }

  /** After every new player: `id` is the player just created. */
  function hit(id) { if (!st.at && !st.busy && live() >= N) { reached(live() === N ? Number(id) : 0).catch((e) => console.warn('[m2]', e.message)); } }
  /** After every count. */
  function check() { if (!st.at && !st.busy && live() >= N) { reached(0).catch((e) => console.warn('[m2]', e.message)); } }

  async function reached(who) {
    st.busy = true;
    let at = now(), row = null;
    try {
      if (!who) {
        // the count went past the number without us seeing the arrival itself: the 2,000,000th by the time people joined
        const over = Math.max(0, live() - N);
        row = (await q('SELECT id, first_name, username, lang, created_at FROM users ORDER BY created_at DESC, id DESC OFFSET $1 LIMIT 1', [over])).rows[0] || null;
        if (row) { who = Number(row.id); at = Math.min(at, new Date(row.created_at).getTime() || at); }
      } else {
        row = (await q('SELECT id, first_name, username, lang, created_at FROM users WHERE id=$1', [who])).rows[0] || null;
      }
    } catch (e) { console.warn('[m2] who:', e.message); }
    st.at = at; st.who = who || 0; st.busy = false;
    if (opts.onReached) { try { opts.onReached(); } catch (e) { /* not ours to fail on */ } }
    console.log('[m2] reached at', new Date(at).toISOString(), 'player', who || 'unknown');
    await q("INSERT INTO settings (key, value) VALUES ('m2_at', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [String(st.at)]).catch((e) => console.warn('[m2]', e.message));
    if (st.who) { await q("INSERT INTO settings (key, value) VALUES ('m2_who', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [String(st.who)]).catch((e) => console.warn('[m2]', e.message)); }
    const when = new Date(at + 5 * 3600000).toISOString().slice(11, 16);
    const name = row ? String(row.first_name || '').slice(0, 40) + (row.username ? ` (@${row.username})` : '') : 'not found';
    for (const a of admins) {
      tg.call('sendMessage', { chat_id: Number(a), text: `🎉 ${fmt(N)} players! Reached at ${when} Tashkent time.\n\nThe ${fmt(N)}th player: ${name}${st.who ? ` · ${st.who > 0 ? 'Telegram, id ' + st.who : 'on the website'}` : ''}\n`
        + (st.who > 0 ? 'They have a crown on their tree and got a message from the bot.' : st.who ? 'They have a crown on their tree (no Telegram chat to message).' : '')
        + '\n\nEveryone who was here before this moment sees the show once when they open the app, for two days. /m2 shows it again.' }).catch(() => {});
    }
    if (st.who > 0) {
      const texts = TEXT(String(N).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')); // "3 000 000", as the app writes it (fmt's commas are for the admins)
      const t = texts[row && texts[row.lang] ? row.lang : 'uz'];
      const body = { chat_id: st.who, text: t.who, reply_markup: { inline_keyboard: [[{ text: t.btn, web_app: { url: `${appUrl()}/` } }]] } };
      // with Telegram's confetti if it takes it, plainly if not. Someone who never started the bot can't be messaged: the app tells them
      const r = await tg.call('sendMessage', Object.assign({ message_effect_id: PARTY }, body)).catch(() => null);
      if (!r || !r.ok) { await tg.call('sendMessage', body).catch(() => {}); }
    }
  }

  /** For everyone: the number, where the count is, how fast it grows, the moment. Nothing while the number is far. */
  function pub() {
    if (!on()) { return undefined; }
    const p = pace();
    return { n: N, near: NEAR, u: st.at ? undefined : live(), r: st.at ? undefined : (p || undefined), at: st.at || undefined };
  }
  /** For one person: also whether they were here before the moment (the show is theirs) and whether they are the one. */
  function forMe(id, createdAt) {
    const p = pub(); if (!p) { return undefined; }
    if (st.at) {
      p.who = (st.who && Number(id) === st.who) || undefined;
      p.in = !!p.who || (!!createdAt && new Date(createdAt).getTime() <= st.at + 5000);
    } else if (createdAt && now() - new Date(createdAt).getTime() < 120000) {
      p.new = true; // just joined: they may turn out to be the one, so their app asks again at the moment
    }
    return p;
  }
  const isWho = (id) => !!st.who && Number(id) === st.who;
  function status() {
    const u = live();
    if (st.off) { return `The show is OFF: nobody sees the ${fmt(N)} screen. /m2 on brings it back.`; }
    return st.at ? `🎉 ${fmt(N)} was reached at ${new Date(st.at + 5 * 3600000).toISOString().slice(0, 16).replace('T', ' ')} Tashkent time.${st.who ? ` The ${fmt(N)}th player: id ${st.who}.` : ''} The show ${now() - st.at < STAYS ? 'plays once for everyone who was here before it, until two days have passed' : 'is over (two days have passed)'}.`
      : `Players now: ${fmt(u)} · ${fmt(Math.max(0, N - u))} to go. The countdown shows in the app over the last ${fmt(NEAR)}.`;
  }
  return { load, hit, check, pub, forMe, isWho, near, status, setOff, _state: st };
}

module.exports = { create, TEXT };
