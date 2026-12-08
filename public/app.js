// Archa Mini App: home → decorate (10 questions) → share; friend: invite → 10 guesses → bauble on the tree → wish.
(function () {
  var TG = window.Telegram && window.Telegram.WebApp;
  var tg = TG && TG.initData ? TG : null;
  var t = I18N.t, S = ArchaSound;
  var app = document.getElementById('app');
  var me = null, current = null, tree = null, cardCache = {}, viewCode = ''; // viewCode: the tree on screen

  // Answers the page's head asked for while this script was downloading (public/index.html): each is used once and only
  // in the first half minute; if it failed, hung or came back with an error, the app simply asks again the usual way.
  var EARLY = window.ARCHA_EARLY || null;
  function early(key, match) {
    var E = EARLY, v = E && E[key];
    if (!v || !window.performance || performance.now() > 30000) { return null; }
    if (key === 'me' && E.start !== (match || null)) { return null; }
    if (key === 'tree') { if (v.code !== match) { return null; } v = v.r; }
    E[key] = null;
    return v;
  }
  function viaEarly(p, again) {
    if (!p) { return again(); }
    var hung = new Promise(function (res) { setTimeout(function () { res(null); }, 12000); });
    return Promise.race([p, hung]).then(function (r) {
      if (!r || !r.ok) { return again(); }
      return r.json().then(null, function () { return again(); });
    }, function () { return again(); });
  }
  /** The tree to ask for early on the next visit (the head of public/index.html reads it). */
  function rememberTree(code) {
    try { if (code) { localStorage.setItem('archa_tree', code); } else { localStorage.removeItem('archa_tree'); } } catch (e) {}
  }

  // ── API ────────────────────────────────────────────────────────────────────
  function http(method, url, body, tries) {
    var h = { 'content-type': 'application/json' };
    if (tg) { h['x-init-data'] = tg.initData; }
    else {
      var dev = new URLSearchParams(location.search).get('dev');
      if (dev) { h['x-dev-user'] = encodeURIComponent(JSON.stringify({ id: Number(dev), first_name: new URLSearchParams(location.search).get('name') || ('Dev' + dev), language_code: new URLSearchParams(location.search).get('lang') || 'uz' })); }
    }
    // When the server is briefly busy (503), the hosting's front door is down (502/504) or the network drops,
    // wait and try again by itself, for up to ~2 minutes, with a small "connecting…" note, instead of showing an error.
    // Reads (and opening the app) also give up on a hung connection after 12 s and try again.
    var waits = [1200, 2500, 4000, 6000, 8000, 10000, 15000, 20000, 25000, 30000], noted = false;
    if (tries != null) { waits = waits.slice(0, tries); }
    var limit = method === 'GET' || url === '/api/me' ? 12000 : 0;
    function attempt(n) {
      var ctl = limit && window.AbortController ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { ctl.abort(); }, limit) : null;
      return fetch(url, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined }).then(function (r) {
        if (timer) { clearTimeout(timer); timer = null; } // the answer started: a slow body is not a hung connection
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.error || 'error'); e.status = r.status; throw e; }
          return j;
        });
      }, function (netErr) { var e = new Error('network'); e.status = 0; e.network = true; throw e; })
        .then(function (j) { if (timer) { clearTimeout(timer); } return j; }, function (e) {
          if (timer) { clearTimeout(timer); }
          if (e && e.name === 'AbortError') { e = new Error('network'); e.status = 0; e.network = true; }
          var again = (e.status === 503 || e.status === 502 || e.status === 504 || e.network || (e.status === 500 && method === 'GET')) && n < waits.length;
          if (!again) { throw e; }
          if (!noted && typeof toast === 'function' && window.I18N) { noted = true; toast(I18N.t('reconnect')); }
          return new Promise(function (res) { setTimeout(res, waits[n]); }).then(function () { return attempt(n + 1); });
        });
    }
    return attempt(0);
  }
  var chFrom = null; // { code, cid }: opened from a tree posted in a channel
  var api = window.ARCHA_DEMO ? window.ArchaMock : {
    me: function (start) { return viaEarly(early('me', start), function () { return http('POST', '/api/me', { start: start || null }); }); },
    event: function (type, tree, data) { return http('POST', '/api/event', { type: type, tree: tree, data: data }).catch(function () {}); },
    notifyOk: function () { return http('POST', '/api/notify-ok'); },
    lang: function (l) { return http('POST', '/api/lang', { lang: l }); },
    create: function (b) { return http('POST', '/api/trees', b); },
    join: function () { return http('GET', '/api/join'); },
    tree: function (c) { return viaEarly(early('tree', c), function () { return http('GET', '/api/trees/' + c); }); },
    peek: function (c) { return http('GET', '/api/peek/' + c); },
    start: function (c, b) { return http('POST', '/api/trees/' + c + '/start', b); },
    chans: function () { return http('GET', '/api/channels'); },
    chanIntent: function () { return http('POST', '/api/channels/intent', {}); },
    chanPost: function (id) { return http('POST', '/api/channels/post', { id: id }, 1); },
    reveal: function (c) { return http('POST', '/api/trees/' + c + '/reveal'); },
    retry: function (c) { return http('POST', '/api/trees/' + c + '/retry'); },
    answer: function (c, i, o) { return http('POST', '/api/trees/' + c + '/answer', { i: i, o: o }); },
    finish: function (c) { return http('POST', '/api/trees/' + c + '/finish', {}); },
    wish: function (c, text) { return http('POST', '/api/trees/' + c + '/wish', { text: text }); },
    del: function (c) { return http('DELETE', '/api/trees/' + c); },
    reply: function (c, playId, text) { return http('POST', '/api/trees/' + c + '/reply', { playId: playId, text: text }); },
    setAnswers: function (c, a) { return http('POST', '/api/trees/' + c + '/answers', { answers: a }); },
    swapQs: function (c, a) { return http('POST', '/api/trees/' + c + '/questions', { answers: a }); },
    // a picture is hundreds of KB: on a bad connection one more try, not five (each try sent the whole picture again)
    image: function (data) { return http('POST', '/api/image', { data: data }, 1); },
    share: function (b) { return http('POST', '/api/share', b); },
    regions: function () { return viaEarly(early('regions'), function () { return http('GET', '/api/regions'); }); },
    setRegion: function (id) { return http('POST', '/api/region', { id: id }); }
  };

  // paying by card and the tree styles (public/pay.js)
  // 💵 Monetag on the website only (public/webads.js); null inside Telegram
  var WA = !tg && window.ArchaWebAds && !window.ARCHA_DEMO ? window.ArchaWebAds : null, madeNow = false;
  var Pay = window.ArchaPay && !window.ARCHA_DEMO ? window.ArchaPay({ http: http, t: t, esc: esc, haptic: haptic, toast: toast, tg: tg, S: S, tree: function () { return tree; },
    openOut: function (u) { openOut(u); }, bot: function () { return me && me.bot; }, askNotify: function () { askNotify(); } }) : null;
  // New Year letters in the app and the Archa 2026 teaser (public/moments.js)
  var Mo = window.ArchaMoments && !window.ARCHA_DEMO ? window.ArchaMoments({ http: http, t: t, esc: esc, haptic: haptic, toast: toast, tg: tg, S: S, tree: function () { return tree; }, me: function () { return me; },
    // off Telegram, a first-time writer needs a real name before compose() can sign with it; lettersGo asks for one
    needName: function (fn) { lettersGo(fn); },
    shareStory: function (box, btn) { shareLetters(box, btn); } }) : null;

  // ── small helpers ─────────────────────────────────────────────────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function haptic(kind) { try { if (tg && tg.HapticFeedback) { if (kind === 'ok' || kind === 'error') { tg.HapticFeedback.notificationOccurred(kind === 'ok' ? 'success' : 'error'); } else { tg.HapticFeedback.impactOccurred(kind || 'light'); } } } catch (e) {} }
  function toast(msg) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2400); }
  // built at run time: as a /u literal with \p{…}, older phone browsers (Chrome before 64) could not even read the
  // file, so the whole app stayed blank for them ("Invalid regular expression" in the error log)
  var EMOJI_TAIL = null;
  try { EMOJI_TAIL = new RegExp('^(.*?)\\s*((?:\\p{Extended_Pictographic}|\\p{Emoji_Component}|\u200d|\ufe0f)+)$', 'u'); }
  catch (e) { EMOJI_TAIL = /^(.*?)\s*((?:[\ud800-\udbff][\udc00-\udfff]|[\u2600-\u27bf]|\u200d|\ufe0f)+)$/; }
  function splitEmoji(s) {
    var m = EMOJI_TAIL.exec(s);
    if (!m || !m[1]) { return { em: m ? m[2] : '', tx: m ? '' : s }; }
    return { em: m[2], tx: m[1] };
  }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function qText(id, name) {
    var q = QUESTIONS.text(id, I18N.get(), '\u0000');
    return { q: esc(q.q).split('\u0000').join('<em>' + esc(name) + '</em>'), o: q.o };
  }
  function back(fn) {
    back._web = fn || null; // in a normal browser there's no Telegram back button: the top bar draws its own
    if (!tg || !tg.BackButton) { return; }
    tg.BackButton.offClick(back._fn || function () {});
    if (fn) { back._fn = fn; tg.BackButton.onClick(fn); tg.BackButton.show(); } else { tg.BackButton.hide(); }
  }

  // ── frame: top chips, the stage with the tree, the cream panel ────────────
  function frame(mode, opts) {
    opts = opts || {};
    document.body.className = 'mode-' + mode;
    app.innerHTML =
      '<div class="top"><div class="chips">' + (!tg && back._web ? '<button class="chip round" id="wback" aria-label="' + t('a11y.back') + '">‹</button>' : '') + '<button class="chip" id="lang">🌐 ' + I18N.get().toUpperCase() + '</button></div>' +
      '<div class="chips">' + '' + '<button class="chip round" id="snd" aria-label="' + t('a11y.sound') + '">' + (S.isMuted() ? '🔇' : '🔊') + '</button></div></div>' +
      '<div class="stage" id="stage">' + (opts.title ? '<div class="tree-title">' + opts.title + '</div>' : '') + (opts.crown ? '<div class="tree-crown">👑 ' + t('m2.crown') + '</div>' : '') + (opts.hero ? '<div class="hero-title">' + opts.hero + '</div>' : '') + '<div class="verdict" id="verdict"></div></div>' +
      '<div class="panel"><div class="inner fade-in" id="panel"></div></div>';
    $('#lang').onclick = function () { haptic(); langSheet(); };
    if ($('#totg')) { $('#totg').onclick = function () { S.tap(); tgSheet(); }; }
    if ($('#wback')) { var bf = back._web; $('#wback').onclick = function () { S.tap(); bf(); }; }
    $('#snd').onclick = function () { this.textContent = S.toggle() ? '🔇' : '🔊'; };
    tree = ArchaTree.create($('#stage'), opts.tree || {});
    return $('#panel');
  }
  var LANGS = [['uz', "O'zbekcha"], ['ru', 'Русский'], ['en', 'English']];
  function chooseLang(l) {
    I18N.set(l); me.user.lang = l; me.user.langSet = true;
    try {
      var u = new URL(location.href);
      if (u.searchParams.has('lang')) { u.searchParams.set('lang', l); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
    } catch (e) { /* an old browser: the address stays */ }
    if (me.user.id) { api.lang(l).catch(function () {}); } // a web visitor before saying their name has no account yet
  }
  function langButtons() {
    return LANGS.map(function (x) { return '<button class="btn' + (x[0] === I18N.get() ? '' : ' green') + '" data-l="' + x[0] + '">' + x[1] + '</button>'; }).join('<div style="height:12px"></div>');
  }
  function langSheet() {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><h2>' + t('lang.title') + '</h2>' + langButtons() + '</div>';
    m.onclick = function (e) {
      var l = e.target.getAttribute && e.target.getAttribute('data-l');
      if (l) { S.tap(); chooseLang(l); m.remove(); if (current) { current(); } } else if (e.target === m) { m.remove(); }
    };
    document.body.appendChild(m);
  }
  /** First open: one question, three big buttons, then on to where they were going. */
  function langPicker(next) {
    current = function () { langPicker(next); }; back(null);
    var p = frame('home', { hero: "Tilni tanlang<br><b>Язык · Language</b>" });
    tree.lightAll(140); setTimeout(function () { tree.star(true); }, 1500);
    p.innerHTML = '<div style="height:6px"></div>' + langButtons();
    [].forEach.call(p.querySelectorAll('[data-l]'), function (b) {
      b.onclick = function () { S.unlock(); S.tap(); haptic(); chooseLang(b.getAttribute('data-l')); next(); };
    });
  }

  function verdict(ok) {
    var v = $('#verdict'); if (!v) { return; }
    v.className = 'verdict ' + (ok ? 'ok' : 'no'); v.textContent = t(ok ? 'right' : 'wrong');
    void v.offsetWidth; v.classList.add('show');
  }
  // A tree can have 10–30 questions; the tree itself always has 10 light rows. branchOf turns right answers into a row,
  // the same way the server does (all right = the star, none = the box, 10 questions = unchanged).
  function branchOf(s, n) { return !n || n === 10 ? s : s >= n ? 10 : s <= 0 ? 0 : Math.min(9, Math.max(1, Math.round(s * 10 / n))); }
  function ofOf(d) { return (d && d.tree && d.tree.of) || 10; }
  function ptsOf(r) { return r.pts != null ? r.pts : r.score; }
  function band(score) { return score >= 10 ? 'star' : score >= 7 ? 'upper' : score >= 4 ? 'mid' : score >= 1 ? 'low' : 'box'; }

  function fail(e) {
    console.error(e);
    if (e && e.status === 404) { return notFound(); }
    toast(t('error'));
  }

  // ── Qorbobo, the group game: one tap, Telegram asks which group, and the lobby opens there ──
  // (in a normal browser the same link opens Telegram, which then asks which group)
  function qbButton() { return me && me.qb ? '<button class="btn ghost-card" id="qbplay">' + t('home.qb') + '</button>' : ''; }
  function qbBind() {
    var b = $('#qbplay'); if (!b) { return; }
    b.onclick = function () {
      S.tap(); haptic();
      var link = 'https://t.me/' + (me.bot || 'archa_ai') + '?startgroup=qb';
      if (!tg) { window.open(link, '_blank', 'noopener'); return; }
      // Telegram for macOS does nothing with the bot's own "add to group" link (bugs.telegram.org/c/47140):
      // there the bot's chat opens instead and answers with the link in three forms
      if (tg.platform === 'macos') { link = 'https://t.me/' + (me.bot || 'archa_ai') + '?start=qb'; }
      try { tg.openTelegramLink(link); } catch (e) {}
    };
  }

  // ── home ──────────────────────────────────────────────────────────────────
  function home() {
    current = home; back(null);
    var p = frame('home', { hero: t('home.title') });
    tree.lightAll(140); setTimeout(function () { tree.star(true); }, 1500);
    var webHome = !tg && me.user && (me.user.id <= 0 || me.user.anon);
    p.innerHTML = '<p class="sub">' + t('home.sub') + '</p>' +
      '<button class="btn" id="go">' + t('home.cta') + '</button>' +
      // home keeps two buttons: the group game lives in groups, regions on the player's own tree and after playing
      (webHome ? '<div class="row2"><a class="btn tg half" id="hometg" href="/go" target="_blank" rel="noopener">✈️ Telegram</a><button class="btn ghost-card half" id="mkcard">🎁 ' + t('card.title') + '</button></div>'
               : '<button class="btn ghost-card" id="mkcard">' + t('home.card') + '</button>') +
      // a visitor who followed a Story link to archa.site itself (not a personal ?t=ny<id> box link) still has a
      // door into Letters here, so it can go viral the same way Trees does: see one on a friend's Story, land on
      // the bare homepage, write one in the browser, no Telegram, no app switch.
      (webHome && Mo ? '<button class="btn ghost-card" id="letters">💌 ' + t('q.mail') + '</button>' : '') +
      '<p class="small">' + t('home.time') + (webHome ? '' : '<br>' + t(me && me.joinGate ? 'trust.gate' : 'trust')) + '</p>' +
      (window.ARCHA_DEMO ? '<button class="link" id="demoFriend">' + ({ uz: 'Do\'st sifatida o\'ynab ko\'rish →', ru: 'Попробовать как друг →', en: 'Try it as a friend →' })[I18N.get()] + '</button>' : '');
    $('#go').onclick = function () { S.unlock(); S.tap(); haptic(); createName(); };
    $('#mkcard').onclick = function () { S.unlock(); S.tap(); haptic(); cardMaker(); };
    if ($('#letters')) { $('#letters').onclick = function () { S.tap(); haptic(); lettersGo(function () { Mo.letterBox(); }); }; }
    qbBind();
    if (!tg && me.user && me.user.id <= 0 || !tg && me.user && me.user.anon) {
      // the website is also the landing page (people come from LinkedIn, Instagram, Telegram posts):
      // what it is, how many already played, play here or open the bot
      var cnt = document.createElement('p'); cnt.className = 'live-count'; cnt.hidden = true;
      p.insertBefore(cnt, p.firstChild);
      fetch('/api/public/stats').then(function (r) { return r.json(); }).then(function (s) {
        if (s && s.users > 1000) { cnt.innerHTML = '<i></i>' + t('home.count', { n: '<b>' + Number(s.users).toLocaleString('en-US') + '</b>' }); cnt.hidden = false; }
        // a first-time visitor has no account yet, so the same answer also says whether the group game is open to everyone
      }).catch(function () {});
      if ($('#hometg')) { $('#hometg').onclick = function () { S.tap(); }; }
      var hl = document.createElement('button'); hl.className = 'link'; hl.textContent = t('tgl.have'); hl.onclick = function () { S.tap(); tgLogin(); };
      p.appendChild(hl);
      var by = document.createElement('p'); by.className = 'made-by';
      by.innerHTML = '@archa_ai · <a href="https://alisherov.com" target="_blank" rel="noopener">' + t('home.by') + '</a>';
      p.appendChild(by);
    }
    // for brands, not players: a quiet line at the very bottom that leads to the ads channel
    var ads = document.createElement('p'); ads.className = 'made-by ads-foot';
    ads.innerHTML = '<a href="https://t.me/archa_ads" target="_blank" rel="noopener">📣 ' + t('home.ads') + ' · @archa_ads</a>';
    ads.firstChild.onclick = function (e) {
      api.event('ads_foot');
      if (tg && tg.openTelegramLink) { e.preventDefault(); tg.openTelegramLink('https://t.me/archa_ads'); }
    };
    p.appendChild(ads);
    if ($('#demoFriend')) { $('#demoFriend').onclick = function () { S.unlock(); openTree(window.ArchaMock.friendCode); }; }
  }

  // ── create: name, then 10 questions, each hangs a decoration ──────────────
  var draft = null;
  /** Must-join: when the admin switched it on, a person subscribes to the channel before making a tree.
   *  Playing friends' trees never hits this. If the check itself fails, they go through. */
  function joinGate(next) {
    if (!me || !me.joinGate) { return next(); }
    api.join().then(function (r) { if (r.ok) { return next(); } joinSheet(r, next); }).catch(function () { next(); });
  }
  /** A gated action came back with 428: show the join screen, then do the action again. */
  function needJoin(e, again) {
    if (!e || e.status !== 428) { return false; }
    api.join().then(function (r) { if (r.ok) { again(); } else { joinSheet(r, again); } }).catch(function () { again(); });
    return true;
  }
  function joinSheet(r, next) {
    var m = document.createElement('div'); m.className = 'modal';
    // a channel that collects join requests (r.req): sending the request is enough, so the words say "request"
    var jk = function (k) { return r.req ? k + 'Req' : k; };
    m.innerHTML = '<div class="sheet"><div class="big-ball">📢</div><h2>' + t('join.title') + '</h2><p class="sub" id="jnsub">' + t(jk('join.sub'), { ch: '<b>' + esc(r.channel || '') + '</b>' }) + '</p>' +
      '<button class="btn" id="jn1">' + t('join.open') + '</button><div style="height:12px"></div>' +
      '<button class="btn green" id="jn2">' + t(jk('join.done')) + '</button>' +
      '<button class="link" id="jn3">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    $('#jn1', m).onclick = function () { S.tap(); if (tg && /^https:\/\/t\.me\//.test(r.url)) { tg.openTelegramLink(r.url); } else if (r.url) { window.open(r.url, '_blank'); } };
    $('#jn2', m).onclick = function () {
      var b = this; b.disabled = true;
      api.join().then(function (x) {
        b.disabled = false;
        if (x.ok) { m.remove(); haptic('ok'); next(); return; }
        // joined that one, and there is one more channel: the same sheet now shows the next one
        if (x.url && x.url !== r.url) { r = x; haptic('ok'); $('#jnsub', m).innerHTML = t(jk('join.sub'), { ch: '<b>' + esc(r.channel || '') + '</b>' }); b.textContent = t(jk('join.done')); return; }
        haptic('error'); toast(t(jk('join.notyet')));
      }).catch(function () { m.remove(); next(); });
    };
    $('#jn3', m).onclick = function () { m.remove(); };
  }

  // website players (they come from Instagram): before making their own tree, a follow ask for the account the admin
  // set with /igfollow. Instagram can't tell us whether they followed, so the Continue button appears after the tap.
  function igGate(next) {
    if (tg || stored('archa_igf')) { return next(); }
    fetch('/api/public/stats').then(function (r) { return r.json(); }).then(function (s) {
      if (!s || !s.ig) { return next(); }
      var url = 'https://www.instagram.com/' + encodeURIComponent(s.ig) + '/';
      api.event('igf_show', s.ig);
      var m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<div class="sheet"><div class="big-ball">📸</div><h2>' + t('igf.title') + '</h2><p class="sub">' + t('igf.sub', { u: '<b>@' + esc(s.ig) + '</b>' }) + '</p>' +
        '<a class="btn insta" id="igf1" href="' + url + '" target="_blank" rel="noopener">' + t('igf.btn') + '</a>' +
        '<div id="igf2"></div><button class="link" id="igf3">' + t('igf.back') + '</button></div>';
      document.body.appendChild(m);
      var shown = false;
      function cont() {
        if (shown) { return; } shown = true;
        // one button: Follow turns into Continue once they come back
        var f1 = $('#igf1', m); if (f1) { f1.remove(); }
        $('#igf2', m).innerHTML = '<button class="btn green" id="igf4" style="margin-top:12px">' + t('igf.go') + '</button>';
        $('#igf4', m).onclick = function () { S.tap(); haptic('ok'); api.event('igf_done', s.ig); store('archa_igf', '1'); m.remove(); next(); };
      }
      $('#igf1', m).onclick = function () { S.tap(); api.event('igf_tap', s.ig); setTimeout(cont, 1500); };
      document.addEventListener('visibilitychange', function () { if (!document.hidden && $('#igf2', m)) { setTimeout(function () { if (m.isConnected && stored('archa_igf_t')) { cont(); } }, 300); } });
      $('#igf1', m).addEventListener('click', function () { store('archa_igf_t', '1'); });
      $('#igf3', m).onclick = function () { m.remove(); home(); };
    }).catch(function () { next(); });
  }
  function createName() {
    if (!tg && !createName.igok) { return igGate(function () { createName.igok = true; createName(); }); }
    if (me && me.joinGate && !createName.ok) { return joinGate(function () { createName.ok = true; createName(); }); }
    current = createName; back(home);
    var p = frame('quiz');
    p.innerHTML = '<label class="lbl" for="nm">' + t('name.label') + '</label>' +
      '<input class="input" id="nm" maxlength="24" autocomplete="off" enterkeyhint="next" value="' + esc((draft && draft.name) || me.user.name) + '">' +
      '<div style="height:16px"></div><button class="btn" id="next">' + t('name.next') + '</button>';
    var go = function () {
      var name = $('#nm').value.trim().slice(0, 24);
      if (!name) { $('#nm').focus(); return; }
      // a new web visitor: the tree's name is their name too, so there's no extra step
      if (me.user.anon) { var b = $('#next'); b.disabled = true; return webJoin(name).then(go).catch(function (e) { b.disabled = false; fail(e); }); }
      S.tap(); haptic(); createCount({ name: name, mode: 'new' });
    };
    $('#next').onclick = go;
    $('#nm').onkeydown = function (e) { if (e.key === 'Enter') { go(); } };
  }

  /** How many questions: 10, 15, 20, or their own number (10–30). More questions, a fairer score, a longer quiz for friends.
   *  o.mode: 'new' (a first tree), 'round' (round 2+ on the same tree: o.code, o.exclude), 'swap' (new questions, nobody played yet). */
  var Q_MIN = 10, Q_MAX = 30;
  function createCount(o) {
    current = function () { createCount(o); };
    back(o.mode === 'new' ? function () { createName(); } : function () { ownerView(o.code); });
    var p = frame('quiz');
    var title = o.mode === 'round' ? t('round.title', { r: o.round }) : o.mode === 'swap' ? t('swap.title') : t('count.title');
    p.innerHTML = '<h2>' + title + '</h2><p class="sub">' + t(o.mode === 'round' ? 'round.sub' : o.mode === 'swap' ? 'swap.sub' : 'count.sub') + '</p>' +
      '<div class="opts n3 count-opts">' + [10, 15, 20].map(function (n) {
        return '<button class="opt" data-n="' + n + '"><span class="em">' + n + '</span><span class="tx">' + t('count.n' + n) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="count-own"><input class="input" id="qn" type="number" inputmode="numeric" min="' + Q_MIN + '" max="' + Q_MAX + '" placeholder="' + esc(t('count.own', { a: Q_MIN, b: Q_MAX })) + '">' +
      '<button class="btn" id="qgo" aria-label="' + esc(t('name.next')) + '">→</button></div>';
    function go(n) {
      n = Math.round(Number(n));
      if (!(n >= Q_MIN && n <= Q_MAX)) { toast(t('count.range', { a: Q_MIN, b: Q_MAX })); $('#qn').focus(); return; }
      var pk = QUESTIONS.pick(n, Math.random, o.exclude || []);
      draft = { name: o.name, mode: o.mode, code: o.code, ids: pk.ids, left: pk.left, skipped: pk.skipped, answers: [] };
      if (o.exclude) { o.exclude.forEach(function (id) { draft.skipped.push(id); }); } // swap never brings back a past round's question
      api.event('q_count', o.mode + ':' + n);
      S.tap(); haptic(); createAsk(0);
    }
    [].forEach.call(p.querySelectorAll('.count-opts .opt'), function (b) { b.onclick = function () { S.unlock(); go(b.getAttribute('data-n')); }; });
    $('#qgo').onclick = function () { go($('#qn').value); };
    $('#qn').onkeydown = function (e) { if (e.key === 'Enter') { go(this.value); } };
  }

  function createAsk(i) {
    var N = draft.ids.length;
    current = function () { createAsk(i); }; back(draft.mode === 'new' ? home : function () { var c = draft.code; draft = null; ownerView(c); });
    var p = frame('quiz');
    var lit = branchOf(i, N);
    for (var k = 0; k < lit; k++) { tree.decorate(k, false); tree.light(k + 1, true); }
    var id = draft.ids[i], q = qText(id, draft.name);
    var sec = QUESTIONS.secOf(id);
    p.innerHTML = '<div class="ribbon">' + t('create.badge', { i: i + 1, n: N }) + '</div>' +
      (sec ? '<div class="sec-chip">' + t('sec.' + sec) + '</div>' : '') +
      '<div class="qtext">' + q.q + '</div>' + optsHtml(q.o) +
      '<p class="small">' + t('create.hint') + '</p>' +
      (draft.left ? '<button class="link" id="swap">' + t('create.swap') + '</button>' : '');
    bindOpts(p, function (o, btn) {
      $('.opts', p).classList.add('locked'); btn.classList.add('is-picked');
      draft.answers[i] = { q: id, a: o };
      var row = branchOf(i + 1, N);
      S.bell(Math.max(1, row)); haptic('medium');
      if (row > lit) { tree.decorate(row - 1, true); setTimeout(function () { tree.lightSeq(row); }, 420); }
      setTimeout(function () { if (i < N - 1) { createAsk(i + 1); } else { createFinish(); } }, row > lit ? 1250 : 700);
    });
    if ($('#swap')) {
      // the next one from the same section; a skipped question doesn't come back (questions.js swap)
      $('#swap').onclick = function () { QUESTIONS.swap(draft, i); S.tap(); createAsk(i); };
    }
  }

  function optsHtml(options, mix) {
    var idx = options.map(function (_, k) { return k; });
    if (mix) { idx = shuffle(idx); }
    return '<div class="opts n' + options.length + '">' + idx.map(function (k) {
      var o = options[k], s = splitEmoji(o);
      return '<button class="opt' + (s.tx ? '' : ' only') + '" data-o="' + k + '"><span class="em">' + esc(s.em) + '</span>' + (s.tx ? '<span class="tx">' + esc(s.tx) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function bindOpts(p, fn) {
    [].forEach.call(p.querySelectorAll('.opt'), function (b) { b.onclick = function () { S.unlock(); fn(Number(b.getAttribute('data-o')), b); }; });
  }

  function createFinish() {
    current = null; back(null);
    var p = frame('full');
    tree.decorateAll();
    p.innerHTML = '<h2>' + t('create.done') + '</h2><p class="sub">' + t('create.done2') + '</p>';
    tree.lightAll(90);
    setTimeout(function () { tree.star(true); S.star(); haptic('ok'); tree.sparkle(180, 44); }, 1000);
    var mode = draft.mode || 'new';
    var saved = mode === 'swap' ? api.swapQs(draft.code, draft.answers).then(function () { return { code: draft.code }; })
      : api.create({ name: draft.name, lang: I18N.get(), answers: draft.answers, round2: mode === 'round' || undefined });
    Promise.all([saved, wait(2600)]).then(function (r) {
      if (mode === 'swap') { var sc = draft.code; draft = null; cardCache = {}; toast(t('swap.done')); return ownerView(sc, null, true); }
      me.tree = r[0].code; draft = null; rememberTree(me.tree); cardCache = {};
      madeNow = true; if (WA) { WA.done('m'); }
      askNotify();
      ownerView(me.tree, null, true);
    }).catch(function (e) {
      if (e.status === 409) { draft = null; if (mode === 'swap') { toast(t('swap.late')); } return api.me().then(function (m) { me = m; ownerView(me.tree); }); }
      if (e.status === 428) { createName.ok = false; return joinGate(createFinish); } // left the channel in the meantime
      fail(e);
      p.innerHTML += '<button class="btn" id="retry">↻</button>';
      $('#retry').onclick = createFinish;
    });
  }

  var askedNotify = false;
  function askNotify() {
    if (!tg || me.user.canNotify || !tg.requestWriteAccess || askedNotify) { return; }
    askedNotify = true;
    try { tg.requestWriteAccess(function (ok) { if (ok) { me.user.canNotify = true; api.notifyOk(); } }); } catch (e) {}
  }

  // ── a tree link: owner view, friend invite, or the friend's result ─────────
  function openTree(code, preloaded) {
    app.innerHTML = '<div class="loading">' + t('loading') + '</div>';
    // the first answer from the server already carries the tree when the app was opened from a link
    return (preloaded ? Promise.resolve(preloaded) : api.tree(code)).then(function (d) {
      if (!me.user.langSet && !d.isOwner) { I18N.set(d.tree.lang); }
      if (d.isOwner) { return ownerView(code, d); }
      if (d.tree.next && !d.you) { return openTree(d.tree.next); } // never played this round: the newest one
      if (d.you && d.you.finished) { return friendResult(d, false); }
      friendInvite(d);
    }).catch(fail);
  }

  function notFound() {
    current = notFound; back(null);
    var p = frame('home', { hero: '🤷' });
    p.innerHTML = '<p class="sub">' + t('notfound') + '</p><button class="btn" id="go">' + (me.tree ? t('cta.mine') : t('cta.make')) + '</button>';
    $('#go').onclick = function () { if (me.tree) { ownerView(me.tree); } else { createName(); } };
  }

  function fullTree(d, opts) {
    opts = opts || {};
    tree.lightAll(opts.stagger || 0); tree.star(true);
    tree.decorateAll();
    tree.level(levelOf(d.board.length)); tree.skin(d.tree.skin || 0);
    zoomControls();
    var placed = tree.placeFriends(d.board, { onTap: function (pl) { showPlayer(pl, d); }, onGroup: function (list, n) { showGroup(list, n, d); }, skip: opts.skip });
    allButton(d);
    return placed;
  }
  /** Big trees show a few baubles a string; "👥 412" opens everyone, best first. */
  function allButton(d) {
    var st = $('#stage'); if (!st) { return; }
    var old = $('.all-btn', st); if (old) { old.remove(); }
    if (!tree.bigTree(d.board.length)) { return; }
    var b = document.createElement('button'); b.className = 'all-btn'; b.textContent = '👥 ' + d.board.length;
    b.onclick = function (e) {
      e.stopPropagation(); S.tap();
      var all = d.board.slice().sort(function (a, c) { return (a.rank || 9e9) - (c.rank || 9e9); });
      showGroup(all, 'all', d);
    };
    st.appendChild(b);
  }

  /** ＋ / － / ⤢ over the tree, plus a one-time hint about pinching. */
  function zoomControls() {
    var st = $('#stage'); if (!st || $('.zoom', st)) { return; }
    tree.zoom.enable();
    var z = document.createElement('div'); z.className = 'zoom';
    z.innerHTML = '<button data-z="in" aria-label="Zoom in">＋</button><button data-z="out" aria-label="Zoom out">－</button><button data-z="reset" class="zr" aria-label="Whole tree">⤢</button>';
    st.appendChild(z);
    z.onclick = function (e) { var a = e.target.getAttribute('data-z'); if (!a) { return; } S.tap(); haptic(); tree.zoom[a === 'in' ? 'zoomIn' : a === 'out' ? 'zoomOut' : 'reset'](); };
    tree.zoom.onChange(function (zoomed) { z.classList.toggle('zoomed', zoomed); });
    var seen = false; try { seen = localStorage.getItem('archa-zoom-hint') === '1'; localStorage.setItem('archa-zoom-hint', '1'); } catch (e) { seen = true; }
    if (!seen) {
      var tip = document.createElement('div'); tip.className = 'zoom-tip'; tip.textContent = t('zoom.hint'); st.appendChild(tip);
      setTimeout(function () { tip.classList.add('gone'); setTimeout(function () { tip.remove(); }, 600); }, 5000);
    }
  }

  function boardHtml(d) {
    if (!d.board.length) { return '<div class="empty">' + t('owner.empty') + '</div>'; }
    return '<div class="board">' + d.board.map(function (r) {
      var medal = r.rank === 1 ? '👑' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank;
      return '<div class="prow' + (r.you ? ' you' : '') + '" data-id="' + r.id + '"><span class="rk">' + medal + '</span><span class="nm">' + esc(r.name) + (r.you ? ' (' + t('you') + ')' : '') + '</span>' +
        (r.hasWish ? '<span class="wi">' + (r.reply ? '💬' : '💌') + '</span>' : '') + '<span class="sc">' + (r.re ? '<i class="re" title="' + esc(t('retry.mark')) + '">🔁</i>' : '') + ptsOf(r) + '/' + ofOf(d) + '</span></div>';
    }).join('') + '</div>';
  }
  function bindBoard(p, d) {
    [].forEach.call(p.querySelectorAll('.prow'), function (row) {
      row.onclick = function () { var id = Number(row.getAttribute('data-id')); var pl = d.board.filter(function (x) { return x.id === id; })[0]; if (pl) { showPlayer(pl, d); } };
    });
  }

  function showGroup(list, n, d) {
    S.pop(); haptic();
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><h2>' + (n === 'all' ? t('group.all', { k: list.length }) : t(n >= 10 ? 'group.star' : 'group.title', { n: n, of: ofOf(d) })) + '</h2><div class="board" style="max-height:50vh;overflow:auto">' +
      list.map(function (r) { return '<div class="prow' + (r.you ? ' you' : '') + '" data-id="' + r.id + '"><span class="rk">' + r.rank + '</span><span class="nm">' + esc(r.name) + '</span>' + (r.hasWish ? '<span class="wi">💌</span>' : '') + '<span class="sc">' + (r.re ? '<i class="re">🔁</i>' : '') + ptsOf(r) + '/' + ofOf(d) + '</span></div>'; }).join('') +
      '</div><div style="height:14px"></div><button class="btn green" id="ok">OK</button></div>';
    m.onclick = function (e) {
      var row = e.target.closest && e.target.closest('.prow');
      if (row) { var id = Number(row.getAttribute('data-id')); var pl = list.filter(function (x) { return x.id === id; })[0]; m.remove(); if (pl) { showPlayer(pl, d); } return; }
      if (e.target === m || e.target.id === 'ok') { m.remove(); }
    };
    document.body.appendChild(m);
  }

  function showPlayer(pl, d) {
    S.pop(); haptic();
    var zoneEm = { star: '👑', upper: '🔴', mid: '🔵', low: '🟠', box: '📦' }[band(pl.score)];
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><div class="big-ball">' + zoneEm + '</div><h2>' + esc(pl.name) + '</h2>' +
      '<p class="score-big">' + t(pl.score ? 'r.score' : 'r.scoreBox', { s: ptsOf(pl), b: pl.score, of: ofOf(d), r: pl.rank }) + '</p>' +
      (pl.wish ? '<div class="wish">💌 ' + esc(pl.wish) + '</div>' : (d.isOwner && !pl.hasWish ? '<p class="small">' + t('noWish') + '</p>' : '')) +
      (pl.reply ? '<div class="wish reply">💬 ' + esc(pl.reply) + '</div>' : '') +
      (d.isOwner && pl.wish ? '<textarea class="input" id="rp" maxlength="300" placeholder="' + esc(t(pl.reply ? 'reply.again' : 'reply.ph', { n: pl.name.split(' ')[0] })) + '" style="height:76px"></textarea><div style="height:10px"></div><button class="btn" id="rps">' + t('reply.send') + '</button><div style="height:10px"></div>' : '') +
      '<button class="btn green" id="ok">OK</button></div>';
    m.onclick = function (e) { if (e.target === m || e.target.id === 'ok') { m.remove(); } };
    document.body.appendChild(m);
    var rps = $('#rps', m);
    if (rps) {
      rps.onclick = function () {
        var text = $('#rp', m).value.trim(); if (!text) { $('#rp', m).focus(); return; }
        rps.disabled = true;
        api.reply(d.tree.code, pl.id, text).then(function (r) {
          pl.reply = text; S.bell(8); haptic('ok'); toast(t(r.delivered ? 'reply.sent' : 'reply.stored')); m.remove();
        }).catch(function (e) { rps.disabled = false; fail(e); });
      };
    }
  }

  // ── regions: "Viloyatlar archasi" ─────────────────────────────────────────
  // One big tree for the whole country. Every tree made and every game finished lights one light for the region of the
  // person who did it; the 14 regions hang on the tree as baubles by rank, the leader under the star (src/regions.js).
  var RG = { d: null, at: 0, p: null, timer: null, open: false, rank: 0 };
  var RG_TIER = [10, 9, 9, 8, 8, 7, 7, 6, 6, 5, 5, 4, 4, 3];
  // the same colours as the baubles on that string: gold under the star, red near the top, then blue/green and orange
  var RG_COL = { 10: ['#ffe27a', '#f5a623'], 9: ['#ff7b7b', '#e0313b'], 8: ['#ff7b7b', '#e0313b'], 7: ['#ff7b7b', '#e0313b'], 6: ['#6cc0ff', '#3aa7ff'], 5: ['#4fe0b0', '#2fbf8f'], 4: ['#6cc0ff', '#3aa7ff'], 3: ['#ffb06b', '#ff8a3d'] };
  function rgName(id, short) { return REGIONS.name(id, I18N.get(), short); }
  function rgNum(n) { return String(Math.max(0, Math.round(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function rgLoad(fresh) {
    if (!fresh && RG.d && Date.now() - RG.at < 8000) { return Promise.resolve(RG.d); }
    if (RG.p) { return RG.p; }
    RG.p = api.regions().then(function (d) { RG.d = d; RG.at = Date.now(); RG.p = null; return d; }, function (e) { RG.p = null; throw e; });
    return RG.p;
  }
  function rgMine(d) { var id = me && me.user && me.user.region; return id ? d.list.filter(function (r) { return r.id === id; })[0] || null : null; }
  /** The line under your region: how far to the one above, or how far ahead of the one below. */
  function rgGap(d, row) {
    if (!row) { return ''; }
    var above = d.list[row.rank - 2], below = d.list[row.rank];
    if (!above) { return below ? t(below.n === row.n ? 'rg.tie' : 'rg.lead', { me: esc(rgName(row.id)), r: esc(rgName(below.id)), n: rgNum(row.n - below.n) }) : ''; }
    var g = above.n - row.n;
    return g <= 0 ? t('rg.tie', { r: esc(rgName(above.id)) }) : t(g === 1 ? 'rg.gap1' : 'rg.gap', { r: esc(rgName(above.id)), n: rgNum(g + 1) });
  }
  function rgCanPick() { return me && me.user && me.user.id && !me.user.anon; }

  /** A small card under the tree (owner, friend's result, home) that opens the race. */
  function rgCardHtml() { return rgCanPick() ? '<button class="rg-card" id="rgcard"><span class="rg-lights"></span><span class="rg-ic">🏆</span><span class="rg-tx"><b>' + t('rg.card') + '</b><small>' + t('rg.cardSub') + '</small></span><span class="rg-go">›</span></button>' : ''; }
  function rgCardBind(from, plus) {
    var c = $('#rgcard'); if (!c) { return; }
    c.onclick = function () { S.tap(); haptic(); regionsView(from); };
    rgLoad().then(function (d) {
      var row = rgMine(d); if (!row || !c.isConnected) { return; }
      c.querySelector('.rg-ic').textContent = row.rank === 1 ? '👑' : '📍';
      c.querySelector('.rg-tx').innerHTML = '<b>' + t('rg.cardMine', { r: esc(rgName(row.id)), k: row.rank }) + '</b><small>' + (plus ? t('rg.plus', { r: esc(rgName(row.id)) }) + ' · ' : '') + rgGap(d, row) + '</small>';
      if (plus) { c.classList.add('plus'); }
    }).catch(function () {});
  }

  /** The race: the country's tree up top, your region and the ranking below. Updates itself while it's open. */
  function regionsView(from) {
    var prev = typeof from === 'function' ? from : function () { if (me.tree) { ownerView(me.tree); } else { home(); } };
    current = function () { regionsView(prev); }; back(function () { RG.open = false; prev(); });
    api.event('region_open');
    var p = frame('full', { title: '🏆 ' + t('rg.title') });
    tree.lightAll(60); setTimeout(function () { tree.star(true); }, 900);
    zoomControls();
    p.innerHTML = '<div class="rg-total"><span class="rg-num" id="rgnum">0</span><span class="rg-unit">' + t('rg.total') + '</span></div>' +
      '<p class="small rg-how">' + t('rg.how') + '</p><div id="rgme"></div>' +
      '<div class="board-title">' + t('rg.board') + '</div><div class="rg-list" id="rglist"></div><p class="rg-abroad" id="rgab"></p>' +
      (rgCanPick() && me.user.region ? '<button class="link" id="rgchange">' + t('rg.change') + '</button>' : '');
    if ($('#rgchange')) { $('#rgchange').onclick = function () { S.tap(); rgPickSheet(); }; }
    RG.open = true; RG.rank = 0;
    var shown = { total: 0, n: {} }, order = '';
    function draw(d, first) {
      if (!RG.open || !$('#rglist')) { return; }
      // the tree: each region a bauble on the string its rank earns; no lights yet → in the gift box
      var key = d.list.map(function (r) { return r.id + ':' + (r.n ? r.rank : 0); }).join(',');
      if (key !== order) {
        order = key;
        tree.placeFriends(d.list.map(function (r) {
          return { id: 'r' + r.id, rid: r.id, name: rgName(r.id, true), full: true, score: r.n ? RG_TIER[r.rank - 1] : 0, rank: r.rank, you: r.id === me.user.region };
        }), { R: 21, spread: true, onTap: function (b) { rgInfo(b.rid); } });
      }
      countUp($('#rgnum'), shown.total, d.total, first ? 1400 : 700); shown.total = d.total;
      var top = d.list[0].n || 1;
      $('#rglist').innerHTML = d.list.map(function (r) {
        var tier = r.n ? RG_TIER[r.rank - 1] : 3, c = RG_COL[tier], w = r.n ? Math.max(4, Math.round(r.n / top * 100)) : 0, you = r.id === me.user.region;
        var medal = r.rank === 1 && r.n ? '👑' : r.rank === 2 && r.n ? '🥈' : r.rank === 3 && r.n ? '🥉' : r.rank;
        return '<div class="rg-row' + (you ? ' you' : '') + '" data-id="' + r.id + '"><span class="rk">' + medal + '</span><div class="rg-mid"><div class="rg-nm">' + esc(rgName(r.id)) + (you ? ' <i>📍 ' + t('rg.you') + '</i>' : '') + '</div>' +
          '<div class="rg-bar"><i style="width:' + (first ? 0 : w) + '%;--c1:' + c[0] + ';--c2:' + c[1] + '" data-w="' + w + '"></i></div></div><span class="rg-n" data-n="' + r.n + '">' + rgNum(first ? 0 : r.n) + '</span></div>';
      }).join('');
      [].forEach.call($('#rglist').querySelectorAll('.rg-row'), function (row) { row.onclick = function () { rgInfo(Number(row.getAttribute('data-id'))); }; });
      // bars grow in, numbers count up: one tap of the light switch per region, top first
      [].forEach.call($('#rglist').querySelectorAll('.rg-row'), function (row, i) {
        var bar = row.querySelector('.rg-bar i'), num = row.querySelector('.rg-n'), n = Number(num.getAttribute('data-n')), id = row.getAttribute('data-id');
        setTimeout(function () { bar.style.width = bar.getAttribute('data-w') + '%'; }, first ? 150 + i * 70 : 0);
        countUp(num, first ? 0 : (shown.n[id] == null ? n : shown.n[id]), n, first ? 900 : 600); shown.n[id] = n;
      });
      $('#rgab').innerHTML = d.abroad ? t('rg.abroad', { n: rgNum(d.abroad) }) : '';
      drawMine(d, first);
    }
    function drawMine(d, first) {
      var box = $('#rgme'); if (!box) { return; }
      if (!rgCanPick()) { box.innerHTML = '<div class="rg-me"><p class="sub" style="margin:0 0 12px">' + t('rg.pushSub') + '</p><button class="btn" id="rgpush">' + t('rg.make') + '</button></div>'; return bindPush(); }
      if (!me.user.region) {
        box.innerHTML = '<div class="rg-me rg-pickbox"><h2>' + t('rg.pick') + '</h2><p class="sub">' + t('rg.pickSub') + '</p>' + rgPickGrid() + '</div>';
        return rgPickBind(box);
      }
      var row = rgMine(d); if (!row) { return; }
      if (RG.rank && row.rank < RG.rank && row.n) {
        // moved up while watching: say so, and light up its bauble
        toast(t('rg.up', { r: rgName(row.id), k: row.rank })); S.star(); haptic('ok'); tree.sparkle(180, 44);
      }
      RG.rank = row.rank;
      box.innerHTML = '<div class="rg-me"><div class="rg-me-top"><span class="rg-medal">' + (row.rank === 1 && row.n ? '👑' : row.rank) + '</span><div><b>' + esc(rgName(row.id)) + '</b><small>' + t('rg.rank', { k: row.rank }) + ' · ' + t('rg.lights', { n: rgNum(row.n) }) + '</small></div></div>' +
        '<p class="rg-gap">' + (row.n ? rgGap(d, row) : t('rg.empty')) + '</p>' +
        '<button class="btn" id="rgpush">' + t(me.tree ? 'rg.push' : 'rg.make') + '</button><p class="small" style="margin-top:8px">' + t('rg.pushSub') + '</p></div>';
      bindPush();
    }
    function bindPush() {
      var b = $('#rgpush'); if (!b) { return; }
      b.onclick = function () {
        S.unlock(); S.tap(); haptic(); api.event('region_share');
        if (!me.tree) { RG.open = false; return createName(); }
        b.disabled = true;
        api.tree(me.tree).then(function (d) { shareTree(d); }).catch(fail).then(function () { b.disabled = false; });
      };
    }
    rgLoad(true).then(function (d) { draw(d, true); }).catch(fail);
    // live: the numbers move while people play; checked every 12 s while this screen is open and the app is in front
    clearInterval(RG.timer);
    RG.timer = setInterval(function () {
      if (!RG.open || !$('#rglist')) { clearInterval(RG.timer); return; }
      if (document.hidden) { return; }
      rgLoad(true).then(function (d) { draw(d, false); }).catch(function () {});
    }, 12000);
  }

  function rgPickGrid() {
    return '<div class="rg-pick">' + REGIONS.list.map(function (r) {
      return '<button class="chipo' + (r.id === me.user.region ? ' on' : '') + (r.abroad ? ' wide' : '') + '" data-r="' + r.id + '">' + (r.abroad ? '🌍 ' : '') + esc(rgName(r.id)) + '</button>';
    }).join('') + '</div>';
  }
  /** Picks a region (or moves to another): the server counts everything already done on the first pick. */
  function rgSet(id) {
    var firstPick = !me.user.region;
    return api.setRegion(id).then(function (r) {
      me.user.region = id; RG.d = r.board; RG.at = Date.now(); RG.rank = 0;
      S.star(); haptic('ok'); tree.sparkle(180, 44);
      toast(firstPick && r.added ? t('rg.picked', { n: rgNum(r.added), r: rgName(id) }) : t('rg.picked0', { r: rgName(id) }));
      if (RG.open && $('#rglist')) { current(); } // redrawn with the new region in gold
    });
  }
  function rgPickBind(root, done) {
    [].forEach.call(root.querySelectorAll('[data-r]'), function (b) {
      b.onclick = function () {
        var id = Number(b.getAttribute('data-r'));
        if (id === me.user.region) { if (done) { done(); } return; }
        S.unlock(); S.tap(); haptic();
        [].forEach.call(root.querySelectorAll('[data-r]'), function (x) { x.disabled = true; x.classList.toggle('on', x === b); });
        rgSet(id).then(function () { if (done) { done(); } }, function (e) { [].forEach.call(root.querySelectorAll('[data-r]'), function (x) { x.disabled = false; }); fail(e); });
      };
    });
  }
  function rgPickSheet(title) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><h2>' + (title || t('rg.pick')) + '</h2><p class="sub">' + t(me.user.region ? 'rg.changeNote' : 'rg.pickSub') + '</p>' + rgPickGrid() + '<button class="link" id="rgx">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    rgPickBind(m, function () { m.remove(); });
    $('#rgx', m).onclick = function () { m.remove(); };
    m.onclick = function (e) { if (e.target === m) { m.remove(); } };
  }
  /** Tap on a region (bauble or row): where it stands, and a way to join it if it isn't yours yet. */
  function rgInfo(id) {
    var d = RG.d; if (!d) { return; }
    var row = d.list.filter(function (r) { return r.id === id; })[0]; if (!row) { return; }
    S.pop(); haptic();
    var mine = id === me.user.region;
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><div class="big-ball">' + (row.n ? { 10: '👑', 9: '🔴', 8: '🔴', 7: '🔴', 6: '🔵', 5: '🟢', 4: '🔵', 3: '🟠' }[RG_TIER[row.rank - 1]] : '📦') + '</div><h2>' + esc(rgName(id)) + '</h2>' +
      '<p class="score-big">' + (row.n ? t('rg.rank', { k: row.rank }) + ' · ' + t('rg.lights', { n: rgNum(row.n) }) : t('rg.empty')) + '</p>' +
      (row.n ? '<p class="rg-gap" style="text-align:center">' + rgGap(d, row) + '</p>' : '') +
      (rgCanPick() && !mine ? '<button class="btn" id="rgjoin">📍 ' + t('rg.isMine') + '</button><div style="height:12px"></div>' : '') +
      '<button class="btn green" id="ok">OK</button></div>';
    document.body.appendChild(m);
    m.onclick = function (e) { if (e.target === m || e.target.id === 'ok') { m.remove(); } };
    if ($('#rgjoin', m)) { $('#rgjoin', m).onclick = function () { S.unlock(); S.tap(); haptic(); this.disabled = true; rgSet(id).then(function () { m.remove(); }, function (e) { m.remove(); fail(e); }); }; }
  }
  /** A number that counts up (or down) to its new value. */
  function countUp(node, from, to, ms) {
    if (!node) { return; }
    if (from === to || !window.requestAnimationFrame) { node.textContent = rgNum(to); return; }
    var t0 = 0;
    (function step(now) {
      if (!t0) { t0 = now; }
      var k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      node.textContent = rgNum(from + (to - from) * e);
      if (k < 1 && node.isConnected) { requestAnimationFrame(step); }
    })(performance.now());
  }

  // ── owner ─────────────────────────────────────────────────────────────────
  function ownerView(code, data, fresh) {
    viewCode = code; back(null);
    var load = data ? Promise.resolve(data) : api.tree(code);
    return load.then(function (d) {
      current = function () { ownerView(code, d); };
      var p = frame('full', { title: esc(t('owner.title', { n: d.tree.ownerName })) + lvBadge(d), crown: d.tree.crown });
      fullTree(d);
      // 💵 website ads (public/webads.js) for an owner who came back, never in the visit they made the tree (they share it then)
      if (WA && !fresh && !madeNow) { WA.place('tree'); }
      var v2 = !!(tg && Pay && Mo);
      if (v2) {
        document.body.classList.add('v2');
        p.innerHTML = '<button class="grip" id="grip" aria-label="more"></button>' +
          '<button class="btn sendmain" id="share">' + sendLabel(d) + '</button>' +
          '<div class="quick">' + quick('insta', 'ig', '📸', t('q.story')) + quick('chpost', 'ch', '📢', t('q.chan')) + quick('mkcard', '', '🎁', t('q.card')) + quick('mail', 'nl', '💌', t('q.mail'), d.letters) + '</div>' +
          roundHtml(d) + // Round 2 / swap / the newer round: in sight without scrolling (6 Dec)
          '<div class="cards" id="cards">' + Mo.wrapCard(d) + levelMini(d) + (TOP_CARD ? topMini() : '') + (rgCanPick() ? rgMini() : '') + skinMini(d) + '</div><div class="dots" id="cdots"></div>' +
          qbButton() +
          '<div class="board-title">' + t('owner.board') + roundChip(d) + '</div>' + boardHtml(d) +
          '<div class="links"><button id="story">' + t('owner.story') + '</button><button id="copy">' + t('owner.copy') + '</button><button id="onweb">' + t('owner.web') + '</button></div>' +
          '<div class="links"><button id="edit">' + t('owner.edit') + '</button><button id="down">' + t('owner.down') + '</button></div>';
        ownerV2Bind(p, d, code);
      } else {
        var shareBtn = '<button class="btn" id="share">' + (tg ? t('owner.share') : t('web.share')) + '</button>', instaBtn = '<button class="btn insta" id="insta">' + t('insta.btn') + '</button>';
        p.innerHTML = (tg ? shareBtn + instaBtn + (api.chans ? '<button class="btn ghost-card' + (d.board.length >= 3 ? ' glow' : '') + '" id="chpost">' + t('ch.btn') + '</button>' : '') +
            '<div class="minor"><button id="story">' + t('owner.story') + '</button><span>·</span><button id="copy">' + t('owner.copy') + '</button><span>·</span><button id="onweb">' + t('owner.web') + '</button></div>'
          : instaBtn + '<div class="row2"><button class="btn half" id="share">📤 ' + t('web.sendShort') + '</button><button class="btn ghost-card half" id="copy">🔗 ' + t('web.copyShort') + '</button></div>') +
          roundHtml(d) + rgCardHtml() +
          levelCard(d) + (Pay && (tg || webAccount()) ? Pay.skinCard(d) : '') +
          '<div class="board-title">' + t('owner.board') + roundChip(d) + '</div>' + boardHtml(d) +
          tgConnectHtml('owner', d.board.length) +
          (Mo ? '<button class="btn ghost-card" id="mail">💌 ' + t('q.mail') + (d.letters ? ' · ' + d.letters : '') + '</button>' : '') +
          '<button class="btn ghost-card" id="mkcard">' + t('home.card') + '</button>' + qbButton() +
          '<button class="link" id="edit">' + t('owner.edit') + '</button>' +
          '<button class="link" id="down" style="margin-top:8px">' + t('owner.down') + '</button>';
      }
      bindBoard(p, d);
      roundBind(d);
      $('#edit').onclick = function () { S.tap(); editAnswers(d); };
      $('#share').onclick = function () { S.tap(); haptic(); shareTree(d); };
      if ($('#story')) { $('#story').onclick = function () { S.tap(); haptic(); storyTree(d); }; }
      // the same account, opened in the phone's browser on archa.site
      if ($('#onweb')) { $('#onweb').onclick = function () { S.tap(); http('POST', '/api/web/link').then(function (r) { tg.openLink(r.url); }).catch(fail); }; }
      $('#insta').onclick = function () { S.tap(); haptic(); instaShare(d, this); };
      if ($('#chpost')) { $('#chpost').onclick = function () { S.tap(); haptic(); chanSheet(); }; }
      // in a browser the share list only opens if it follows the tap right away: get the picture ready now
      setTimeout(function () { storyFile(d).catch(function () {}); }, 300);
      $('#copy').onclick = function () { copyLink(d.link); };
      $('#down').onclick = function () { confirmDown(code); };
      bindTgConnect('owner', code);
      if (v2) { rgMiniBind(function () { ownerView(code); }); } else { rgCardBind(function () { ownerView(code); }); }
      $('#mkcard').onclick = function () { S.tap(); haptic(); cardMaker(); };
      qbBind();
      $('#lvcard').onclick = function () { S.tap(); haptic(); levelSheet(d); };
      topMiniBind(d, function () { ownerView(code); });
      if ($('#mail')) { $('#mail').onclick = function () { S.tap(); haptic(); lettersGo(function () { Mo.letterBox(); }); }; }
      if (Pay) { Pay.skinBind(p, d); }
      levelUpCheck(d);
      if (fresh) { setTimeout(function () { freshShare(d); }, 900); }
      else if (firstScreen) { rgAsk(); }
      firstScreen = false;
    }).catch(fail);
  }
  // "Qayerdansan?": once, when someone comes back to their tree (never right after making it, when sending matters
  // most), if they haven't picked a region. "Later" closes it for good; the regions card stays for later.
  var firstScreen = true;
  function rgAsk() {
    if (!rgCanPick() || me.user.region || !me.tree) { return; }
    var asked = false; try { asked = !!localStorage.getItem('archa_rgask'); localStorage.setItem('archa_rgask', '1'); } catch (e) { asked = true; }
    if (asked) { return; }
    setTimeout(function () {
      if (document.querySelector('.modal, .cardmk') || viewCode !== me.tree) { return; } // something else is open: not now
      api.event('rg_ask');
      rgPickSheet(t('rg.ask'));
    }, 2500);
  }

  // ── rounds and swapping ────────────────────────────────────────────────────
  // Nobody played yet: the owner can swap the questions (same link). Someone played: Round 2 is a new tree with new
  // questions under the same owner; the old round keeps its board and its link leads new friends to the new round.
  function roundNo(d) { return Number(d.tree.round) || 1; }
  function roundChip(d) { return roundNo(d) > 1 || d.tree.next ? ' <span class="rchip">' + t('round.chip', { r: roundNo(d) }) + '</span>' : ''; }
  function roundHtml(d) {
    var r = roundNo(d), h = '';
    if (d.tree.next) {
      return '<div class="round-box old"><p>' + t('round.old', { r: r, n: r + 1 }) + '</p><button class="btn green" id="rnext">' + t('round.toNew', { n: r + 1 }) + '</button></div>';
    }
    if (d.tree.canSwap) { h += '<button class="btn ghost-card" id="rswap">' + t('swap.btn') + '</button>'; }
    else if (d.board.length) { h += '<button class="btn ghost-card glow" id="rnew">' + t('round.btn', { r: r + 1 }) + '</button>'; }
    if (d.tree.prev) { h += '<button class="link" id="rprev">' + t('round.prev', { r: r - 1 }) + '</button>'; }
    return h ? '<div class="round-box">' + h + '</div>' : '';
  }
  function roundBind(d) {
    var r = roundNo(d), seen = (d.tree.used || []).concat(d.tree.questions || []);
    var o = { name: d.tree.ownerName, code: d.tree.code, exclude: seen };
    if ($('#rnext')) { $('#rnext').onclick = function () { S.tap(); haptic(); ownerView(d.tree.next); }; }
    if ($('#rprev')) { $('#rprev').onclick = function () { S.tap(); ownerView(d.tree.prev); }; }
    if ($('#rswap')) { $('#rswap').onclick = function () { S.tap(); haptic(); api.event('swap_open'); o.mode = 'swap'; createCount(o); }; }
    if ($('#rnew')) { $('#rnew').onclick = function () { S.tap(); haptic(); api.event('round_open', String(r + 1)); o.mode = 'round'; o.round = r + 1; createCount(o); }; }
  }

  /** The owner fixes their answers: same questions, friends are re-scored and keep their wishes. */
  function editAnswers(d) {
    current = function () { editAnswers(d); }; back(function () { ownerView(d.tree.code); });
    var picked = d.tree.mine.slice();
    var p = frame('quiz');
    tree.lightAll(0); tree.star(true); tree.decorateAll();
    p.innerHTML = '<h2>' + t('edit.title') + '</h2><p class="sub">' + t('edit.note') + '</p>' +
      d.tree.questions.map(function (id, i) {
        var q = qText(id, d.tree.ownerName);
        return '<div class="eq"><div class="eq-q">' + (i + 1) + '. ' + q.q + '</div><div class="eq-o">' +
          q.o.map(function (o, k) { return '<button class="chipo' + (picked[i] === k ? ' on' : '') + '" data-i="' + i + '" data-k="' + k + '">' + esc(o) + '</button>'; }).join('') + '</div></div>';
      }).join('') +
      '<button class="btn" id="save">' + t('edit.save') + '</button><button class="link" id="cancel">' + t('down.keep') + '</button>';
    [].forEach.call(p.querySelectorAll('.chipo'), function (b) {
      b.onclick = function () {
        var i = Number(b.getAttribute('data-i')); picked[i] = Number(b.getAttribute('data-k')); S.tap(); haptic();
        [].forEach.call(p.querySelectorAll('.chipo[data-i="' + i + '"]'), function (x) { x.classList.toggle('on', x === b); });
      };
    });
    $('#cancel').onclick = function () { ownerView(d.tree.code); };
    $('#save').onclick = function () {
      this.disabled = true;
      api.setAnswers(d.tree.code, picked).then(function () { cardCache = {}; S.bell(8); haptic('ok'); toast(t('edit.saved')); ownerView(d.tree.code); }).catch(fail);
    };
  }

  /** The tree is ready: the moment to send it, so it opens on its own instead of waiting for a tap on a button.
   *  One clear job: get 3 friends to play (that's the 🥈 Silver tree). Story stays; the other ways sit behind "other ways".
   *  (41% of trees never got a single friend while this window offered five equal choices.) */
  function freshShare(d) {
    var m = document.createElement('div'); m.className = 'modal';
    var n = (d.board || []).length, k = LV[1].min;
    var dots = Array.apply(null, Array(k)).map(function (_, i) { return '<i class="' + (i < n ? 'on' : '') + '">' + (i < n ? '✓' : i + 1) + '</i>'; }).join('');
    m.innerHTML = '<div class="sheet"><div class="big-ball">🎄</div><h2>' + t('fresh.title') + '</h2><p class="sub">' + t('fresh.sub3') + '</p>' +
      '<div class="pay-dots fresh-dots">' + dots + '</div>' +
      (tg ? '<button class="btn" id="fs1">' + t('fresh.send3') + '</button><div style="height:12px"></div><button class="btn insta" id="fs5">' + t('insta.btn') + '</button>'
          : '<button class="btn insta" id="fs5">' + t('insta.btn') + '</button><div style="height:12px"></div><button class="btn" id="fs1">' + t('web.share') + '</button>') +
      '<button class="link" id="fsm">' + t('fresh.more') + ' ▾</button>' +
      '<div class="minor" id="fsmore" hidden>' + (tg ? '<button id="fs2">' + t('owner.story') + '</button><span>·</span>' : '') + '<button id="fs3">' + t('owner.copy') + '</button>' +
      (tg && api.chans ? '<span>·</span><button id="fs6">' + t('ch.short') + '</button>' : '') + '</div>' +
      '<button class="link" id="fs4">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    S.star();
    var close = function () { m.remove(); };
    $('#fs1', m).onclick = function () { S.tap(); close(); shareTree(d); };
    $('#fsm', m).onclick = function () { S.tap(); this.hidden = true; $('#fsmore', m).hidden = false; };
    if ($('#fs2', m)) { $('#fs2', m).onclick = function () { S.tap(); close(); storyTree(d); }; }
    $('#fs3', m).onclick = function () { close(); copyLink(d.link); };
    $('#fs5', m).onclick = function () { S.tap(); close(); instaShare(d); };
    if ($('#fs6', m)) { $('#fs6', m).onclick = function () { S.tap(); close(); chanSheet(); }; }
    $('#fs4', m).onclick = close;
    m.onclick = function (e) { if (e.target === m) { close(); } };
  }

  /** 📢 The tree in your own channel. "Choose a channel" opens Telegram's own picker, which adds the bot with only the
   *  rights it needs; the server posts the tree the moment the bot lands, and this sheet notices and says so.
   *  Channels the bot is already in are one tap each. */
  function chanSheet() {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><div class="big-ball">📢</div><h2>' + t('ch.title') + '</h2><p class="sub">' + t('ch.sub') + '</p>' +
      '<div id="chl"></div><button class="btn" id="chadd">' + t('ch.add') + '</button><p class="small">' + t('ch.note') + '</p>' +
      '<button class="link" id="chx">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    var alive = true, known = null, addUrl = null, poll = null, polls = 0;
    function close() { alive = false; clearInterval(poll); document.removeEventListener('visibilitychange', onVis); m.remove(); }
    function draw(list) {
      var box = $('#chl', m); if (!box) { return; }
      box.innerHTML = list.filter(function (c) { return c.can; }).map(function (c) {
        return '<button class="btn ghost-card chp" style="margin-bottom:12px" data-id="' + c.id + '">📢 ' + esc(c.title) + (c.posted ? ' · ' + t('ch.posted') : '') + '</button>';
      }).join('');
      [].forEach.call(box.querySelectorAll('.chp'), function (b) { b.onclick = function () { S.tap(); haptic(); postTo(Number(b.getAttribute('data-id')), b); }; });
    }
    function load() {
      return api.chans().then(function (r) {
        if (!alive) { return; }
        addUrl = r.add;
        var before = known; known = {};
        r.channels.forEach(function (c) { known[c.id] = c.posted; });
        // posted while the person was in Telegram's channel picker: say so here too
        var fresh = before ? r.channels.filter(function (c) { return c.posted && !before[c.id]; }) : [];
        if (fresh.length) { clearInterval(poll); S.star(); haptic('ok'); toast(t('ch.done', { c: fresh[0].title })); }
        draw(r.channels);
      }).catch(function () {});
    }
    function postTo(id, b) {
      b.disabled = true;
      api.chanPost(id).then(function (r) {
        if (r.ok) { S.star(); haptic('ok'); toast(t('ch.done', { c: r.title })); return load(); }
        b.disabled = false; haptic('error');
        toast(t(r.why === 'admin' ? 'ch.notAdmin' : r.why === 'soon' ? 'ch.soon' : 'ch.fail'));
      }).catch(function (e) { b.disabled = false; fail(e); });
    }
    function onVis() { if (!document.hidden && alive) { load(); } }
    document.addEventListener('visibilitychange', onVis);
    $('#chadd', m).onclick = function () {
      S.tap(); haptic();
      var go = function (url) { try { tg.openTelegramLink(url); } catch (e) { window.open(url, '_blank'); } };
      var p = api.chanIntent();
      if (addUrl) { go(addUrl); } else { p.then(function (r) { go(r.add); }).catch(fail); }
      // the app can stay on screen behind Telegram's picker (desktop): look again every few seconds for two minutes
      clearInterval(poll); polls = 0;
      poll = setInterval(function () { if (!alive || ++polls > 40) { return clearInterval(poll); } load(); }, 3000);
    };
    $('#chx', m).onclick = close;
    m.onclick = function (e) { if (e.target === m) { close(); } };
    load();
  }

  function copyLink(link) {
    var done = function () { toast(t('copied')); haptic('ok'); api.event('copy_link', (link.match(/startapp=([A-Za-z0-9]+)/) || [])[1]); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(link).then(done, function () { toast(link); }); }
    else { toast(link); }
  }

  /** Instagram Story: copy the tree link right away (inside the tap), then hand the Story picture to the phone:
   *  the phone's share sheet where it can (→ Instagram → Stories), otherwise save it, plus 3 short steps for the Link sticker.
   *  Instagram doesn't let any app place the link sticker itself, so pasting it stays a manual step. */
  function silentCopy(text) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); }); } } catch (e) {}
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var a = document.createElement('textarea'); a.value = text; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.appendChild(a); a.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} a.remove(); return ok;
  }
  /** Instagram Story: the picture always opens full screen first. From there: a screenshot (works on every
   *  phone and browser), or one button that hands the picture to the phone (Android: Instagram → Stories;
   *  iPhone: Save Image). No share menu pops up by itself, so nobody gets stuck in it. */
  function instaShare(d, btn, friend) {
    var copied = silentCopy(d.webLink || d.link);
    if (btn) { btn.disabled = true; }
    api.event(friend ? 'insta_friend' : 'insta', d.tree.code);
    storyFile(d, friend).then(function (got) {
      if (btn) { btn.disabled = false; }
      shotView(d, { path: got.dataUrl }, copied, got.file);
    }).catch(function (e) { if (btn) { btn.disabled = false; } fail(e); });
  }
  /** One screen for the whole thing: the picture on top, a card under it. First the card has one button,
   *  "save the picture"; after saving, the same card turns into the 2 steps and "open Instagram Story". */
  function shotView(d, img, copied, file) {
    var ua = navigator.userAgent;
    var ios = (tg && tg.platform === 'ios') || /iPhone|iPad|iPod/.test(ua);
    var igAndroid = !tg && /Android/.test(ua) && /Instagram|FBAN|FBAV/.test(ua); // Instagram's own browser can't download
    var v = document.createElement('div'); v.className = 'shot';
    v.innerHTML = '<div class="shot-pic"><img src="' + esc(img.path || img.url) + '" alt=""></div><div class="shot-card" id="shc"></div>';
    document.body.appendChild(v);
    requestAnimationFrame(function () { v.classList.add('in'); });
    var card = $('#shc', v);
    var close = function () { v.classList.remove('in'); setTimeout(function () { v.remove(); }, 220); };
    function step1() {
      card.innerHTML = (igAndroid ? '<p class="shot-note">' + t('insta.holdHint') + '</p>' : '') +
        '<button class="btn insta" id="shs">' + (igAndroid ? t('insta.savedBtn') : t('insta.saveBtn')) + '</button>' +
        '<button class="link" id="shx">' + t('insta.close') + '</button>';
      $('#shx', v).onclick = close;
      $('#shs', v).onclick = function () {
        S.tap(); haptic(); api.event('insta_save', d.tree.code);
        if (igAndroid) { return step2(); } // saved by holding the picture
        if (ios && file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: '' }).then(step2, function () {}); // iPhone: "Save Image"
        }
        if (tg) { // Android Telegram saves files itself
          var b = this; b.disabled = true;
          return cardFor(d, 'ig').then(function (x) { b.disabled = false; saveImage(x.url); step2(); }).catch(function (e) { b.disabled = false; fail(e); });
        }
        var a = document.createElement('a'); a.href = img.path || img.url; a.download = 'archa-story.jpg'; // Android browser
        document.body.appendChild(a); a.click(); a.remove();
        step2();
      };
    }
    function step2() {
      haptic('ok');
      card.classList.add('swap');
      setTimeout(function () {
        card.innerHTML = '<p class="shot-done">' + t('insta.savedToast') + '</p>' +
          '<ol class="insta-steps"><li>' + t('insta.s2') + '</li><li>' + t('insta.s3') + '</li></ol>' +
          // the link they paste into the sticker: shown, and one tap copies it again (some phones block the automatic copy)
          '<button class="shot-link" id="shl"><span>' + esc(d.webLink || d.link) + '</span><b>' + (copiedOk ? t('insta.copied') : t('insta.copy')) + '</b></button>' +
          '<button class="btn insta" id="sho">' + t('insta.open') + '</button>' +
          '<button class="link" id="shx">' + t('insta.done') + '</button>';
        card.classList.remove('swap');
        $('#shx', v).onclick = close;
        $('#shl', v).onclick = function () {
          var el = this;
          silentCopy(d.webLink || d.link).then(function (y) { el.querySelector('b').textContent = y ? t('insta.copied') : t('insta.copy'); if (y) { haptic('ok'); toast(t('copied')); } });
        };
        $('#sho', v).onclick = function () {
          haptic(); silentCopy(d.webLink || d.link); api.event('insta_open', d.tree.code);
          var ig = location.origin + '/ig';
          if (tg) { tg.openLink(ig); } else { location.href = ig; }
        };
      }, 160);
    }
    var copiedOk = false;
    copied.then(function (y) { copiedOk = !!y; }); // the link is already being copied
    step1();
  }
  /** The Instagram Story picture, made on the phone (no upload) once per tree state and kept,
   *  so the share list opens the moment the button is tapped (iOS refuses a share that comes late). */
  function storyFile(d, friend) {
    var key = (friend ? 'igf' : 'ig') + d.tree.code + ':' + d.board.length;
    if (!cardCache[key]) {
      cardCache[key] = renderCard(d, 'ig', friend).then(function (dataUrl) {
        var bin = atob(dataUrl.split(',')[1]), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) { arr[i] = bin.charCodeAt(i); }
        var file = typeof File === 'function' ? new File([arr], 'archa-story.jpg', { type: 'image/jpeg' }) : null;
        return { dataUrl: dataUrl, file: file };
      });
      cardCache[key].catch(function () { delete cardCache[key]; });
    }
    return cardCache[key];
  }
  function saveImage(url) {
    try { if (tg && tg.downloadFile && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0')) { tg.downloadFile({ url: url, file_name: 'archa-story.jpg' }); return; } } catch (e) {}
    if (tg) { tg.openLink(url); } else { window.open(url, '_blank'); }
  }

  // ── New Year Letters: share your own box to Instagram Story (Dec 2026) ──
  // Same save → open Instagram → paste the link sticker walk as the tree's own Instagram share just above, kept as
  // a separate copy on purpose: it needs none of the tree's board/state, just the letter count, and this way a
  // mistake here can't touch the tree share that's been running fine since launch.
  var letterCardCache = {};
  var MAILBIG = '<svg viewBox="0 0 64 74" xmlns="http://www.w3.org/2000/svg"><rect x="22" y="54" width="20" height="18" rx="2" fill="#6b3f1f"/><path d="M6 26 Q6 6 32 6 Q58 6 58 26 L58 56 L6 56 Z" fill="#e0313b" stroke="#7d1714" stroke-width="2"/>' +
    '<path d="M6 26 Q6 6 32 6 Q58 6 58 26" fill="none" stroke="#ff8a8f" stroke-width="3" opacity=".6"/><rect x="16" y="22" width="32" height="5" rx="2.5" fill="#5a0f15"/>' +
    '<g transform="translate(19 8) rotate(-8)"><rect width="26" height="17" rx="2" fill="#fff6e5" stroke="#d9b98a"/><path d="M0 0 L13 10 L26 0" fill="none" stroke="#d9b98a" stroke-width="1.5"/><circle cx="13" cy="10" r="3.2" fill="#e0313b"/></g>' +
    '<text x="32" y="46" text-anchor="middle" font-size="12" font-weight="900" fill="#ffe9b0" font-family="Nunito, sans-serif">2027</text></svg>';
  /** The shareable picture: same night-sky/stars look as the tree's Story card, a big mailbox instead of the tree,
   *  and the letter count instead of the board. Made on the phone, like the tree's version, so sharing is instant. */
  function renderLetterCard(n, ownerName) {
    var Wc = 1080, Hc = 1920, F = 'Nunito, system-ui, sans-serif';
    var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('900 80px Nunito'), document.fonts.load('800 40px Nunito')]).catch(function () {}) : Promise.resolve();
    return fonts.then(function () { return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = Wc; c.height = Hc;
        var x = c.getContext('2d');
        var g = x.createLinearGradient(0, 0, 0, Hc); g.addColorStop(0, '#1d3a66'); g.addColorStop(.5, '#13294d'); g.addColorStop(1, '#0a1730');
        x.fillStyle = g; x.fillRect(0, 0, Wc, Hc);
        var glow = x.createRadialGradient(Wc / 2, 820, 40, Wc / 2, 820, 650);
        glow.addColorStop(0, 'rgba(255,205,110,.28)'); glow.addColorStop(1, 'rgba(255,205,110,0)');
        x.fillStyle = glow; x.fillRect(0, 0, Wc, Hc);
        for (var i = 0; i < 110; i++) { x.fillStyle = 'rgba(255,255,255,' + (0.25 + Math.random() * .6) + ')'; x.beginPath(); x.arc(Math.random() * Wc, Math.random() * Hc, Math.random() * 2.6 + .8, 0, 7); x.fill(); }
        x.textAlign = 'center';
        function pill(cx, cy, w, h, fill, stroke, dash) {
          x.save(); x.beginPath(); if (x.roundRect) { x.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); } else { x.rect(cx - w / 2, cy - h / 2, w, h); }
          if (fill) { x.fillStyle = fill; x.fill(); }
          if (stroke) { x.strokeStyle = stroke; x.lineWidth = 3; if (dash) { x.setLineDash(dash); } x.stroke(); }
          x.restore();
        }
        pill(Wc / 2, 150, 420, 66, 'rgba(255,201,60,.12)', '#ffc93c');
        x.fillStyle = '#ffc93c'; x.font = '800 34px ' + F; x.fillText(t('nl.storyTag'), Wc / 2, 162);
        // the owner's name as the headline, exactly like the tree card's "{n}ning archasi" (owner.title) above its
        // own tree: a box with no name on it could be anyone's, and a name is what makes a friend tap through
        x.fillStyle = '#fff'; x.font = '900 92px ' + F;
        x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowOffsetY = 5;
        x.fillText(t('nl.storyOwner', { n: ownerName || '' }), Wc / 2, 700, Wc - 90);
        x.shadowColor = 'transparent';
        x.fillStyle = '#ffc93c'; x.font = '800 48px ' + F;
        x.fillText(n ? t('nl.storyTitleN', { n: n }) : t('nl.storyTitle0'), Wc / 2, 780, Wc - 90);
        x.drawImage(img, Wc / 2 - 260, 860, 520, 594);
        pill(Wc / 2, 1476, 660, 116, 'rgba(255,255,255,.07)', 'rgba(255,201,60,.8)', [16, 12]);
        x.fillStyle = '#ffc93c'; x.font = '900 42px ' + F; x.fillText(t('story.linkHere'), Wc / 2, 1491);
        x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '800 32px ' + F; x.fillText('archa.site', Wc / 2, 1578);
        resolve(c.toDataURL('image/jpeg', .82));
      };
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(MAILBIG);
    }); });
  }
  function letterStoryFile(n, ownerName) {
    var key = 'nl:' + n + ':' + ownerName;
    if (!letterCardCache[key]) {
      letterCardCache[key] = renderLetterCard(n, ownerName).then(function (dataUrl) {
        var bin = atob(dataUrl.split(',')[1]), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) { arr[i] = bin.charCodeAt(i); }
        var file = typeof File === 'function' ? new File([arr], 'archa-letters.jpg', { type: 'image/jpeg' }) : null;
        return { dataUrl: dataUrl, file: file };
      });
      letterCardCache[key].catch(function () { delete letterCardCache[key]; });
    }
    return letterCardCache[key];
  }
  // a hosted copy, only for Telegram Android's tg.downloadFile (it needs a real url, not a data: one)
  function letterCardUrl(n, ownerName) {
    var key = 'nlu:' + n + ':' + ownerName;
    if (!letterCardCache[key]) { letterCardCache[key] = renderLetterCard(n, ownerName).then(function (d) { return api.image(d); }); letterCardCache[key].catch(function () { delete letterCardCache[key]; }); }
    return letterCardCache[key];
  }
  function letterShotView(link, img, copied, file, n, ownerName) {
    var ua = navigator.userAgent;
    var ios = (tg && tg.platform === 'ios') || /iPhone|iPad|iPod/.test(ua);
    var igAndroid = !tg && /Android/.test(ua) && /Instagram|FBAN|FBAV/.test(ua);
    var v = document.createElement('div'); v.className = 'shot';
    v.innerHTML = '<div class="shot-pic"><img src="' + esc(img.path || img.url) + '" alt=""></div><div class="shot-card" id="shc"></div>';
    document.body.appendChild(v);
    requestAnimationFrame(function () { v.classList.add('in'); });
    var card = $('#shc', v);
    var close = function () { v.classList.remove('in'); setTimeout(function () { v.remove(); }, 220); };
    function step1() {
      card.innerHTML = (igAndroid ? '<p class="shot-note">' + t('insta.holdHint') + '</p>' : '') +
        '<button class="btn insta" id="shs">' + (igAndroid ? t('insta.savedBtn') : t('insta.saveBtn')) + '</button>' +
        '<button class="link" id="shx">' + t('insta.close') + '</button>';
      $('#shx', v).onclick = close;
      $('#shs', v).onclick = function () {
        S.tap(); haptic(); api.event('nl_story_save');
        if (igAndroid) { return step2(); }
        if (ios && file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: '' }).then(step2, function () {});
        }
        if (tg) {
          var b = this; b.disabled = true;
          return letterCardUrl(n, ownerName).then(function (x) { b.disabled = false; saveImage(x.url); step2(); }).catch(function (e) { b.disabled = false; fail(e); });
        }
        var a = document.createElement('a'); a.href = img.path || img.url; a.download = 'archa-letters.jpg';
        document.body.appendChild(a); a.click(); a.remove();
        step2();
      };
    }
    function step2() {
      haptic('ok');
      card.classList.add('swap');
      setTimeout(function () {
        card.innerHTML = '<p class="shot-done">' + t('insta.savedToast') + '</p>' +
          '<ol class="insta-steps"><li>' + t('insta.s2') + '</li><li>' + t('insta.s3') + '</li></ol>' +
          '<button class="shot-link" id="shl"><span>' + esc(link) + '</span><b>' + (copiedOk ? t('insta.copied') : t('insta.copy')) + '</b></button>' +
          '<button class="btn insta" id="sho">' + t('insta.open') + '</button>' +
          '<button class="link" id="shx">' + t('insta.done') + '</button>';
        card.classList.remove('swap');
        $('#shx', v).onclick = close;
        $('#shl', v).onclick = function () {
          var el = this;
          silentCopy(link).then(function (y) { el.querySelector('b').textContent = y ? t('insta.copied') : t('insta.copy'); if (y) { haptic('ok'); toast(t('copied')); } });
        };
        $('#sho', v).onclick = function () {
          haptic(); silentCopy(link); api.event('nl_story_open');
          var ig = location.origin + '/ig';
          if (tg) { tg.openLink(ig); } else { location.href = ig; }
        };
      }, 160);
    }
    var copiedOk = false;
    copied.then(function (y) { copiedOk = !!y; });
    step1();
  }
  /** box: the /api/letters response (box() in src/letters.js): box.n is the count, box.link the bot's own t.me
   *  link, which we don't use here (archa.site/?t=ny<id> works for everyone, in Telegram or not). */
  function shareLetters(box, btn) {
    var link = location.origin + '/?t=ny' + (me.user && me.user.id);
    var ownerName = (me.user && me.user.name) || '';
    var copied = silentCopy(link);
    if (btn) { btn.disabled = true; }
    api.event('nl_story', null, { n: box.n });
    letterStoryFile(box.n, ownerName).then(function (got) {
      if (btn) { btn.disabled = false; }
      letterShotView(link, { path: got.dataUrl }, copied, got.file, box.n, ownerName);
    }).catch(function (e) { if (btn) { btn.disabled = false; } fail(e); });
  }

  // file: the story picture when the phone's share sheet works (the button sends it straight into
  // Instagram's story editor again); null when it was saved to the gallery instead.
  function instaSteps(d, copied, file, shot) {
    var viaSheet = !!file;
    // iPhone: Telegram gives the share list a file, and iOS leaves Instagram out of it.
    // There the route is: Save Image → our button opens Instagram's story camera → newest photo.
    var ios = (tg && tg.platform === 'ios') || /iPhone|iPad|iPod/.test(navigator.userAgent);
    copied.then(function (ok) {
      var m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<div class="sheet"><h2>' + t('insta.title') + '</h2>' +
        '<ol class="insta-steps">' + (shot ? '<li>' + t('insta.shot1') + '</li>' : viaSheet && ios ? '<li>' + t('insta.ios2') + '</li>' : viaSheet ? '' : '<li>' + t('insta.s2') + '</li>') + '<li>' + t('insta.s3') + '</li></ol>' +
        '<div class="adm-link" id="il">' + esc(d.webLink || d.link) + '</div>' +
        '<button class="btn green" id="ic">' + (ok ? t('insta.copied') : t('insta.copy')) + '</button><div style="height:12px"></div>' +
        '<button class="btn insta" id="io">' + t('insta.open') + '</button>' +
        '<button class="link" id="ix">' + t('insta.done') + '</button></div>';
      document.body.appendChild(m);
      $('#ic', m).onclick = function () { var b = this; silentCopy(d.webLink || d.link).then(function (y) { b.textContent = y ? t('insta.copied') : t('insta.copy'); if (y) { haptic('ok'); } }); };
      $('#io', m).onclick = function () {
        haptic();
        silentCopy(d.webLink || d.link);
        // best: the picture goes straight into Instagram's story editor through the share sheet
        if (file && navigator.share && !ios) { navigator.share({ files: [file], title: '' }).catch(function () {}); return; }
        // otherwise: open Instagram's story camera (the picture is already in the gallery)
        var ig = location.origin + '/ig';
        if (tg) { tg.openLink(ig); } else { location.href = ig; }
      };
      $('#ix', m).onclick = function () { m.remove(); };
      m.onclick = function (e) { if (e.target === m) { m.remove(); } };
    });
  }

  function confirmDown(code) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><div class="big-ball">🎄</div><p class="sub" style="font-size:17px;color:var(--ink)">' + t('down.confirm') + '</p>' +
      '<button class="btn green" id="keep">' + t('down.keep') + '</button><div style="height:12px"></div><button class="btn red" id="yes">' + t('down.yes') + '</button></div>';
    m.onclick = function (e) { if (e.target === m || e.target.id === 'keep') { m.remove(); } };
    document.body.appendChild(m);
    $('#yes', m).onclick = function () {
      api.del(code).then(function () { m.remove(); me.tree = null; rememberTree(null); cardCache = {}; home(); }).catch(fail);
    };
  }

  // ── sharing: a picture card → Telegram's share sheet / Stories ─────────────
  function cardFor(d, story) {
    var key = 'v5' + (story === 'ig' ? 'i' : story ? 's' : 'p') + d.tree.code + ':' + d.board.length + ':' + I18N.get();
    if (cardCache[key]) { return Promise.resolve(cardCache[key]); }
    return renderCard(d, story).then(function (data) { return api.image(data); }).then(function (img) { cardCache[key] = img; return img; });
  }

  /** The share / Story picture. No friends' names: it can be seen by anyone, so baubles stay plain glass. */
  // friend: a player's own story ('I know Nurbek 9/10, and you?') linking to the same tree
  function renderCard(d, story, friend) {
    var ig = story === 'ig'; friend = friend && d.you;
    var Wc = 1080, Hc = story ? 1920 : 1350, F = 'Nunito, system-ui, sans-serif';
    var svg = tree.svg.cloneNode(true);
    svg.querySelectorAll('.xfx, .xname, .xball-ring, .xanim, .xrays').forEach(function (n) { n.remove(); }); // .xanim: only makes sense moving
    svg.setAttribute('viewBox', '0 0 ' + ArchaTree.W + ' ' + ArchaTree.H);
    var L = ig ? { pill: 300, title: 425, sub: 497, top: 540, th: 800, stat: 1398, cta: 0, link: 1476, foot: 1578 }
          : story ? { pill: 150, title: 290, sub: 370, top: 430, th: 1080, stat: 1610, cta: 1700, foot: 1872 }
                  : { pill: 0, title: 118, sub: 190, top: 232, th: 900, stat: 1218, cta: 0, foot: 1306 };
    var th = L.th, tw = th * ArchaTree.W / ArchaTree.H;
    svg.setAttribute('width', tw); svg.setAttribute('height', th);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    var xml = new XMLSerializer().serializeToString(svg);
    var n = d.board.length;
    var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('900 80px Nunito'), document.fonts.load('800 40px Nunito')]).catch(function () {}) : Promise.resolve();
    return fonts.then(function () { return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = Wc; c.height = Hc;
        var x = c.getContext('2d');
        var g = x.createLinearGradient(0, 0, 0, Hc); g.addColorStop(0, '#1d3a66'); g.addColorStop(.5, '#13294d'); g.addColorStop(1, '#0a1730');
        x.fillStyle = g; x.fillRect(0, 0, Wc, Hc);
        var glow = x.createRadialGradient(Wc / 2, L.top + th * .45, 40, Wc / 2, L.top + th * .45, th * .62);
        glow.addColorStop(0, 'rgba(255,205,110,.28)'); glow.addColorStop(1, 'rgba(255,205,110,0)');
        x.fillStyle = glow; x.fillRect(0, 0, Wc, Hc);
        for (var i = 0; i < 110; i++) { x.fillStyle = 'rgba(255,255,255,' + (0.25 + Math.random() * .6) + ')'; x.beginPath(); x.arc(Math.random() * Wc, Math.random() * Hc, Math.random() * 2.6 + .8, 0, 7); x.fill(); }
        x.textAlign = 'center';
        function pill(cx, cy, w, h, fill, stroke, dash) {
          x.save(); x.beginPath(); if (x.roundRect) { x.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); } else { x.rect(cx - w / 2, cy - h / 2, w, h); }
          if (fill) { x.fillStyle = fill; x.fill(); }
          if (stroke) { x.strokeStyle = stroke; x.lineWidth = 3; if (dash) { x.setLineDash(dash); } x.stroke(); }
          x.restore();
        }
        if (L.pill && !friend) { pill(Wc / 2, L.pill, 360, 66, 'rgba(255,201,60,.12)', '#ffc93c'); x.fillStyle = '#ffc93c'; x.font = '800 34px ' + F; x.fillText(t('story.badge'), Wc / 2, L.pill + 12); }
        if (friend) { x.fillStyle = '#ffc93c'; x.font = '900 120px ' + F; x.fillText(ptsOf(d.you) + '/' + ofOf(d), Wc / 2, L.pill + 30); }
        x.fillStyle = '#fff'; x.font = '900 ' + (story ? 92 : 80) + 'px ' + F;
        x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowOffsetY = 5; x.shadowBlur = 0;
        x.fillText(friend ? t('fstory.title', { n: d.tree.ownerName, s: ptsOf(d.you), of: ofOf(d) }) : t('owner.title', { n: d.tree.ownerName }), Wc / 2, L.title, Wc - 90);
        x.shadowColor = 'transparent';
        x.fillStyle = '#ffc93c'; x.font = '800 ' + (story ? 48 : 42) + 'px ' + F;
        x.fillText(friend ? t('fstory.sub') : t('storyText'), Wc / 2, L.sub, Wc - 90);
        x.drawImage(img, (Wc - tw) / 2, L.top, tw, th);
        x.fillStyle = '#fff'; x.font = '900 ' + (story ? 50 : 44) + 'px ' + F;
        if (!friend) { x.fillText(n ? t('story.count', { c: n }) : t('story.empty'), Wc / 2, L.stat, Wc - 90); }
        var web = me.user && me.user.web, bot = web || ig ? 'archa.site' : '@' + (me.bot || 'archa_ai');
        if (L.link) {
          // the spot for Instagram's Link sticker (the sticker covers it)
          pill(Wc / 2, L.link, 660, 116, 'rgba(255,255,255,.07)', 'rgba(255,201,60,.8)', [16, 12]);
          x.fillStyle = '#ffc93c'; x.font = '900 42px ' + F; x.fillText(t('story.linkHere'), Wc / 2, L.link + 15);
          x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '800 32px ' + F; x.fillText('archa.site', Wc / 2, L.foot);
          return resolve(c.toDataURL('image/jpeg', .82));
        }
        if (L.cta && d.tree.short && !web) {
          pill(Wc / 2, L.cta + 60, 700, 150, 'rgba(255,255,255,.08)', 'rgba(255,201,60,.7)', [14, 12]);
          x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '800 36px ' + F; x.fillText(t('story.codeHow', { bot: bot }), Wc / 2, L.cta + 40);
          x.fillStyle = '#ffc93c'; x.font = '900 64px ' + F; x.fillText(String(d.tree.short), Wc / 2, L.cta + 108);
        } else if (L.cta) {
          pill(Wc / 2, L.cta + 55, 640, 120, 'rgba(255,255,255,.06)', 'rgba(255,255,255,.35)', [14, 12]); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '800 40px ' + F; x.fillText(t('story.cta'), Wc / 2, L.cta + 70);
        }
        if (!(story && d.tree.short && !web)) { x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '800 34px ' + F; x.fillText(bot + (!story && d.tree.short && !web ? ' · ' + t('story.codeShort', { c: d.tree.short }) : ''), Wc / 2, L.foot); }
        resolve(c.toDataURL('image/jpeg', .8));
      };
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    }); });
  }

  function webShare(text, link) {
    if (navigator.share) { return navigator.share({ text: text, url: link }).catch(function () {}); }
    copyLink(link);
  }
  function shareTree(d) {
    if (!tg) { return webShare(t('storyText'), d.link); }
    var btn = $('#share'); if (btn) { btn.disabled = true; }
    cardFor(d, false).catch(function () { return null; }).then(function (img) {
      return api.share({ code: d.tree.code, imageId: img && img.id, lang: I18N.get() });
    }).then(function (s) {
      if (tg.shareMessage) { tg.shareMessage(s.id); }
      else { tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(s.link) + '&text=' + encodeURIComponent(s.text)); }
    }).catch(function () {
      tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(d.link) + '&text=' + encodeURIComponent(t('storyText')));
    }).then(function () { if (btn) { btn.disabled = false; } });
  }

  function storyTree(d) {
    if (!tg || !tg.shareToStory) { return copyLink(d.link); }
    var btn = $('#story'); if (btn) { btn.disabled = true; }
    cardFor(d, true).then(function (img) {
      var u = tg.initDataUnsafe && tg.initDataUnsafe.user, premium = !!(u && u.is_premium);
      // premium gets the tappable link sticker; everyone else needs the link in the caption
      // story caption links only work for Premium; everyone else gets the bot @mention (tappable for all) and the short code
      var bot = '@' + (me.bot || 'archa_ai');
      var params = { text: premium ? t('story.caption') : (d.tree.short ? t('story.captionCode', { bot: bot, c: d.tree.short }) : t('story.caption') + ' ' + bot).slice(0, 200) };
      if (premium) { params.widget_link = { url: d.link, name: '🎄 Archa' }; }
      tg.shareToStory(img.url, params);
      api.event('story', d.tree.code);
    }).catch(fail).then(function () { if (btn) { btn.disabled = false; } });
  }

  // ── tabriknoma: a New Year greeting card for someone ───────────────────────
  // 6 designs (3 free, 3 open once 3 friends played your tree), a name, a wish, a font → a 1080×1920 picture.
  var CARD_DESIGNS = ArchaCard.DESIGNS;
  /** Names of tree styles (by number) and card designs (by id) in the app's language (public/catalog.js). */
  function shopName(kind, k) { var N = ArchaShop.NAMES[I18N.get()] || ArchaShop.NAMES.uz; return kind === 'tree' ? N.tree[k] || N.tree[0] : N.card[k] || k; }
  var CARD_FONTS = [
    { id: 'nunito', css: function (s) { return '900 ' + s + 'px Nunito, system-ui, sans-serif'; }, body: function (s) { return '700 ' + s + 'px Nunito, system-ui, sans-serif'; } },
    { id: 'classic', css: function (s) { return '800 ' + s + 'px "Playfair Display", Georgia, serif'; }, body: function (s) { return 'italic 400 ' + s + 'px Georgia, "Playfair Display", serif'; } },
    { id: 'hand', css: function (s) { return '400 ' + (s * 1.08) + 'px Lobster, cursive'; }, body: function (s) { return '700 ' + s + 'px Nunito, system-ui, sans-serif'; } }
  ];
  var CARD_UNLOCK = 3;
  var cardState = null;

  function cardFriends() {
    if (!me || !me.tree) { return Promise.resolve(0); }
    return api.tree(me.tree).then(function (d) { return d.board.length; }).catch(function () { return 0; });
  }

  function cardMaker() {
    if (tg) { // inside Telegram the cards are made in the bot chat
      api.event('card_open_bot');
      try { tg.openTelegramLink('https://t.me/' + (me.bot || 'archa_ai') + '?start=tabrik'); } catch (e) {}
      return;
    }
    if (document.querySelector('.cardmk')) { return; }
    var L = I18N.get();
    if (!cardState) { cardState = { to: '', from: (me && me.user && !me.user.anon && me.user.name) || '', design: 'night', font: 'classic', wish: 0, own: '', friends: 0 }; }
    var st = cardState;
    var v = document.createElement('div'); v.className = 'cardmk';
    v.innerHTML =
      '<div class="cm-top"><button class="chip round" id="cmb" aria-label="' + t('a11y.back') + '">‹</button><b>' + t('card.title') + '</b><span></span></div>' +
      '<div class="cm-prev"><canvas id="cmc" width="540" height="960"></canvas></div>' +
      '<div class="cm-body">' +
        '<label class="cm-l">' + t('card.to') + '</label><input class="cm-in" id="cmto" maxlength="28" placeholder="' + esc(t('card.toPh')) + '" value="' + esc(st.to) + '">' +
        '<label class="cm-l">' + t('card.design') + '</label><div class="cm-designs" id="cmd"></div>' +
        '<label class="cm-l">' + t('card.wish') + '</label><div class="cm-wishes" id="cmw"></div>' +
        '<textarea class="cm-in cm-own" id="cmown" maxlength="220" rows="3" placeholder="' + esc(t('card.ownPh')) + '"' + (st.wish === -1 ? '' : ' hidden') + '>' + esc(st.own) + '</textarea>' +
        '<label class="cm-l">' + t('card.font') + '</label><div class="cm-fonts" id="cmf"></div>' +
        '<label class="cm-l">' + t('card.from') + '</label><input class="cm-in" id="cmfrom" maxlength="28" placeholder="' + esc(t('card.fromPh')) + '" value="' + esc(st.from) + '">' +
        '<button class="btn" id="cmgo">' + t('card.make') + '</button>' +
      '</div>';
    document.body.appendChild(v);
    document.body.classList.add('cm-open');
    requestAnimationFrame(function () { v.classList.add('in'); });
    var close = function () { v.classList.remove('in'); document.body.classList.remove('cm-open'); setTimeout(function () { v.remove(); }, 200); };
    $('#cmb', v).onclick = function () { S.tap(); close(); };
    var canvas = $('#cmc', v);

    function wishes() { return ArchaCard.WISHES[L] || ArchaCard.WISHES.uz; }
    function draw() { drawCard(canvas, st, .5); }
    function renderDesigns() {
      $('#cmd', v).innerHTML = CARD_DESIGNS.map(function (d) {
        var locked = !d.free && cardOwned.indexOf(d.id) < 0; // premium: bought (on the website), or in the Telegram bot
        return '<button class="cm-dz' + (st.design === d.id ? ' on' : '') + (locked ? ' locked' : '') + '" data-d="' + d.id + '"><canvas width="108" height="192"></canvas>' +
          (locked ? '<i>🔒</i>' : d.free ? '' : '<i class="pr">★</i>') + '<span>' + esc(shopName('card', d.id)) + '</span></button>';
      }).join('');
      [].forEach.call(v.querySelectorAll('.cm-dz'), function (b) {
        var id = b.getAttribute('data-d');
        drawCard(b.querySelector('canvas'), { design: id, to: '', wish: -2, font: st.font, from: '' }, .1);
        b.onclick = function () {
          S.tap(); haptic();
          if (b.classList.contains('locked')) { return cardLocked(id, st); }
          st.design = id; renderDesigns(); draw();
        };
      });
    }
    function renderWishes() {
      $('#cmw', v).innerHTML = wishes().map(function (w, i) { return '<button class="cm-w' + (st.wish === i ? ' on' : '') + '" data-i="' + i + '">' + esc(w) + '</button>'; }).join('') +
        '<button class="cm-w own' + (st.wish === -1 ? ' on' : '') + '" data-i="-1">✍️ ' + t('card.own') + '</button>';
      [].forEach.call(v.querySelectorAll('.cm-w'), function (b) {
        b.onclick = function () {
          S.tap(); st.wish = Number(b.getAttribute('data-i'));
          $('#cmown', v).hidden = st.wish !== -1; if (st.wish === -1) { $('#cmown', v).focus(); }
          renderWishes(); draw();
        };
      });
    }
    function renderFonts() {
      $('#cmf', v).innerHTML = CARD_FONTS.map(function (f) { return '<button class="cm-f f-' + f.id + (st.font === f.id ? ' on' : '') + '" data-f="' + f.id + '">' + t('card.f.' + f.id) + '</button>'; }).join('');
      [].forEach.call(v.querySelectorAll('.cm-f'), function (b) { b.onclick = function () { S.tap(); st.font = b.getAttribute('data-f'); renderFonts(); draw(); }; });
    }
    $('#cmto', v).oninput = function () { st.to = this.value; draw(); };
    $('#cmfrom', v).oninput = function () { st.from = this.value; draw(); };
    $('#cmown', v).oninput = function () { st.own = this.value; draw(); };
    $('#cmgo', v).onclick = function () {
      if (!clean(st.to)) { $('#cmto', v).focus(); $('#cmto', v).classList.add('shake'); setTimeout(function () { var e = $('#cmto', v); if (e) { e.classList.remove('shake'); } }, 500); return toast(t('card.needTo')); }
      if (st.wish === -1 && !clean(st.own)) { $('#cmown', v).focus(); return toast(t('card.needWish')); }
      S.tap(); haptic('ok');
      var b = this; b.disabled = true;
      var big = document.createElement('canvas'); big.width = 1080; big.height = 1920;
      drawCard(big, st, 1).then(function () {
        b.disabled = false;
        api.event('card_make', null, { design: st.design, font: st.font, wish: st.wish, lang: L });
        cardResult(big.toDataURL('image/jpeg', .88), st);
      }).catch(function (e) { b.disabled = false; fail(e); });
    };
    v.rerender = function () { renderDesigns(); };
    renderDesigns(); renderWishes(); renderFonts();
    cardFonts().then(function () { draw(); renderDesigns(); });
    draw();
    cardFriends().then(function (n) { st.friends = n; renderDesigns(); });
    if (Pay && webAccount()) { Pay.load().then(function (s) { cardOwned = (s.owned && s.owned.cards) || []; renderDesigns(); }).catch(function () {}); }
  }
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  /** On the website a link to Telegram opens in a new tab (where a browser won't, in the same one). */
  function openOut(url, w) {
    w = w || null;
    if (!w) { try { w = window.open(url, '_blank'); } catch (e) { w = null; } } // null when the browser blocks it
    else { try { w.location.href = url; } catch (e) { w = null; } }
    if (!w) { location.href = url; }
  }

  // premium designs are made in the bot only: there they open after 5 friends join through your link
  var cardOwned = []; // premium designs this website visitor bought (Pay state)
  function cardLocked(id, st) {
    // the website: the same card checkout as in Telegram (an account first, if they haven't given a name yet)
    if (Pay && !tg) {
      if (document.querySelector('.modal')) { return; }
      return needAccount(st && st.from, function () { Pay.open('card:' + id, { onClose: function () { Pay.load().then(function (s) { cardOwned = (s.owned && s.owned.cards) || []; var v = document.querySelector('.cardmk'); if (v && v.rerender) { v.rerender(); } }).catch(function () {}); } }); });
    }
    if (document.querySelector('.modal.over-cm')) { return; } // already up: a second tap doesn't stack another
    api.event('card_lock_tg');
    var m = document.createElement('div'); m.className = 'modal over-cm'; // above the card maker (it covers ordinary sheets)
    m.innerHTML = '<div class="sheet"><div class="big-ball">⭐</div><h2>' + t('card.lockTitle') + '</h2><p class="sub">' + t('card.lockSub', { n: 5 }) + '</p>' +
      '<button class="btn tg" id="cl1">' + t('card.lockTg') + '</button><button class="link" id="cl2">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    $('#cl2', m).onclick = function () { m.remove(); };
    m.onclick = function (e) { if (e.target === m) { m.remove(); } };
    $('#cl1', m).onclick = function () { S.tap(); m.remove(); openOut('https://t.me/' + ((me && me.bot) || 'archa_ai') + '?start=tabrik'); };
  }


  function cardFonts() {
    if (!document.fonts || !document.fonts.load) { return Promise.resolve(); }
    return Promise.all(['900 60px Nunito', '700 40px Nunito', '800 60px "Playfair Display"', '400 60px Lobster'].map(function (f) { return document.fonts.load(f, 'Yangi Ёлка'); })).catch(function () {});
  }
  var markImg = null;
  function cardMark() {
    if (markImg) { return markImg; }
    markImg = new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = '/mark.svg'; });
    return markImg;
  }

  /** Draws a card into the canvas with the shared drawing code (the bot uses the same one). */
  function drawCard(c, st) {
    var x = c.getContext('2d');
    var go = function (mark) { ArchaCard.draw(x, c.width, c.height, { design: st.design, font: st.font, to: st.to, from: st.from, wish: st.wish, own: st.own, lang: I18N.get(), thumb: st.wish === -2 }, mark); };
    if (st.design !== 'archa') { go(null); return Promise.resolve(); }
    return cardMark().then(go);
  }

  /** The finished card: full picture, then send / story / save, and "make another". */
  function cardResult(dataUrl, st) {
    var v = document.createElement('div'); v.className = 'shot';
    v.innerHTML = '<div class="shot-pic"><img src="' + dataUrl + '" alt=""></div><div class="shot-card" id="crc"></div>';
    document.body.appendChild(v);
    requestAnimationFrame(function () { v.classList.add('in'); });
    var close = function () { v.classList.remove('in'); setTimeout(function () { v.remove(); }, 220); };
    var bin = atob(dataUrl.split(',')[1]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) { arr[i] = bin.charCodeAt(i); }
    var file = typeof File === 'function' ? new File([arr], 'tabriknoma.jpg', { type: 'image/jpeg' }) : null;
    var uploaded = null;
    function up() { if (!uploaded) { uploaded = api.image(dataUrl); uploaded.catch(function () { uploaded = null; }); } return uploaded; }
    if (tg) { up(); }
    var ig = !tg && /Instagram|FBAN|FBAV/.test(navigator.userAgent);
    var card = $('#crc', v);
    card.innerHTML = '<p class="shot-done">' + t('card.ready', { n: esc(clean(st.to)) }) + '</p>' +
      (tg ? '<button class="btn" id="cr1">' + t('card.send') + '</button><div style="height:10px"></div><button class="btn insta" id="cr2">' + t('card.story') + '</button>'
          : ig ? '<p class="shot-note">' + t('insta.holdHint') + '</p>'
          : '<button class="btn" id="cr1">' + t('card.send') + '</button>') +
      '<div class="minor"><button id="cr3">' + t('card.save') + '</button><span>·</span><button id="cr4">' + t('card.again') + '</button></div>' +
      '<button class="link" id="crx">' + t('insta.close') + '</button>';
    $('#crx', v).onclick = close;
    $('#cr4', v).onclick = function () { S.tap(); close(); };
    $('#cr3', v).onclick = function () {
      S.tap(); haptic(); api.event('card_share', null, { how: 'save' });
      if (tg) { return up().then(function (img) { saveImage(img.url); }).catch(fail); }
      var a = document.createElement('a'); a.href = dataUrl; a.download = 'tabriknoma.jpg'; document.body.appendChild(a); a.click(); a.remove();
    };
    if ($('#cr1', v)) {
      $('#cr1', v).onclick = function () {
        S.tap(); haptic();
        var b = this; b.disabled = true;
        api.event('card_share', null, { how: tg ? 'telegram' : 'web' });
        if (!tg) {
          var text = t('card.shareText');
          if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], text: text }).catch(function () {}).then(function () { b.disabled = false; }); return; }
          b.disabled = false; return $('#cr3', v).onclick();
        }
        up().then(function (img) { return api.share({ card: clean(st.to).slice(0, 28), imageId: img.id, lang: I18N.get() }); })
          .then(function (s) { if (tg.shareMessage) { tg.shareMessage(s.id); } else { tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(s.link) + '&text=' + encodeURIComponent(s.text)); } })
          .catch(fail).then(function () { b.disabled = false; });
      };
    }
    if ($('#cr2', v)) {
      $('#cr2', v).onclick = function () {
        S.tap(); haptic(); api.event('card_share', null, { how: 'story' });
        if (!tg.shareToStory) { return $('#cr3', v).onclick(); }
        var b = this; b.disabled = true;
        up().then(function (img) { tg.shareToStory(img.url, { text: t('card.storyText') + ' @' + (me.bot || 'archa_ai') }); }).catch(fail).then(function () { b.disabled = false; });
      };
    }
  }

  // ── friend ────────────────────────────────────────────────────────────────
  // ── web ↔ Telegram ─────────────────────────────────────────────────────────
  /** Website players can't get messages from us: after they get something (their tree, a result),
   *  offer Telegram with a reason. Never a wall: the game goes on either way. */
  function webAccount() { return !tg && me && me.user && !me.user.anon && !(me.user.id > 0); }
  function tgConnectHtml(kind, n) {
    if (!webAccount()) { return ''; }
    var txt = kind === 'owner' ? (n > 0 ? t('tgc.ownerN', { n: '<b>' + n + '</b>' }) : t('tgc.owner')) : t('tgc.friend');
    return '<div class="tg-connect"><i><svg viewBox="0 0 24 24" width="18" height="18"><path fill="#fff" d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13.2l-4.8-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3z"/></svg></i>' +
      '<span>' + txt + '</span><button id="tgc">' + t('tgc.btn') + '</button></div>';
  }
  /** Right after a website player's first game: one clear sheet offering to keep everything in Telegram (once per browser). */
  function tgPushSheet(code) {
    if (!webAccount() || stored('archa_tgp') || document.querySelector('.modal')) { return; }
    store('archa_tgp', '1');
    api.event('tgp_show', code);
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><div class="big-ball">✈️</div><h2>' + t('tgp.title') + '</h2><p class="sub">' + t('tgp.sub') + '</p>' +
      '<button class="btn tg" id="tp1">' + t('tgp.btn') + '</button><button class="link" id="tp2">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    $('#tp1', m).onclick = function () { S.tap(); haptic(); api.event('tgc_tap_sheet', code); m.remove(); tgLogin(); };
    $('#tp2', m).onclick = function () { m.remove(); };
    m.onclick = function (e) { if (e.target === m) { m.remove(); } };
  }
  function bindTgConnect(kind, code) {
    var b = $('#tgc'); if (!b) { return; }
    b.onclick = function () { S.tap(); haptic(); api.event('tgc_tap_' + kind, code); tgLogin(); };
  }
  function openInTelegram() {
    var c = viewCode || new URLSearchParams(location.search).get('t') || '';
    location.href = '/go' + (/^[A-Za-z0-9]{4,12}$/.test(c) ? '?t=' + c : '');
  }
  /** The Telegram button on the website: log in with Telegram (your tree comes here) or open the bot. */
  function tgSheet() {
    if (me && me.user && me.user.id > 0) { return openInTelegram(); } // already the Telegram account
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><div class="big-ball">✈️</div><h2>' + t('tgl.title') + '</h2><p class="sub">' + t('tgl.sub') + '</p>' +
      '<button class="btn" id="tl1">' + t('tgl.login') + '</button>' +
      '<button class="link" id="tl2">' + t('tgl.open') + '</button></div>';
    document.body.appendChild(m);
    $('#tl1', m).onclick = function () { S.tap(); m.remove(); tgLogin(); };
    $('#tl2', m).onclick = function () { m.remove(); openInTelegram(); };
    m.onclick = function (e) { if (e.target === m) { m.remove(); } };
  }
  var LOGIN_KEY = 'archa_tg_login';
  function store(k, v) { try { if (v === null) { localStorage.removeItem(k); } else { localStorage.setItem(k, v); } } catch (e) {} }
  function stored(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function tgLogin() {
    // the tab is opened right on the tap (a browser blocks one opened later, after the server answers)
    var w = null; try { w = window.open('about:blank', '_blank'); } catch (e) { w = null; }
    http('POST', '/api/web/login-start').then(function (r) {
      store(LOGIN_KEY, r.nonce + '|' + Date.now());
      loginWatch();
      openOut(r.url, w); // Telegram opens; pressing Start there logs this browser in
    }).catch(function (e) { try { if (w) { w.close(); } } catch (x) {} fail(e); });
  }
  /** Checks whether Start was pressed in the bot; on success the page reloads as the Telegram account. */
  function loginWatch() {
    var v = (stored(LOGIN_KEY) || '').split('|');
    if (!v[0] || Date.now() - Number(v[1] || 0) > 10 * 60000) { store(LOGIN_KEY, null); return; }
    if (loginWatch.busy) { return; }
    loginWatch.busy = true;
    http('POST', '/api/web/login-poll', { nonce: v[0] }).then(function (r) {
      loginWatch.busy = false;
      if (r.done) { store(LOGIN_KEY, null); toast(t('tgl.done')); setTimeout(function () { location.replace('/play'); }, 600); return; }
      if (r.expired) { store(LOGIN_KEY, null); return; }
      setTimeout(loginWatch, document.hidden ? 4000 : 2000);
    }, function () { loginWatch.busy = false; setTimeout(loginWatch, 4000); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !tg) { loginWatch(); } });

  /** Web visitor's first real action: the name they typed becomes their account (cookie), then carry on. */
  /** A website visitor sent a receipt earlier: when it has been decided, say so once (the bot can't tell them). */
  function payAnswer() {
    var id = null; try { id = localStorage.getItem('archa_paywait'); } catch (e) {}
    if (!id) { return; }
    Pay.load().then(function (s) {
      if (s.wait && String(s.wait.id) === id) { return; } // still being checked
      // in Telegram only when the bot couldn't tell them; on the website always
      if (s.last && String(s.last.id) === id && (!tg || !s.last.told)) { setTimeout(function () { toast(t(s.last.ok ? 'pay.okWeb' : 'pay.noWeb')); }, 1200); }
      try { localStorage.removeItem('archa_paywait'); } catch (e) {}
    }).catch(function () {});
  }
  function needAccount(name0, then) {
    if (webAccount()) { return then(); }
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><h2>' + t('acc.title') + '</h2><p class="sub">' + t('acc.sub') + '</p>' +
      '<input class="cm-in" id="accn" maxlength="24" placeholder="' + esc(t('web.name')) + '" value="' + esc(clean(name0 || '')) + '">' +
      '<div style="height:12px"></div><button class="btn" id="accgo">' + t('acc.go') + '</button><button class="link" id="accx">' + t('fresh.later') + '</button></div>';
    document.body.appendChild(m);
    var inp = $('#accn', m), go = $('#accgo', m);
    m.onclick = function (e) { if (e.target === m) { m.remove(); } };
    $('#accx', m).onclick = function () { m.remove(); };
    go.onclick = function () {
      var nm = clean(inp.value);
      if (nm.length < 2) { inp.focus(); return toast(t('acc.need')); }
      S.tap(); go.disabled = true;
      webJoin(nm).then(function () { m.remove(); then(); }).catch(function (e) { go.disabled = false; fail(e); });
    };
    setTimeout(function () { if (!inp.value) { inp.focus(); } }, 200);
  }
  function webJoin(name) {
    return http('POST', '/api/web/hello', { name: name, lang: I18N.get(), langSet: true }).then(function () {
      return api.me(null);
    }).then(function (m) { me = m; I18N.set(me.user.lang); waInit(m); });
  }
  // a website visitor with an account (also one who just typed their name): Monetag zones, when ads are on
  function waInit(m) { if (WA && m) { WA.init(m.wads, function (type) { api.event(type); }); } }
  // Letters, off Telegram: ask for a name first if this visitor doesn't have one yet (compose() signs with it,
  // and src/letters.js never accepts an anonymous writer), then run fn. In Telegram, the profile name is already there.
  function lettersGo(fn) { if (!tg && (!me.user || me.user.anon)) { return needAccount(null, fn); } fn(); }

  /** A first-time web visitor on an old round's link sees the newest round (each round points at the next one). */
  function peekNewest(code, hops) {
    return api.peek(code).then(function (d) { return d.tree.next && hops > 0 ? peekNewest(d.tree.next, hops - 1) : d; });
  }
  function friendInvite(d) {
    viewCode = d.tree.code;
    current = function () { friendInvite(d); }; back(null);
    var p = frame('full', { title: esc(t('owner.title', { n: d.tree.ownerName })), crown: d.tree.crown });
    fullTree(d, { stagger: 80 });
    var top = d.board[0];
    p.innerHTML = '<h2>' + t('friend.invite', { n: esc(d.tree.ownerName) }) + '</h2>' +
      '<p class="sub">' + t('friend.sub', { n: esc(d.tree.ownerName), q: ofOf(d) }) + '</p>' +
      '<p class="top-holder">' + (top ? t('friend.top', { p: esc(top.name) }) : t('friend.nobody')) + '</p>' +
      (me.user.anon ? '<input class="input" id="fn" maxlength="24" autocomplete="given-name" enterkeyhint="go" placeholder="' + esc(t('web.name')) + '"><div style="height:12px"></div>' : '') +
      '<button class="btn" id="go">' + t('friend.start') + '</button><p class="small">' + t(me && me.joinGate ? 'trust.gate' : 'trust') + '</p>';
    // begin is kept as a function (not looked up through the button), so it can run again after joining
    // the channel even if the screen has changed in the meantime (that lookup used to fail and freeze the app)
    var begin = function () {
      S.unlock(); S.tap(); haptic();
      if (me.user.anon) {
        var nm = $('#fn').value.trim().slice(0, 24);
        if (!nm) { $('#fn').focus(); $('#fn').classList.add('shake'); setTimeout(function () { var f = $('#fn'); if (f) { f.classList.remove('shake'); } }, 500); return; }
        var b = $('#go'); if (b) { b.disabled = true; }
        return webJoin(nm).then(begin).catch(function (e) { if (b) { b.disabled = false; } fail(e); });
      }
      api.start(d.tree.code, chFrom && chFrom.code === d.tree.code ? { ch: chFrom.cid } : undefined).then(function (s) {
        if (s.finished) { return openTree(d.tree.code); }
        friendQuiz(d, s.questions, s.progress, s.score);
      }).catch(function (e) { if (e.status === 403) { return ownerView(d.tree.code); } if (e.status === 429) { return toast(t('web.limit')); } if (needJoin(e, begin)) { return; } fail(e); });
    };
    $('#go').onclick = begin;
    if ($('#fn')) { $('#fn').onkeydown = function (e) { if (e.key === 'Enter') { begin(); } }; }
  }

  /** The friend's quiz: one tree for all 10 questions, their own bauble climbs a string per right answer. */
  function friendQuiz(d, qs, progress, score) {
    back(null);
    var p = frame('quiz'), marks = [], climb = score || 0;
    tree.level(levelOf(d.board.length)); tree.skin(d.tree.skin || 0);
    tree.placeFriends(d.board, { dim: true });
    var N = qs.length, row = branchOf(climb, N);
    for (var k = 1; k <= row; k++) { tree.light(k, true); }
    var ball = tree.climber(me.user.name, row);
    function ask(i) {
      current = function () { ask(i); };
      var q = qText(qs[i], d.tree.ownerName);
      p.classList.remove('fade-in'); void p.offsetWidth; p.classList.add('fade-in');
      p.innerHTML = '<div class="ribbon">' + t('q.badge', { i: i + 1, n: N }) + '</div>' +
        '<div class="progress">' + qs.map(function (_, k) { return '<span class="' + (k < i ? (marks[k] || 'cur') : k === i ? 'cur' : '') + '"></span>'; }).join('') + '</div>' +
        '<div class="qtext">' + q.q + '</div>' + optsHtml(q.o, true) +
        // a long quiz (more than 10 questions): after 10 answers they may stop; the rest count as wrong, for good
        (N > 10 && i >= 10 ? '<button class="link" id="fin">' + t('fin.btn') + '</button>' : '');
      if ($('#fin', p)) { $('#fin', p).onclick = function () { S.tap(); finishSheet(N - i); }; }
      bindOpts(p, function (o, btn) {
        var box = $('.opts', p); box.classList.add('locked'); btn.classList.add('is-picked'); S.tap(); haptic();
        Promise.all([api.answer(d.tree.code, i, o), wait(480)]).then(function (r) {
          var res = r[0]; btn.classList.remove('is-picked');
          if (res.correct) {
            climb++; marks[i] = 'ok';
            var to = branchOf(climb, N);
            btn.classList.add('is-right'); verdict(true); S.right(Math.max(1, to)); haptic('ok');
            if (to > row) { tree.lightSeq(to); ball.up(to); row = to; } tree.punch();
          } else {
            marks[i] = 'no';
            btn.classList.add('is-wrong'); verdict(false); S.wrong(); haptic('error');
            [].forEach.call(box.querySelectorAll('.opt'), function (b) { if (b !== btn) { b.classList.add('is-dim'); } });
            tree.fizzle(Math.min(10, row + 1)); ball.sway();
          }
          var dots = p.querySelectorAll('.progress span'); if (dots[i]) { dots[i].className = marks[i]; }
          return wait(1400).then(function () {
            if (res.result) { return api.tree(d.tree.code).then(function (d2) { friendResult(d2, 'climbed'); }); }
            ask(i + 1);
          });
        }).catch(function (e) { if (e.status === 409) { return openTree(d.tree.code); } fail(e); box.classList.remove('locked'); btn.classList.remove('is-picked'); });
      });
    }
    function finishSheet(left) {
      var m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<div class="sheet"><div class="big-ball">🏁</div><h2>' + t('fin.title') + '</h2><p class="sub">' + t('fin.sub', { k: left }) + '</p>' +
        '<button class="btn" id="finno">' + t('fin.no') + '</button><button class="link" id="finyes">' + t('fin.yes') + '</button></div>';
      document.body.appendChild(m);
      m.onclick = function (e) { if (e.target === m) { m.remove(); } };
      $('#finno', m).onclick = function () { S.tap(); m.remove(); };
      $('#finyes', m).onclick = function () {
        var b = this; b.disabled = true; haptic('medium');
        api.finish(d.tree.code).then(function () { return api.tree(d.tree.code); }).then(function (d2) { m.remove(); friendResult(d2, 'climbed'); })
          .catch(function (e) { m.remove(); if (e.status === 409) { return openTree(d.tree.code); } fail(e); });
      };
    }
    ask(progress);
  }

  function friendResult(d, animate) {
    viewCode = d.tree.code;
    current = function () { friendResult(d, false); }; back(null);
    var you = d.you, n = esc(d.tree.ownerName);
    var p = frame('full', { title: esc(t('owner.title', { n: d.tree.ownerName })) + lvBadge(d), crown: d.tree.crown });
    var mine = d.board.filter(function (r) { return r.you; })[0];
    var placed = fullTree(d, { skip: animate === true && mine ? mine.id : null });
    if (animate === 'climbed' && mine) {
      var at = placed.where[mine.id] || [268, 486], bb = band(mine.score);
      setTimeout(function () {
        tree.sparkle(at[0], at[1]);
        if (bb === 'star') { S.star(); haptic('ok'); tree.sparkle(180, 44); } else if (bb === 'box') { S.wrong(); } else { S.pop(); haptic('ok'); }
      }, 250);
    } else if (animate && mine) {
      setTimeout(function () { S.whoosh(); }, 300);
      setTimeout(function () {
        tree.flyBauble(mine, placed.where[mine.id], placed.r[mine.id], function () {
          var b = band(mine.score);
          if (b === 'star') { S.star(); haptic('ok'); tree.sparkle(180, 44); } else if (b === 'box') { S.wrong(); } else { S.pop(); haptic('ok'); }
          fullTree(d);
        });
      }, 350);
    }
    var z = band(you.score);
    p.innerHTML = '<h2>' + t('r.' + z) + '</h2><p class="sub">' + t('r.' + z + 'Sub', { n: n }) + '</p>' +
      '<p class="score-big">' + t(you.score ? 'r.score' : 'r.scoreBox', { s: ptsOf(you), b: you.score, of: ofOf(d), r: you.rank }) + '</p>' +
      (you.rescored ? '<p class="small" style="margin:-8px 0 14px">' + t('rescored', { n: n }) + '</p>' : '') +
      avgLine(d) +
      (d.tree.next ? '<div class="cta-box cta-now"><p>' + t('round.friend', { n: n }) + '</p><button class="btn" id="rplay">' + t('round.play') + '</button></div>' : '') +
      // someone without a tree: their own tree is the one thing we want next, right under the score
      // (41% of the friends who played never made one while this sat below a story box, a wish box and the regions)
      (me.tree ? '' : ownCta()) +
      '<div class="challenge"><p>' + t('challenge.sub', { n: n }) + '</p><button class="btn insta" id="fig" style="margin:0 0 12px">' + t('fstory.btn') + '</button><button class="btn green" id="chal">' + t('challenge.btn') + '</button></div>' +
      '<div id="wishBox"></div>' + (Mo ? Mo.friendCard(d) : '') +
      (me.tree ? ownCta() : '') +
      tgConnectHtml('friend') +
      revealHtml(d) +
      '<div class="board-title">' + t('owner.board') + '</div>' + boardHtml(d) +
      (me.tree ? '' : '<div style="height:84px"></div>');
    function ownCta() {
      return '<div class="cta-box' + (me.tree ? '' : ' cta-now') + '"><p>' + (me.tree ? t('cta.own') : you.score >= 8 ? t('cta.hi', { n: esc(d.tree.ownerName) }) : you.score <= 3 ? t('cta.lo', { n: esc(d.tree.ownerName) }) : t('cta.own')) + '</p><button class="btn" id="own">' + (me.tree ? t('cta.mine') : t('cta.now')) + '</button></div>';
    }
    bindBoard(p, d);
    if ($('#rplay')) { $('#rplay').onclick = function () { S.tap(); haptic(); openTree(d.tree.next); }; }
    $('#own').onclick = function () { S.tap(); haptic(); if (me.tree) { ownerView(me.tree); } else { createName(); } };
    $('#chal').onclick = function () { S.tap(); haptic(); shareChallenge(d); };
    $('#fig').onclick = function () { S.tap(); haptic(); instaShare(d, this, true); };
    bindTgConnect('friend', d.tree.code);
    if (Mo) { Mo.friendBind(p, d); }
    rgCardBind(function () { friendResult(d, false); }, animate === 'climbed' && !you.retried);
    if (animate && webAccount()) { setTimeout(function () { tgPushSheet(d.tree.code); }, 3200); }
    if (WA) { if (animate) { WA.done('f'); } setTimeout(function () { WA.place('result'); }, 1800); }
    if ($('#seeAns')) {
      $('#seeAns').onclick = function () {
        S.tap(); haptic(); this.disabled = true;
        var sb = this;
        api.reveal(d.tree.code).then(function (r) { d.you.reveal = r.reveal; d.you.canRetry = false; friendResult(d, false); setTimeout(function () { var x = $('.reveal'); if (x) { x.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 80); })
          .catch(function (e) { sb.disabled = false; if (needJoin(e, function () { sb.onclick(); })) { return; } fail(e); });
      };
    }
    if ($('#retry')) {
      $('#retry').onclick = function () {
        S.unlock(); S.tap(); haptic(); this.disabled = true;
        var rb = this;
        api.retry(d.tree.code).then(function (s) {
          if (s.locked) { rb.disabled = false; return retryLocked(s); }
          d.board = d.board.filter(function (r) { return !r.you; });
          friendQuiz(d, s.questions, 0, 0);
        }).catch(function (e) { rb.disabled = false; if (needJoin(e, function () { rb.onclick(); })) { return; } fail(e); });
      };
    }
    if (!me.tree) {
      // the same button stays in reach while they scroll, but only once the one under the score is out of sight
      var bar = document.createElement('div'); bar.className = 'sticky-cta';
      bar.innerHTML = '<button class="btn">' + t('cta.now') + '</button>';
      $('.panel').appendChild(bar);
      bar.firstChild.onclick = function () { S.tap(); haptic(); createName(); };
      if (window.IntersectionObserver && $('#own')) {
        bar.hidden = true;
        new IntersectionObserver(function (es) { bar.hidden = es[0].intersectionRatio >= 0.6; }, { threshold: [0, 0.6, 1] }).observe($('#own'));
      }
    }
    wishBox(d);
    if (animate) { setTimeout(askNotify, 2600); }
  }

  /** "Average on this tree: 3.8" — a 3/10 feels fair once you see everyone else got about the same. */
  function avgLine(d) {
    var b = d.board || []; if (b.length < 3) { return ''; }
    var a = b.reduce(function (s, r) { return s + ptsOf(r); }, 0) / b.length;
    return '<p class="small" style="margin:-8px 0 14px">' + t('r.avg', { a: (Math.round(a * 10) / 10).toString(), c: b.length, of: ofOf(d) }) + '</p>';
  }

  /** The second try is not free: 3 friends through your invite link (dots fill as they come), or Pro. */
  function retryLocked(s) {
    S.pop(); haptic();
    var m = document.createElement('div'); m.className = 'modal';
    var dots = Array.apply(null, Array(s.need)).map(function (_, i) { return '<i class="' + (i < s.have ? 'on' : '') + '">' + (i < s.have ? '✓' : '') + '</i>'; }).join('');
    m.innerHTML = '<div class="sheet"><h2>' + t('retry.lockT') + '</h2>' +
      '<p class="small" style="margin:0 0 14px">' + t(s.web ? (Pay ? 'retry.lockWebPro' : 'retry.lockWeb') : 'retry.lockS', { n: s.need }) + '</p>' +
      (s.web ? (Pay ? '<button class="btn" id="rpro">' + t('retry.pro') + '</button>' : '') : '<div class="pay-dots">' + dots + '</div>' +
        '<button class="btn green" id="rinv">' + t('retry.invite') + '</button><div style="height:10px"></div>' +
        (Pay ? '<button class="btn" id="rpro">' + t('retry.pro') + '</button>' : '')) +
      '<button class="link" id="rx">' + t('retry.later') + '</button></div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); };
    m.onclick = function (e) { if (e.target === m) { close(); } };
    $('#rx', m).onclick = function () { S.tap(); close(); };
    if ($('#rinv', m)) {
      $('#rinv', m).onclick = function () {
        S.tap(); haptic();
        var url = 'https://t.me/share/url?url=' + encodeURIComponent(s.link) + '&text=' + encodeURIComponent(t('pay.inviteText'));
        try { tg.openTelegramLink(url); } catch (e) { window.open(url, '_blank'); }
      };
    }
    if ($('#rpro', m)) { $('#rpro', m).onclick = function () { S.tap(); close(); Pay.open('retry', { retry: { need: s.need, have: s.have, link: s.link } }); }; }
    api.event('retry_lock');
  }

  /** After the game: the owner's answer to every question, next to the friend's. */
  function revealHtml(d) {
    var rv = d.you && d.you.reveal;
    if (!rv || !rv.length) {
      // not opened yet: one retry, or the answers. Opening the answers uses up the retry.
      return '<div class="reveal-gate">' +
        (d.you.canRetry ? '<button class="btn" id="retry">' + t('retry.btn') + '</button><p class="small">' + t('retry.sub') + '</p>' : '') +
        '<button class="btn green" id="seeAns">' + t('reveal.see', { n: esc(d.tree.ownerName) }) + '</button>' +
        (d.you.canRetry ? '<p class="small">' + t('reveal.lock') + '</p>' : '') + '</div>';
    }
    return '<details class="reveal" open><summary>' + t('reveal.title', { n: esc(d.tree.ownerName) }) + '</summary>' +
      rv.map(function (r, i) {
        var q = qText(r.q, d.tree.ownerName), ok = r.owner === r.you;
        return '<div class="rv ' + (ok ? 'ok' : 'no') + '"><div class="rv-q">' + (i + 1) + '. ' + q.q + '</div>' +
          '<div class="rv-a">' + (ok ? '✓ ' : '') + '<b>' + esc(q.o[r.owner]) + '</b></div>' +
          (ok ? '' : '<div class="rv-y">✗ ' + t('reveal.you') + ': ' + esc(q.o[r.you]) + '</div>') + '</div>';
      }).join('') + '</details>';
  }

  /** A finished friend passes the owner's tree on: "I got 6/10, think you know them better?" */
  function shareChallenge(d) {
    var link = d.link;
    if (!tg) { return webShare(t('challenge.text', { n: d.tree.ownerName, s: ptsOf(d.you), of: ofOf(d) }), link); }
    var btn = $('#chal'); if (btn) { btn.disabled = true; }
    cardFor(d, false).catch(function () { return null; }).then(function (img) {
      return api.share({ code: d.tree.code, imageId: img && img.id, lang: I18N.get(), kind: 'challenge' });
    }).then(function (s) {
      if (tg.shareMessage) { tg.shareMessage(s.id); } else { tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(s.link) + '&text=' + encodeURIComponent(s.text)); }
    }).catch(function () {
      tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(t('challenge.text', { n: d.tree.ownerName, s: ptsOf(d.you), of: ofOf(d) })));
    }).then(function () { if (btn) { btn.disabled = false; } });
  }

  function wishBox(d) {
    var box = $('#wishBox'); if (!box) { return; }
    if (d.you.wish) {
      box.innerHTML = '<div class="wish-done">💌 ' + esc(d.you.wish) + '</div>' +
        (d.you.reply ? '<div class="wish-done reply"><b>' + esc(t('reply.from', { n: d.tree.ownerName })) + '</b><br>' + esc(d.you.reply) + '</div>' : '');
      return;
    }
    if (d.you.wishSkipped) { return; }
    // a small line until they want it: only about 8 in 100 friends write a wish, so it doesn't take the space under the score
    if (!d.you.wishOpen) {
      box.innerHTML = '<button class="wish-open" id="wopen">' + t('wish.open', { n: esc(d.tree.ownerName) }) + '</button>';
      $('#wopen').onclick = function () { S.tap(); d.you.wishOpen = true; wishBox(d); setTimeout(function () { var w = $('#wish'); if (w) { w.focus(); } }, 60); };
      return;
    }
    box.innerHTML = '<label class="lbl" for="wish">' + t('wish.title', { n: esc(d.tree.ownerName) }) + '</label>' +
      '<textarea class="input" id="wish" maxlength="120" placeholder="' + esc(t('wish.ph')) + '"></textarea><div class="counter" id="cnt">0/120</div>' +
      '<div class="row" style="margin-top:0"><button class="btn green" id="ws">' + t('wish.send') + '</button></div><button class="link" id="wk">' + t('wish.skip') + '</button>';
    $('#wish').oninput = function () { $('#cnt').textContent = this.value.length + '/120'; };
    $('#ws').onclick = function () {
      var text = $('#wish').value.trim(); if (!text) { $('#wish').focus(); return; }
      this.disabled = true;
      api.wish(d.tree.code, text).then(function () {
        d.you.wish = text; S.bell(8); haptic('ok'); toast(t('wish.sent')); wishBox(d);
        askNotify();
      }).catch(fail);
    };
    $('#wk').onclick = function () { d.you.wishSkipped = true; box.innerHTML = ''; api.wish(d.tree.code, ''); };
  }

  /** The owner's main button: until the 🥈 Silver tree (3 friends) it says how many friends are still needed. */
  function sendLabel(d) {
    var n = (d.board || []).length, k = LV[1].min - n;
    return n === 0 ? t('fresh.send3') : k === 1 ? t('owner.sendMore1') : k > 0 ? t('owner.sendMore', { k: k }) : '📤 ' + t('owner.share');
  }
  // ── tree levels: Kumush (3 friends), Oltin (10), Olmos (25) ───────────────
  // The tree changes colour as friends play: silver frost, then gold, then ice-blue diamond with glints.
  var LV = [{ min: 0, em: '🌲' }, { min: 3, em: '🥈' }, { min: 10, em: '🥇' }, { min: 25, em: '💎' }];
  function levelOf(n) { var i = 0; for (var k = 1; k < LV.length; k++) { if (n >= LV[k].min) { i = k; } } return i; }
  function lvName(i) { return LV[i].em + ' ' + t('lv.' + i); }
  function lvBadge(d) { var i = levelOf(d.board.length); return i ? '<span class="lvbadge">' + lvName(i) + '</span>' : ''; }
  function levelCard(d) {
    var n = d.board.length, i = levelOf(n), nx = LV[i + 1];
    var pct = nx ? Math.max(4, Math.round(100 * (n - LV[i].min) / (nx.min - LV[i].min))) : 100;
    return '<button class="lvcard lv' + i + '" id="lvcard"><div class="lvtop"><span>' + lvName(i) + '</span><span class="lvn">👥 ' + n + '</span></div>' +
      '<div class="lvbar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="lvnext">' + (nx ? t('lv.next', { k: nx.min - n, l: lvName(i + 1) }) : t('lv.max')) + '</div></button>';
  }
  // ── the owner's screen inside Telegram: one send button, four round icons, a row of cards, then the board ──
  function quick(id, cls, em, label, badge) {
    return '<button class="qk ' + cls + '" id="' + id + '"><i>' + em + '</i><span>' + label + '</span>' + (badge ? '<b class="badge">' + badge + '</b>' : '') + '</button>';
  }
  function levelMini(d) {
    var n = d.board.length, i = levelOf(n), nx = LV[i + 1];
    var pct = nx ? Math.max(4, Math.round(100 * (n - LV[i].min) / (nx.min - LV[i].min))) : 100;
    return '<button class="cd lvc lv' + i + '" id="lvcard"><h4><span>' + t('cd.level') + '</span><span>👥 <b class="roll" data-n="' + n + '">' + n + '</b></span></h4><div class="big">' + lvName(i) + '</div>' +
      '<div class="lvbar"><i style="width:' + pct + '%"></i></div><div class="sm">' + (nx ? t('lv.next', { k: nx.min - n, l: lvName(i + 1) }) : t('lv.max')) + '</div></button>';
  }
  // ── 🏆 most friends: the top 100 trees in all of Archa, and where yours stands (src/top.js) ──
  var TOPD = null, TOPAT = 0;
  function topLoad() {
    if (TOPD && Date.now() - TOPAT < 90000) { return Promise.resolve(TOPD); }
    return viaEarly(early('top'), function () { return http('GET', '/api/top'); }).then(function (d) { TOPD = d; TOPAT = Date.now(); return d; });
  }
  function topNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  var TOP_CARD = false; // the global top card in the carousel: off for now (6 Dec)
  function topMini() {
    return '<button class="cd topc" id="topcard"><h4><span>' + t('cd.top') + '</span><span>🏆</span></h4><div class="big" id="topbig">…</div><div class="sm" id="topsm">' + t('top.sub') + '</div></button>';
  }
  function topMiniBind(d, from) {
    var c = $('#topcard'); if (!c) { return; }
    c.onclick = function () { S.tap(); haptic(); topView(d, from); };
    topLoad().then(function (r) {
      if (!c.isConnected || !r.ready) { return; }
      var m = r.me || {};
      $('#topbig').textContent = m.rank ? '#' + topNum(m.rank) : t('top.none');
      $('#topsm').textContent = m.rank === 1 ? t('top.first') : m.rank && m.rank <= 100 ? t('top.inTop') : m.toTop ? t('top.toTop', { k: m.toTop }) : t('top.sub');
    }).catch(function () {});
  }
  function topView(d, from) {
    var prev = typeof from === 'function' ? from : function () { if (me.tree) { ownerView(me.tree); } else { home(); } };
    current = function () { topView(d, prev); }; back(prev);
    api.event('top_open');
    var p = frame('full', { title: '🏆 ' + t('top.title') });
    tree.lightAll(60); setTimeout(function () { tree.star(true); }, 900);
    zoomControls();
    p.innerHTML = '<p class="small rg-how">' + t('top.how') + '</p><div id="topme"></div><div class="top-pod" id="toppod"></div>' +
      '<div class="board-title">' + t('top.board') + '</div><div class="rg-list" id="toplist"><p class="sub" style="text-align:center">⏳</p></div>';
    function lvEm(n) { return LV[levelOf(n)].em; }
    topLoad().then(function (r) {
      if (!$('#toplist')) { return; }
      if (!r.ready) { $('#toplist').innerHTML = '<p class="sub" style="text-align:center">' + t('top.wait') + '</p>'; return; }
      // the first 30 hang on the tree as baubles, best on the top branches
      tree.placeFriends(r.top.slice(0, 30).map(function (x, i) {
        return { id: 'top' + i, name: x.name, score: Math.max(0, 10 - Math.floor(i / 3)), rank: x.rank, you: !!x.you };
      }), { spread: true });
      var M = ['👑', '🥈', '🥉'];
      $('#toppod').innerHTML = r.top.slice(0, 3).map(function (x, i) {
        return '<div class="pd p' + (i + 1) + (x.you ? ' you' : '') + '"><span class="md">' + M[i] + '</span><b>' + esc(x.name) + '</b><small>' + lvEm(x.n) + ' ' + t('top.friends', { n: topNum(x.n) }) + '</small></div>';
      }).join('');
      $('#toplist').innerHTML = r.top.slice(3).map(function (x) {
        return '<div class="rg-row top-row' + (x.you ? ' you' : '') + '"><span class="rk">' + x.rank + '</span><div class="rg-mid"><div class="rg-nm">' + esc(x.name) + (x.you ? ' <i>📍 ' + t('rg.you') + '</i>' : '') + '</div></div>' +
          '<span class="top-n">' + lvEm(x.n) + ' ' + topNum(x.n) + '</span></div>';
      }).join('');
      var m = r.me || {}, box = $('#topme');
      if (!m.tree) {
        box.innerHTML = '<div class="rg-me"><p class="sub" style="margin:0 0 12px">' + t('top.noTree') + '</p><button class="btn" id="topgo">' + t('rg.make') + '</button></div>';
        $('#topgo').onclick = function () { S.tap(); createName(); };
        return;
      }
      box.innerHTML = '<div class="rg-me"><div class="rg-me-top"><span class="rg-medal">' + (m.rank === 1 ? '👑' : m.rank ? '#' + topNum(m.rank) : '—') + '</span><div><b>' + t('top.me', { n: topNum(m.n) }) + '</b><small>' +
        (m.rank === 1 ? t('top.first') : m.rank && m.rank <= 100 ? t('top.inTop') : m.toTop ? t('top.toTop', { k: m.toTop }) : '') + '</small></div></div>' +
        (m.rank !== 1 && m.toNext ? '<p class="rg-gap">' + t('top.next', { k: m.toNext }) + '</p>' : '') +
        '<button class="btn" id="topshare">📤 ' + t('owner.share') + '</button></div>';
      $('#topshare').onclick = function () { S.tap(); haptic(); api.event('top_share'); shareTree(d); };
    }).catch(function () { if ($('#toplist')) { $('#toplist').innerHTML = '<p class="sub" style="text-align:center">' + t('error') + '</p>'; } });
  }
  function rgMini() {
    return '<button class="cd" id="rgcard"><h4><span>' + t('cd.region') + '</span><span>🏆</span></h4><div class="big" id="rgbig">' + t('cd.pick') + '</div><div class="rgmini" id="rgmini"></div></button>';
  }
  function rgMiniBind(from) {
    var c = $('#rgcard'); if (!c) { return; }
    c.onclick = function () { S.tap(); haptic(); regionsView(from); };
    rgLoad().then(function (d) {
      if (!c.isConnected) { return; }
      var row = rgMine(d), top = d.list[0].n || 1;
      if (row) { $('#rgbig').innerHTML = (row.rank === 1 ? '👑 ' : '📍 ') + t('rg.cardMine', { r: esc(rgName(row.id)), k: row.rank }); }
      $('#rgmini').innerHTML = d.list.slice(0, 3).map(function (r) {
        return '<div class="' + (row && r.id === row.id ? 'me' : '') + '"><b>' + esc(rgName(r.id, true)) + '</b><i style="width:' + Math.max(6, Math.round(r.n / top * 100)) + '%"></i></div>';
      }).join('');
    }).catch(function () {});
  }
  /** Six of the styles on the card: the owner's own, then the showiest (palace, aurora, fire...). */
  function miniSkins(cur) { var show = [0, 11, 10, 9, 3, 1]; if (show.indexOf(cur) < 0) { show[5] = cur; } return show; }
  function skinMini(d) {
    var cur = d.tree.skin || 0;
    return '<button class="cd" id="skcard"><h4><span>' + t('cd.style') + '</span><span>🎨</span></h4><div class="big" id="skbig">' + esc(shopName('tree', cur)) + '</div><div class="swrow">' +
      miniSkins(cur).map(function (i) { return '<span data-sk="' + i + '" class="' + (i === cur ? 'on' : '') + '">' + Pay.swatch(i) + '</span>'; }).join('') + '</div></button>';
  }
  function ownerV2Bind(p, d, code) {
    var stage = $('#stage');
    // the letter box under the tree, and 🎨 next to the zoom buttons
    Mo.mailbox(stage, d.letters, function () { Mo.letterBox(); });
    var z = $('.zoom', stage);
    function styles() {
      S.tap(); haptic();
      Pay.styleSheet(d, function (n) {
        $('#skbig') && ($('#skbig').textContent = shopName('tree', n));
        [].forEach.call(p.querySelectorAll('#skcard .swrow span'), function (x) { x.classList.toggle('on', Number(x.getAttribute('data-sk')) === n); });
      });
    }
    if (z && !$('.pal', z)) { var pb = document.createElement('button'); pb.className = 'pal'; pb.setAttribute('aria-label', t('skin.title')); pb.textContent = '🎨'; pb.onclick = styles; z.insertBefore(pb, z.firstChild); }
    $('#skcard').onclick = styles;
    $('#wrapcard').onclick = function () { S.tap(); haptic(); Mo.wrapTeaser(d); };
    // cards: dots follow the swipe
    var cards = $('#cards'), dots = $('#cdots'), cn = cards.children.length;
    dots.innerHTML = new Array(cn + 1).join('<i></i>');
    function dot() { var w = cards.children[0].offsetWidth + 10, k = Math.round(cards.scrollLeft / w); [].forEach.call(dots.children, function (x, i) { x.classList.toggle('on', i === k); }); }
    cards.addEventListener('scroll', dot, { passive: true }); dot();
    // numbers roll up the first time
    [].forEach.call(p.querySelectorAll('.roll'), function (x) { countUp(x, 0, Number(x.getAttribute('data-n')), 900); });
    // pull the panel up: the tree steps back and everything below has room
    var panel = $('.panel');
    panel.addEventListener('scroll', function () {
      if (panel.scrollTop > 40) { document.body.classList.add('up'); } else if (panel.scrollTop < 6) { document.body.classList.remove('up'); }
    }, { passive: true });
    $('#grip').onclick = function () {
      S.tap();
      if (document.body.classList.contains('up')) { document.body.classList.remove('up'); panel.scrollTo({ top: 0, behavior: 'smooth' }); }
      else { document.body.classList.add('up'); panel.scrollTo({ top: 60, behavior: 'smooth' }); }
    };
  }
  function levelSheet(d) {
    var n = d.board.length, cur = levelOf(n);
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet"><h2>' + t('lv.title') + '</h2><p class="sub">' + t('lv.sub') + '</p><div class="lvlist">' +
      LV.map(function (L, i) {
        return '<div class="lvrow' + (n >= L.min ? ' on' : '') + (i === cur ? ' cur' : '') + '"><span class="em">' + L.em + '</span><span>' + t('lv.' + i) + '</span><span class="rq">' +
          (n >= L.min ? '✓ ' : '') + (L.min ? t('lv.req', { n: L.min }) : t('lv.free')) + '</span></div>';
      }).join('') + '</div>' +
      (cur < 3 ? '<button class="btn" id="lvsh">' + t('lv.push') + '</button><div style="height:10px"></div>' : '') +
      '<button class="btn green" id="ok">OK</button></div>';
    m.onclick = function (e) { if (e.target === m || e.target.id === 'ok') { m.remove(); } };
    document.body.appendChild(m);
    if ($('#lvsh', m)) { $('#lvsh', m).onclick = function () { S.tap(); haptic(); m.remove(); shareTree(d); }; }
  }
  /** The first time the owner sees their tree at a new level: a little moment. */
  function levelUpCheck(d) {
    var i = levelOf(d.board.length), key = 'archa_lv_' + d.tree.code, seen = stored(key);
    store(key, String(i));
    if (seen === null || !(i > Number(seen))) { return; }
    setTimeout(function () {
      S.star(); haptic('ok');
      [[180, 44], [120, 210], [240, 250], [150, 380], [225, 430], [100, 450]].forEach(function (p, k) { setTimeout(function () { tree.sparkle(p[0], p[1]); }, k * 170); });
      toast(t('lv.up', { l: lvName(i) }));
    }, 900);
  }

  // ── sky, snow, boot ───────────────────────────────────────────────────────
  function sky() {
    var s = document.getElementById('sky'), h = '<div class="moon"></div><div class="hills"></div>';
    for (var i = 0; i < 40; i++) { h += '<div class="tw" style="left:' + (Math.random() * 100).toFixed(1) + '%;top:' + (Math.random() * 55).toFixed(1) + '%;animation-delay:' + (-Math.random() * 3).toFixed(2) + 's"></div>'; }
    s.innerHTML = h;
  }
  function snow() {
    var c = document.getElementById('snow'), x = c.getContext('2d'), flakes = [], dpr = Math.min(2, window.devicePixelRatio || 1);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
    function size() { c.width = innerWidth * dpr; c.height = innerHeight * dpr; }
    size(); addEventListener('resize', size);
    for (var i = 0; i < 70; i++) { flakes.push({ x: Math.random(), y: Math.random(), r: Math.random() * 2.2 + .6, s: Math.random() * .4 + .2, d: Math.random() * 6.28 }); }
    (function frame() {
      x.clearRect(0, 0, c.width, c.height); x.fillStyle = 'rgba(255,255,255,.85)';
      flakes.forEach(function (f) {
        f.y += f.s * .0022; f.d += .01; f.x += Math.sin(f.d) * .0005;
        if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
        x.beginPath(); x.arc(f.x * c.width, f.y * c.height, f.r * dpr, 0, 7); x.fill();
      });
      requestAnimationFrame(frame);
    })();
  }

  // ── two million ───────────────────────────────────────────────────────────
  // Over the last 10,000 players a small countdown sits at the top of the app. At the moment everyone in the app sees the
  // show, and everyone who was a player before the moment sees it once on their next visit (for two days).
  // The count comes with /api/me; near the end the app asks the public numbers again every few seconds.
  // ?m2=demo (countdown, then the moment), ?m2=done (a later visit), ?m2=who (the milestone-th): nothing counted or saved.
  var m2 = { s: null, t0: 0, chip: null, shown: Infinity, text: '', tick: null, polls: 0, playing: false, demo: null };
  // "already seen" is kept per milestone: with one key for all, everyone who saw the two million would skip the three
  function m2Key() { return 'archa_m2_' + ((m2.s && m2.s.n) || 3000000); }
  function m2Num(n) { return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function m2Left() { var s = m2.s; return s.n - (s.u + (s.r || 0) * Math.min(45, (Date.now() - m2.t0) / 1000)); }
  function m2Start(s) {
    var demo = new URLSearchParams(location.search).get('m2');
    if (!m2.s && (demo === 'demo' || demo === 'done' || demo === 'who')) {
      m2.demo = demo;
      if (demo === 'demo') {
        s = { n: 3000000, near: 10000, u: 2999957, r: 3.1 };
        setTimeout(function () { if (m2.s && !m2.s.at) { m2.s.at = Date.now(); m2Reached(); } }, 14000);
      } else { s = { n: 3000000, near: 10000, at: Date.now() - 3600000, in: true, who: demo === 'who' || undefined }; }
    }
    if (!s || m2.s) { return; }
    m2.s = s; m2.t0 = Date.now();
    if (s.at) { if (s.in && (m2.demo || !stored(m2Key()))) { setTimeout(function () { m2Show({ who: s.who }); }, 1300); } return; }
    m2.tick = setInterval(m2Tick, 500); m2Tick(); m2Next();
  }
  function m2Tick() {
    var s = m2.s; if (!s || s.at) { return; }
    var left = m2Left();
    if (left > s.near) { if (m2.chip) { m2.chip.remove(); m2.chip = null; } return; }
    // never counts back up, and never reaches zero by itself: the moment is the server's to call
    m2.shown = Math.max(1, Math.min(m2.shown, Math.ceil(left)));
    var text = '<i></i><span>' + t('m2.chip', { n: m2Num(m2.shown) }) + '</span>';
    if (!m2.chip) { m2.chip = document.createElement('div'); m2.chip.className = 'm2chip'; document.body.appendChild(m2.chip); m2.text = ''; }
    if (text !== m2.text) { m2.chip.innerHTML = m2.text = text; }
    m2.chip.classList.toggle('hot', m2.shown <= 100);
  }
  function m2Next() {
    var s = m2.s; if (!s || s.at || m2.demo || ++m2.polls > 500) { return; }
    var left = m2Left(), wait = left > s.near ? 240000 + Math.random() * 120000 : left > 2000 ? 45000 + Math.random() * 30000 : left > 400 ? 20000 + Math.random() * 10000 : 5000 + Math.random() * 3000;
    setTimeout(function () {
      if (document.hidden) { return m2Next(); }
      fetch('/api/public/stats').then(function (r) { return r.json(); }).then(function (x) {
        var n = x && x.m2; if (!n) { return; }
        if (n.at) { s.at = n.at; return m2Reached(); }
        if (n.u >= s.u) { s.u = n.u; s.r = n.r || s.r; m2.t0 = Date.now(); }
      }).catch(function () {}).then(m2Next);
    }, wait);
  }
  function m2Reached() {
    var s = m2.s, from = s.n - (isFinite(m2.shown) ? m2.shown : 0);
    clearInterval(m2.tick); if (m2.chip) { m2.chip.remove(); m2.chip = null; }
    if (!m2.demo && stored(m2Key())) { return; }
    var go = function (who) { m2Show({ live: true, from: from < s.n ? from : 0, who: who }); };
    // someone who joined in the last minutes may be the 2,000,000th: one more question to the server settles it
    if (s.new && !m2.demo) { return api.me().then(function (m) { go(!!(m && m.m2 && m.m2.who)); }, function () { go(false); }); }
    go(false);
  }
  // the three million (Dec 2026): first the big film (public/m3.js, fetched only now, so nobody downloads it before), then
  // the gold tree with its buttons. A phone that can't do 3D, or a script that doesn't arrive, goes straight to the gold tree.
  function m3Load(cb) {
    if (window.ArchaM3) { return cb(true); }
    var s = document.createElement('script'), fin = function (v) { if (cb) { var c = cb; cb = null; c(v); } };
    s.async = true; s.src = '/m3.js'; s.onload = function () { fin(true); }; s.onerror = function () { fin(false); };
    setTimeout(function () { fin(!!window.ArchaM3); }, 6000);
    document.head.appendChild(s);
  }
  function m2Show(o) {
    if (m2.playing || m2.film) { return; } m2.film = true;
    var gold = function () { if (m2.film) { m2.film = false; m2Gold(o); } };
    m3Load(function (ok) {
      if (!ok || !window.ArchaM3 || !ArchaM3.ok()) { return gold(); }
      ArchaM3.unlock();
      var el = ArchaM3.play({ n: (m2.s && m2.s.n) || 3000000, fmt: m2Num, label: t('m2.lbl'), done: String(t(o.who ? 'm2.l1who' : 'm2.l1')).replace(/<br>/g, ' '),
        again: t('m2.again'), play: t('m2.close'), onClose: gold });
      if (!el) { gold(); }
    });
  }
  function m2Gold(o) {
    if (m2.playing) { return; } m2.playing = true;
    var demo = !!m2.demo, N = (m2.s && m2.s.n) || 3000000;
    if (!demo) { store(m2Key(), '1'); api.event(o.live ? 'm2_live' : 'm2_show'); }
    var from = Math.min(N - 1, Math.max(N - 9999, o.from || N - 13 - Math.floor(Math.random() * 60)));
    var a = String(from), b = String(N), odo = '', turns = [1, 1, 1, 2, 2, 3, 3], steps = [];
    while (a.length < b.length) { a = '0' + a; }
    for (var i = 0; i < b.length; i++) {
      var da = +a[i], st = (turns[i] || 1) * 10 + ((+b[i] - da + 10) % 10), strip = '';
      for (var k = 0; k <= st; k++) { strip += '<u>' + ((da + k) % 10) + '</u>'; }
      steps.push(st);
      odo += '<span class="col"><span>' + strip + '</span></span>' + ((b.length - 1 - i) % 3 === 0 && i < b.length - 1 ? '<span class="gap"></span>' : '');
    }
    var story = !!(tg && tg.shareToStory), own = !!(me && me.tree);
    var el = document.createElement('div'); el.className = 'm2';
    el.innerHTML = '<canvas class="m2-fx"></canvas><div class="m2-in">' +
      '<div class="m2-k">' + t('m2.k') + '</div><div class="m2-odo">' + odo + '</div><div class="m2-tree"></div>' +
      '<div class="m2-l1">' + t(o.who ? 'm2.l1who' : 'm2.l1') + '</div><div class="m2-l2">' + t('m2.l2') + '</div>' +
      '<div class="m2-btns"><button class="btn" id="m2go">' + (own ? t(story ? 'm2.story' : 'm2.share') : t('home.cta')) + '</button><button class="m2x" id="m2x">' + t('m2.close') + '</button></div></div>';
    document.body.appendChild(el);
    var tr = ArchaTree.create($('.m2-tree', el), { decorated: true });
    // fireworks and falling baubles on one canvas
    var cv = $('.m2-fx', el), cx = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1), Wd = 0, Hd = 0, parts = [], alive = true, last = 0, timers = [];
    var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var COL = ['#ffc93c', '#ff4d4d', '#4dd4ac', '#4db3ff', '#ff8a3d', '#ff6fae', '#ffffff'];
    function size() { Wd = el.clientWidth; Hd = el.clientHeight; cv.width = Wd * dpr; cv.height = Hd * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function burst(x, y, n, sp) {
      if (calm) { return; }
      for (var j = 0; j < n; j++) { var an = Math.random() * 6.283, v = sp * (.3 + Math.random() * .7); parts.push({ k: 0, x: x, y: y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, g: 240, life: 0, ttl: .9 + Math.random() * .8, r: 1.5 + Math.random() * 2.3, c: COL[j % COL.length] }); }
    }
    function rain(n) {
      if (calm) { return; }
      for (var j = 0; j < n; j++) { parts.push({ k: 1, x: Math.random() * Wd, y: -20 - Math.random() * Hd * .6, vx: (Math.random() - .5) * 40, vy: 80 + Math.random() * 130, g: 26, life: 0, ttl: 4 + Math.random() * 3, r: 4 + Math.random() * 5, c: COL[j % (COL.length - 1)], w: Math.random() * 6.283 }); }
    }
    function draw(ts) {
      if (!alive) { return; }
      var dt = Math.min(.05, (ts - last) / 1000 || .016); last = ts;
      cx.clearRect(0, 0, Wd, Hd);
      for (var j = parts.length - 1; j >= 0; j--) {
        var p = parts[j]; p.life += dt;
        if (p.life > p.ttl || p.y > Hd + 30) { parts.splice(j, 1); continue; }
        p.vy += p.g * dt;
        if (p.k === 0) { p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.1 * dt; } else { p.w += dt * 3; p.x += Math.sin(p.w) * 18 * dt; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        var al = p.k === 0 ? Math.max(0, 1 - p.life / p.ttl) : Math.min(1, (p.ttl - p.life) / .6);
        cx.globalAlpha = al; cx.fillStyle = p.c; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.3); cx.fill();
        if (p.k === 1) { cx.globalAlpha = al * .55; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x - p.r * .3, p.y - p.r * .35, p.r * .3, 0, 6.3); cx.fill(); }
      }
      cx.globalAlpha = 1;
      requestAnimationFrame(draw);
    }
    function at(ms, f) { timers.push(setTimeout(function () { if (alive) { try { f(); } catch (e) {} } }, ms)); }
    function close() {
      if (!alive) { return; } alive = false;
      timers.forEach(clearTimeout); window.removeEventListener('resize', size);
      el.classList.add('out'); setTimeout(function () { el.remove(); m2.playing = false; }, 480);
    }
    size(); window.addEventListener('resize', size); requestAnimationFrame(draw);
    requestAnimationFrame(function () { el.classList.add('in'); });
    // 0.4 s: the counter rolls, and the garlands light from the bottom tier to the top, a bell each
    at(400, function () {
      var cols = el.querySelectorAll('.m2-odo .col > span');
      for (var j = 0; j < cols.length; j++) { cols[j].style.transitionDelay = (j * 70) + 'ms'; cols[j].style.transform = 'translateY(' + (-steps[j] * 1.1).toFixed(1) + 'em)'; }
    });
    for (var n = 1; n <= 10; n++) { (function (n) { at(600 + n * 235, function () { tr.light(n, true); S.bell(n); haptic(); }); })(n); }
    // 3.2 s: two million. the star, the fireworks, a firm tap on the phone
    at(3200, function () {
      // the rolled strips give way to the plain number, so its glow isn't cut off at the edges of each digit
      var od = $('.m2-odo', el), fin = '';
      for (var j = 0; j < b.length; j++) { fin += '<span class="col">' + b[j] + '</span>' + ((b.length - 1 - j) % 3 === 0 && j < b.length - 1 ? '<span class="gap"></span>' : ''); }
      od.innerHTML = fin; od.classList.add('done'); tr.star(true); tr.sparkle(180, 44); tr.punch(); S.star(); haptic('ok'); haptic('heavy');
      burst(Wd / 2, Hd * .3, 90, 430); rain(70);
    });
    at(3500, function () { burst(Wd * .2, Hd * .22, 60, 340); haptic('medium'); });
    at(3850, function () { burst(Wd * .8, Hd * .26, 60, 340); haptic('medium'); });
    at(4250, function () { burst(Wd * .5, Hd * .16, 80, 390); rain(40); haptic('medium'); });
    at(3900, function () { $('.m2-l1', el).classList.add('on'); });
    at(4500, function () { $('.m2-l2', el).classList.add('on'); });
    at(5100, function () { $('.m2-btns', el).classList.add('on'); });
    for (var e2 = 0; e2 < 6; e2++) { at(5800 + e2 * 1500, function () { burst(Wd * (.15 + Math.random() * .7), Hd * (.12 + Math.random() * .25), 45, 300); }); }
    at(45000, close);
    $('#m2x', el).onclick = function () { S.tap(); close(); };
    $('#m2go', el).onclick = function () {
      S.unlock(); S.tap(); haptic(); close();
      if (!own) { if (!demo) { api.event('m2_make'); } return createName(); }
      if (!demo) { api.event(story ? 'm2_story' : 'm2_share'); }
      api.tree(me.tree).then(function (d) { if (story) { storyTree(d); } else { shareTree(d); } }).catch(function () {});
    };
    el.addEventListener('pointerdown', function () { S.unlock(); }, { once: true });
  }

  function boot() {
    sky(); snow();
    if (tg) {
      tg.ready(); tg.expand();
      try { tg.setHeaderColor('#0b1a33'); tg.setBackgroundColor('#0b1a33'); if (tg.disableVerticalSwipes) { tg.disableVerticalSwipes(); } } catch (e) {}
    }
    if (window.ARCHA_DEMO) { var dt = document.createElement('div'); dt.className = 'demo-tag'; dt.textContent = I18N.t('demo'); document.body.appendChild(dt); }
    var param = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || new URLSearchParams(location.search).get('t') || (location.pathname === '/tabrik' ? 'tabrik' : null);
    // "qorbobo": the button under a finished group game. Not a tree code: it opens Archa as usual, is told to the server once
    // (so someone new is remembered as coming from the game), and is counted.
    var fromGame = param === 'qorbobo', startRaw = param;
    if (fromGame) { param = null; }
    // an ad click ("adUZ", "adRU", "adEN", ...): 4-5 chars, never a real tree code (always 7), so it's safe to
    // recognize here; startRaw still carries it to the server, which remembers it as the user's `source`
    if (param && /^ad[A-Za-z0-9]{2,3}$/.test(param)) { param = null; }
    // the buttons under a tree posted in a channel: "<code>_k<n>" (play) and "ch_<n>" (make your own). The game is
    // counted for that channel, and the player shows in that post's top 10
    // a shared New Year letter box: "ny<id>" writes that person a letter, "nlbox" opens your own box (public/moments.js)
    // a writer's own id can be negative (a website/Instagram visitor): -12 is as valid here as 12
    var nlParam = param && /^(ny-?\d{3,15}|nlbox)$/.test(param) ? param : null;
    if (nlParam) { param = null; }
    // "w<token>-pay-<item>" / "pay-<item>": the website's pay button sent them here, so the checkout opens in Telegram
    // (where the bot can tell them whether the receipt was accepted)
    var payStart = param && /(?:^|-)pay-(card|tree|pro)$/.exec(param);
    if (payStart) { param = null; payStart = payStart[1]; }
    var chm = param && /^(?:([A-Za-z0-9]{4,12})_k|ch_)(\d{1,9})$/.exec(param);
    if (chm) { chFrom = { code: chm[1] || null, cid: Number(chm[2]) }; param = chFrom.code; }
    // report errors with enough context to find them: where the person was, which file and line, which Telegram app
    var errCount = 0;
    function report(msg, extra) {
      if (!api.event || ++errCount > 8) { return; }
      var h = document.querySelector('.panel h2, .sheet h2, h2');
      api.event('error', null, Object.assign({
        message: String(msg || '').slice(0, 200),
        screen: h ? h.textContent.slice(0, 60) : '',
        tg: tg ? (tg.platform + ' ' + tg.version) : 'none'
      }, extra || {}));
    }
    window.addEventListener('error', function (e) {
      if (e.message === 'Script error.' && !e.filename) { if (report.cross) { return; } report.cross = true; }
      report(e.message, { file: String(e.filename || '').split('/').pop().slice(0, 60), line: e.lineno || undefined, stack: e.error && e.error.stack ? String(e.error.stack).slice(0, 300) : undefined });
    });
    window.addEventListener('unhandledrejection', function (e) {
      var r = e.reason || {}; if (r.status) { return; } // failed API calls are already shown to the person
      report('promise: ' + (r.message || String(r)), { stack: r.stack ? String(r.stack).slice(0, 300) : undefined });
    });
    function boot2() { return api.me(startRaw).then(start); }
    // ?pay=card|tree|pro|tree:olov|card:salyut: the checkout (from the bot's buttons), ?pay=skin: the owner's tree styles
    var payParam = new URLSearchParams(location.search).get('pay') || payStart || null;
    // ?go=regions · ?go=chan: from the broadcast's buttons, straight into the regions' race or "post my tree to a channel"
    var goParam = new URLSearchParams(location.search).get('go');
    function payOpen() {
      if (goParam && me && me.user && me.user.langSet) {
        var g = goParam; goParam = null;
        if (g === 'regions' && rgCanPick()) { setTimeout(function () { regionsView(); }, 900); }
        if (g === 'chan' && tg && api.chans) { setTimeout(function () { if (me.tree) { chanSheet(); } else { toast(t('ch.noTree')); } }, 900); }
      }
      // Instagram/website visitors get Letters too (Dec 2026): same box, same write flow, just not auto-opened until
      // they have a real name (a letter always carries the writer's name, anon or not: see src/letters.js's note on why)
      if ((new URLSearchParams(location.search).get('letters') || nlParam === 'nlbox') && Mo) { setTimeout(function () { lettersGo(function () { Mo.letterBox(); }); }, 900); }
      if (nlParam && nlParam !== 'nlbox' && Mo) { var nlTo = nlParam.slice(2); setTimeout(function () { lettersGo(function () { Mo.writeTo(nlTo); }); }, 900); }
      if (!Pay || !tg || !/^(card|tree|pro|skin|(tree|card):[a-z]+)$/.test(payParam || '')) { return; }
      var what = payParam; payParam = null;
      setTimeout(function () {
        if (what !== 'skin') { return Pay.open(what); }
        var sc = $('#skcard');
        if (!sc) { return toast(t('skin.noTree')); }
        sc.click();
      }, 900);
    }
    if (!tg) { loginWatch(); }
    function start(m) {
      me = m; payOpen();
      waInit(m);
      if (Pay && (tg || webAccount())) { payAnswer(); }
      m2Start(m.m2);
      if (fromGame) { fromGame = false; api.event('qb_tree'); }
      // opened from the morning message: counted, so the report can say how many came back with it
      { const fr = new URLSearchParams(location.search).get('from'); if (fr === 'morning') { api.event('morning_open'); } else if (fr === 'recap') { api.event('recap_open'); } }
      I18N.set(m.user.lang);
      if (tg) { rememberTree(m.tree); } // the head of public/index.html asks for it early next time
      // a friend's link: straight in, in the tree's language (changeable with the chip)
      if (new URLSearchParams(location.search).get('make') === '1' && !m.tree) { I18N.set(m.user.lang); return createName(); }
      if (param === 'tabrik') { var go0 = function () { if (me.tree) { ownerView(me.tree); } else { home(); } cardMaker(); }; return m.user.langSet ? go0() : langPicker(go0); }
      if (param && /^[A-Za-z0-9]{4,12}$/.test(param)) { return openTree(param, m.open); }
      var go = function () { if (me.tree) { ownerView(me.tree); } else { home(); } };
      if (!m.user.langSet) { return langPicker(go); }
      go();
    }
    var known = /(?:^|;\s*)archa_in=1/.test(document.cookie);
    if (!tg && !known && !window.ARCHA_DEMO && !new URLSearchParams(location.search).get('dev')) {
      webHello();
      api.me(startRaw).then(function (m) { me = m; I18N.set(m.user.lang); start(m); }).catch(function () {});
      return;
    }
    boot2().catch(function (e) {
      if (e.status === 401 && !tg) { return webHello(); }
      I18N.set('uz');
      app.innerHTML = '<div class="loading">' + (e.status === 401 ? 'Telegram ichida oching 🎄 · Open in Telegram' : t('error')) + '</div>';
    });
    // A first visit in a normal browser (e.g. from an Instagram story): no questions up front.
    // The tree shows at once in its own language; the name is asked on the same screen as the start button.
    function webHello() {
      var nav = String(navigator.language || '').toLowerCase();
      // most visitors are from Uzbekistan and phones often say English anyway, so Uzbek by default;
      // LinkedIn visitors (and ?lang=en) get English, ?lang=ru Russian
      var ql = new URLSearchParams(location.search).get('lang');
      var li = /linkedin|lnkd\.in/i.test(document.referrer + ' ' + navigator.userAgent);
      I18N.set(ql === 'en' || ql === 'ru' || ql === 'uz' ? ql : li ? 'en' : nav.indexOf('ru') === 0 ? 'ru' : 'uz');
      me = { user: { name: '', lang: I18N.get(), langSet: true, web: true, anon: true }, tree: null, bot: 'archa_ai', link: location.origin };
      m2Start(null); // only the ?m2= previews: a first-time visitor is not one of the two million yet
      if (param === 'tabrik') { home(); return cardMaker(); }
      if (param && /^[A-Za-z0-9]{4,12}$/.test(param)) {
        app.innerHTML = '<div class="loading">' + t('loading') + '</div>';
        return peekNewest(param, 5).then(function (d) { I18N.set(d.tree.lang); me.user.lang = d.tree.lang; friendInvite(d); }).catch(function (e) { if (e && e.status === 404) { return notFound(); } home(); });
      }
      home();
    }
  }
  boot();
  // ── speed on real phones ──────────────────────────────────────────────────
  // One open in 50 (in Telegram) counts how soon the biggest thing on screen appeared (LCP: under 1 s, 1–2, 2–3, 3–5, over 5)
  // and how long the slowest tap took to answer (under 0.2 s, 0.2–0.5, over 0.5). Only counted, never stored per person;
  // the morning report shows them, separately for weak phones (2 GB of memory or less).
  (function vitals() {
    if (!tg || window.ARCHA_DEMO || !window.PerformanceObserver || Math.random() >= 0.02) { return; }
    var lcp = 0, inp = 0, sent = false;
    try {
      new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { lcp = e.startTime; }); }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (e) { return; } // this phone can't measure it (e.g. an older iPhone)
    try {
      new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (e.interactionId && e.duration > inp) { inp = e.duration; } }); }).observe({ type: 'event', buffered: true, durationThreshold: 40 });
    } catch (e) { /* taps are not measured on this phone */ }
    function send() {
      if (sent || !lcp) { return; }
      sent = true;
      var pre = navigator.deviceMemory && navigator.deviceMemory <= 2 ? 'vw' : 'v';
      api.event(pre + 'l' + (lcp < 1000 ? 1 : lcp < 2000 ? 2 : lcp < 3000 ? 3 : lcp < 5000 ? 4 : 5));
      if (inp) { api.event(pre + 'i' + (inp < 200 ? 1 : inp < 500 ? 2 : 3)); }
    }
    // after 20 s (the first screen is long settled, and a few taps have happened), or when the app is closed before that
    setTimeout(send, 20000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { send(); } });
  })();
  // keeps the app opening through a short outage of the network or of the hosting (public/sw.js)
  if (!window.ARCHA_DEMO && 'serviceWorker' in navigator && location.protocol === 'https:') {
    setTimeout(function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); }, 3000);
  }
})();
