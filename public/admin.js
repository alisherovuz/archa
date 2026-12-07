// Admin panel (only for ADMIN_IDS; the server checks every request): overview, live feed, users, trees.
(function (root) {
  var TABS = ['overview', 'live', 'users', 'trees', 'send'];
  // deep link: /admin#send jumps straight to a tab, skipping the heavy overview fetch entirely
  var startTab = (function () { var h = (location.hash || '').slice(1); return TABS.indexOf(h) >= 0 ? h : 'overview'; })();
  var ctx, el, timer = null, tab = startTab, lastId = 0, filter = 'main';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return n == null ? '—' : Number(n).toLocaleString('en-US'); }
  function pct(a, b) { return b ? Math.round((a / b) * 100) + '%' : '—'; }
  function when(ts) {
    var d = new Date(ts), now = new Date(), s = (now - d) / 1000;
    var hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (s < 60) { return 'just now'; }
    if (d.toDateString() === now.toDateString()) { return hm; }
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + hm.slice(0, 5);
  }
  function ago(ts) {
    if (!ts) { return 'never'; }
    var s = (Date.now() - new Date(ts)) / 1000;
    return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago';
  }

  var GROUPS = {
    main: function (t) { return t !== 'answer' && t !== 'open' && t !== 'tree_view_own'; },
    all: function () { return true; },
    plays: function (t) { return /^play_|^answer$|^tree_view$/.test(t); },
    trees: function (t) { return /^tree_create|^tree_delete|^answers_edit/.test(t); },
    shares: function (t) { return /^share|^story|^copy_link/.test(t); },
    wishes: function (t) { return t === 'wish' || t === 'wish_reply'; },
    people: function (t) { return /^new_user|^open|^bot_|^lang|^notify|^nudge/.test(t); }
  };

  /** One line of the feed in plain words. */
  function say(e) {
    var d = e.data || {}, o = d.owner ? esc(d.owner) + "'s" : 'a';
    switch (e.type) {
      case 'new_user': return ['🆕', 'joined' + (e.tree ? ' from link <b>' + esc(e.tree) + '</b>' : ' (direct)')];
      case 'open': return ['👀', 'opened the app' + (e.tree ? ' via <b>' + esc(e.tree) + '</b>' : '')];
      case 'lang': return ['🌐', 'language → ' + esc(d.lang)];
      case 'notify_ok': return ['🔔', 'allowed bot messages'];
      case 'tree_create': return ['🎄', 'made a tree <b>' + esc(e.tree) + '</b>'];
      case 'tree_view_own': return ['🎄', 'looked at own tree (' + num(d.players) + ' friends)'];
      case 'tree_view': return ['👀', 'opened ' + o + ' tree'];
      case 'play_start': return ['▶️', 'started ' + o + ' quiz'];
      case 'play_resume': return ['⏯', 'came back to ' + o + ' quiz (at ' + num(d.progress) + '/10)'];
      case 'answer': return [d.correct ? '✅' : '❌', 'Q' + d.i + (d.correct ? ' right' : ' wrong')];
      case 'play_finish': return ['🏁', 'finished ' + o + ' tree: <b>' + d.score + '/10</b> · #' + d.rank + ' of ' + d.of];
      case 'wish': return ['💌', 'wish to ' + esc(d.owner) + ': «' + esc(d.text) + '»'];
      case 'answers_edit': return ['✏️', 'changed own answers (' + num(d.rescored) + ' re-scored)'];
      case 'tree_delete': return ['🗑', 'took their tree down'];
      case 'share': return ['📨', 'shared ' + (d.kind === 'tree' ? 'their tree' : d.kind === 'challenge' ? 'a challenge on ' + esc(e.tree) : 'the app') + (d.photo === 'telegram' ? '' : ' (no photo)')];
      case 'share_fail': return ['⚠️', 'share failed: ' + esc(d.error)];
      case 'story': return ['📱', 'opened the Story editor'];
      case 'copy_link': return ['🔗', 'copied the link'];
      case 'insta': return ['📸', 'shared to Instagram Story'];
      case 'join_gate': return ['📢', 'was asked to join ' + esc(d.channel || 'the channel')];
      case 'join_ok': return ['✅', 'joined ' + esc(d.channel || 'the channel') + ' and went on'];
      case 'retry': return ['🔁', 'started a retry on ' + o + ' tree'];
      case 'reveal': return ['👀', 'looked at ' + o + ' answers'];
      case 'broadcast': return ['📣', 'sent a message to ' + num(d.total) + ' people'];
      case 'nudge': return ['🔔', 'got the “make your own tree” message (' + esc(d.score) + '/10 on ' + esc(d.owner) + '\'s)'];
      case 'nudge_fail': return ['⚠️', 'follow-up message failed: ' + esc(d.error)];
      case 'wish_reply': return ['💬', 'replied to ' + esc(d.to) + ': «' + esc(d.text) + '»'];
      case 'bot_code': return ['🔢', 'typed code ' + esc(d.typed) + (d.found ? ' → opened ' + esc(e.tree) : ' (not found)')];
      case 'bot_start': return ['🤖', '/start' + (e.tree ? ' ' + esc(e.tree) : '')];
      case 'bot_message': return ['💬', 'wrote to the bot: «' + esc(d.text) + '»'];
      case 'error': return ['⚠️', 'app error: ' + esc(d.message) + (d.screen ? ' · on «' + esc(d.screen) + '»' : '') + (d.tg ? ' · ' + esc(d.tg) : '') + (d.file ? ' · ' + esc(d.file) + ':' + esc(d.line) : '')];
      case 'card_open_bot': return ['🎁', 'opened the card maker'];
      case 'card_bot': return ['🎁', 'made a card · ' + esc(d.design) + ' · ' + esc(d.font)];
      case 'card_send': return ['📤', 'sent a card'];
      case 'tgp_show': return ['✈️', 'saw "save in Telegram" after their first game (website)'];
      case 'tgc_tap_sheet': return ['✈️', 'tapped "save in Telegram" after their first game'];
      case 'card_pay_open': return ['⭐', 'opened the Stars payment for premium'];
      case 'card_paid': return ['💰', 'bought premium for ' + esc(d.stars) + ' ⭐'];
      case 'card_make': return ['🎁', 'made a card on the website'];
      case 'card_share': return ['📤', 'shared a card from the website'];
      case 'card_lock_tg': return ['⭐', 'tapped a premium design on the website → sent to the bot'];
      default: return ['•', esc(e.type)];
    }
  }

  function rowHtml(e, withName) {
    var s = say(e);
    return '<div class="ev" data-u="' + (e.user_id || '') + '"><span class="ev-i">' + s[0] + '</span><div class="ev-b">' +
      (withName ? '<b class="ev-n">' + esc(e.name || '—') + '</b> ' : '') + s[1] + '<div class="ev-t">' + when(e.at) + '</div></div></div>';
  }

  // ── shell ─────────────────────────────────────────────────────────────────
  function open(c) {
    ctx = c;
    document.body.className = 'mode-admin';
    var app = document.getElementById('app');
    app.innerHTML = '<div class="adm">' +
      '<div class="adm-top"><button class="chip" id="admBack">' + esc(ctx.backLabel || '← Archa') + '</button><b>Admin</b><span class="adm-live" id="admLive"></span></div>' +
      '<div class="adm-tabs">' + [['overview', 'Overview'], ['live', 'Live'], ['users', 'Users'], ['trees', 'Trees'], ['send', 'Send']].map(function (x) {
        return '<button data-tab="' + x[0] + '" class="' + (tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div><div class="adm-body" id="admBody"></div></div>';
    el = document.getElementById('admBody');
    document.getElementById('admBack').onclick = close;
    [].forEach.call(app.querySelectorAll('[data-tab]'), function (b) {
      b.onclick = function () {
        tab = b.getAttribute('data-tab');
        try { location.hash = tab; } catch (e) {}
        [].forEach.call(app.querySelectorAll('[data-tab]'), function (x) { x.classList.toggle('on', x === b); });
        show();
      };
    });
    show();
  }
  function close() { stop(); ctx.exit(); }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function show() {
    stop();
    el.innerHTML = '<div class="adm-load">Loading…</div>';
    ({ overview: overview, live: live, users: users, trees: trees, send: send })[tab]();
  }
  function get(path) { return ctx.http('GET', path); }

  // ── overview ──────────────────────────────────────────────────────────────
    // 🎁 Tabriknoma: made in the bot, sent with 📤, invites that open the premium designs
  var DESIGN_NAMES = { night: '🌙 Night', red: '❤️ Red', snow: '❄️ Snow', gold: '⭐ Oltin', atlas: '⭐ Atlas', archa: '⭐ Kristall archa' };
  function cardsHtml(c) {
    if (!c) { return ''; }
    var topD = c.designs.length ? c.designs[0].people : 1;
    return '<h3>🎁 Tabriknoma</h3><div class="kpis">' + [
      ['Made a card', c.makers, '+' + c.makers_today + ' today · ' + pct(c.makers, c.opened) + ' of ' + num(c.opened) + ' who opened it'],
      ['Sent with 📤', c.senders, num(c.sends) + ' cards sent'],
      ['Opened an invite link', c.invited, '+' + c.invited_today + ' today · ' + num(c.invited_new) + ' were new to Archa'],
      ['Premium', c.unlocked + c.paid, num(c.unlocked) + ' by ' + c.unlock + ' invites · ' + num(c.paid) + ' paid (' + num(c.stars) + ' ⭐)'],
      ['Drawings', c.drawings, 'every design, font and wish change'],
      ['On the website', c.web_makers, num(c.web_shares) + ' shares']
    ].map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + num(k[1]) + '</b><i>' + k[2] + '</i></div>'; }).join('') + '</div>' +
      '<div class="funnel" style="margin-top:10px">' + c.designs.map(function (d) {
        return '<div class="fr"><div class="fr-l">' + esc(DESIGN_NAMES[d.design] || d.design) + '</div><div class="fr-bar"><i style="width:' + Math.max(3, d.people / topD * 100) + '%"></i></div><b>' + num(d.people) + '</b></div>';
      }).join('') + '<p class="adm-note">People per design</p></div>' +
      (c.inviters.length ? '<div class="funnel" style="margin-top:10px">' + c.inviters.map(function (u) {
        return '<div class="fr"><div class="fr-l"><button class="link" data-u="' + u.id + '">' + esc(u.first_name || ('id ' + u.id)) + (u.username ? ' @' + esc(u.username) : '') + '</button></div><b>' + num(u.n) + (u.n >= c.unlock ? ' ⭐' : '') + '</b></div>';
      }).join('') + '<p class="adm-note">Top inviters (⭐ = premium open)</p></div>' : '');
  }
  function overview() {
    get('/api/admin/stats').then(function (s) {
      if (s.warming) {
        el.innerHTML = '<div class="adm-load">Counting the numbers… (the first count after an update takes up to a minute)</div>';
        setTimeout(function () { if (tab === 'overview' && el.querySelector('.adm-load')) { overview(); } }, 5000);
        return;
      }
      var T = s.totals, D = s.today, F = s.funnel;
      var asOf = s.asOf ? Math.max(0, Math.round((Date.now() - s.asOf) / 1000)) : 0;
      var max = Math.max.apply(null, s.days.map(function (d) { return Math.max(d.users, d.plays, 1); }));
      el.innerHTML =
        '<p class="adm-note" style="margin:0 0 8px">Updated ' + (asOf < 5 ? 'just now' : asOf + 's ago') + ' · refreshes every 2 min</p>' +
        '<div class="kpis">' + [
          ['Users', T.users, '+' + D.new_users + ' today'],
          ['From the web (Instagram)', T.web_users || 0, '+' + (T.web_today || 0) + ' in 24h · ' + (T.web_plays || 0) + ' games · ' + (T.web_trees || 0) + ' trees'], ['Online now', D.online, D.active + ' active today'],
          ['Trees', T.trees, '+' + D.trees + ' today · ' + (T.trees_all - T.trees) + ' taken down'], ['Games finished', T.plays_finished, '+' + D.plays + ' today'],
          ['Finish rate', pct(T.plays_finished, T.plays_started), T.plays_started + ' started'], ['Avg score', T.avg_score == null ? '—' : T.avg_score + '/10', ''],
          ['Wishes', T.wishes, pct(T.wishes, T.plays_finished) + ' of players'], ['Shares', F.shared, T.shares + ' by message · ' + T.stories + ' to Telegram Story']
        ].map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + (typeof k[1] === 'number' ? num(k[1]) : k[1]) + '</b><i>' + k[2] + '</i></div>'; }).join('') + '</div>' +
        '<h3>Growth loop</h3><div class="funnel">' + [
          ['Opened the app', F.opened], ['Made a tree', F.made_tree], ['Shared it', F.shared], ['Friends who played', F.played],
          ['Came via a friend\'s link', F.via_link], ['…then made their own tree', F.via_link_made_tree]
        ].map(function (f, i, a) { var w = a[0][1] ? Math.max(3, (f[1] / a[0][1]) * 100) : 0; return '<div class="fr"><div class="fr-l">' + f[0] + '</div><div class="fr-bar"><i style="width:' + w + '%"></i></div><b>' + num(f[1]) + '</b></div>'; }).join('') +
        '<p class="adm-note">The last line is the one that matters: friends who turn into tree owners.</p>' +
        '<div class="fr" style="margin-top:12px"><div class="fr-l">Got the follow-up message</div><div class="fr-bar"><i style="width:' + (F.played ? Math.max(3, F.nudged / F.played * 100) : 0) + '%"></i></div><b>' + num(F.nudged) + '</b></div>' +
        '<div class="fr"><div class="fr-l">…then made a tree</div><div class="fr-bar"><i style="width:' + (F.nudged ? Math.max(3, F.nudged_made_tree / F.nudged * 100) : 0) + '%"></i></div><b>' + num(F.nudged_made_tree) + '</b></div></div>' +
        '<h3>Last 14 days</h3><div class="days">' + s.days.map(function (d) {
          var lbl = new Date(d.d).toLocaleDateString('en-GB', { day: 'numeric' });
          return '<div class="day" title="' + d.d + '"><div class="day-bars"><i class="u" style="height:' + (d.users / max * 100) + '%"></i><i class="p" style="height:' + (d.plays / max * 100) + '%"></i></div><span>' + lbl + '</span></div>';
        }).join('') + '</div><div class="legend"><span><i class="u"></i>new users</span><span><i class="p"></i>games finished</span></div>' +
        '<h3>Languages</h3><div class="langs">' + s.langs.map(function (l) { return '<span>' + esc(l.lang).toUpperCase() + ' <b>' + l.n + '</b></span>'; }).join('') + '</div>' +
        cardsHtml(s.cards) +
        '<h3>Top trees</h3>' + treeList(s.top);
      bindTrees(); bindUsers(el);
    }).catch(err);
  }

  function treeList(rows) {
    if (!rows.length) { return '<div class="empty">No trees yet</div>'; }
    return '<div class="board">' + rows.map(function (t) {
      return '<div class="prow" data-tree="' + esc(t.code) + '"><span class="nm">' + esc(t.owner_name) + (t.deleted ? ' <i class="tag">down</i>' : '') + '<div class="ev-t">' + (t.username ? '@' + esc(t.username) + ' · ' : '') + esc(t.code) + (t.short_code ? ' · ' + esc(t.short_code) : '') + ' · ' + ago(t.created_at) + '</div></span>' +
        '<span class="wi">' + (t.wishes ? '💌' + t.wishes : '') + '</span><span class="sc">' + t.players + ' 👥</span></div>';
    }).join('') + '</div>';
  }
  function bindTrees() { [].forEach.call(el.querySelectorAll('[data-tree]'), function (r) { if (r._b) { return; } r._b = true; r.onclick = function () { treeSheet(r.getAttribute('data-tree')); }; }); }

  // ── live feed ─────────────────────────────────────────────────────────────
  function live() {
    el.innerHTML = '<div class="filters">' + ['main', 'all', 'plays', 'trees', 'shares', 'wishes', 'people'].map(function (f) {
      return '<button data-f="' + f + '" class="' + (filter === f ? 'on' : '') + '">' + ({ main: 'Key actions', all: 'Everything', plays: 'Games', trees: 'Trees', shares: 'Shares', wishes: 'Wishes', people: 'People' })[f] + '</button>';
    }).join('') + '</div><div id="feed"></div><button class="link" id="more">Older</button>';
    [].forEach.call(el.querySelectorAll('[data-f]'), function (b) { b.onclick = function () { filter = b.getAttribute('data-f'); live(); }; });
    var feed = document.getElementById('feed'), oldest = null;
    function paint(list, prepend) {
      var html = list.filter(function (e) { return GROUPS[filter](e.type); }).map(function (e) { return rowHtml(e, true); }).join('');
      if (prepend) { feed.insertAdjacentHTML('afterbegin', html.replace(/class="ev"/g, 'class="ev new"')); } else { feed.insertAdjacentHTML('beforeend', html); }
      bindUsers(feed);
    }
    get('/api/admin/events').then(function (r) {
      lastId = r.events.length ? r.events[0].id : 0; oldest = r.events.length ? r.events[r.events.length - 1].id : null;
      paint(r.events, false);
      if (!feed.innerHTML) { feed.innerHTML = '<div class="empty">Nothing yet</div>'; }
      timer = setInterval(function () {
        get('/api/admin/events?after=' + lastId).then(function (n) {
          if (!n.events.length) { return; }
          lastId = n.events[0].id; paint(n.events, true);
          var l = document.getElementById('admLive'); if (l) { l.textContent = '● live'; }
        }).catch(function () {});
      }, 4000);
    }).catch(err);
    document.getElementById('more').onclick = function () {
      if (!oldest) { return; }
      get('/api/admin/events?before=' + oldest).then(function (r) { if (r.events.length) { oldest = r.events[r.events.length - 1].id; paint(r.events, false); } });
    };
  }
  function bindUsers(scope) {
    [].forEach.call(scope.querySelectorAll('[data-u]'), function (r) {
      if (r._b) { return; } r._b = true;
      r.onclick = function () { var id = r.getAttribute('data-u'); if (id) { userSheet(id); } };
    });
  }

  // ── users ─────────────────────────────────────────────────────────────────
  function users() {
    el.innerHTML = '<input class="input" id="uq" placeholder="Search name, @username or id" style="font-size:16px;margin-bottom:12px"><div id="ul"></div>';
    var load = function () {
      get('/api/admin/users?q=' + encodeURIComponent(document.getElementById('uq').value)).then(function (r) {
        document.getElementById('ul').innerHTML = '<p class="adm-note">' + r.users.length + ' shown · most recent first</p><div class="board">' + r.users.map(function (u) {
          return '<div class="prow" data-u="' + u.id + '"><span class="nm">' + esc(u.first_name) + (u.username ? ' <i class="ev-t">@' + esc(u.username) + '</i>' : '') +
            '<div class="ev-t">' + esc(u.lang).toUpperCase() + ' · ' + (u.source && u.source !== 'direct' ? 'via ' + esc(u.source) : 'direct') + ' · seen ' + ago(u.last_seen || u.created_at) + '</div></span>' +
            '<span class="sc" style="text-align:right">' + (u.tree ? '🎄' + u.friends : '') + (u.played ? ' ▶️' + u.played : '') + '</span></div>';
        }).join('') + '</div>';
        bindUsers(el);
      }).catch(err);
    };
    var tmr; document.getElementById('uq').oninput = function () { clearTimeout(tmr); tmr = setTimeout(load, 300); };
    load();
  }

  var treeSort = 'players';
  function trees() {
    el.innerHTML = '<input class="input" id="tq" placeholder="Search owner, @username or code" style="font-size:16px;margin-bottom:10px">' +
      '<div class="filters">' + [['players', 'Most players'], ['new', 'Newest'], ['down', 'Taken down']].map(function (x) {
        return '<button data-s="' + x[0] + '" class="' + (treeSort === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div><div id="tl"></div><button class="link" id="tmore" style="display:none">More</button>';
    var offset = 0, box = document.getElementById('tl'), more = document.getElementById('tmore');
    function load(reset) {
      if (reset) { offset = 0; box.innerHTML = ''; }
      get('/api/admin/trees?sort=' + treeSort + '&offset=' + offset + '&q=' + encodeURIComponent(document.getElementById('tq').value)).then(function (r) {
        if (!offset) { box.innerHTML = '<p class="adm-note">' + r.total + ' trees · tap one for every player and answer</p>'; }
        box.insertAdjacentHTML('beforeend', treeList(r.trees));
        offset += r.trees.length; more.style.display = offset < r.total ? '' : 'none';
        bindTrees();
      }).catch(err);
    }
    [].forEach.call(el.querySelectorAll('[data-s]'), function (b) { b.onclick = function () { treeSort = b.getAttribute('data-s'); [].forEach.call(el.querySelectorAll('[data-s]'), function (x) { x.classList.toggle('on', x === b); }); load(true); }; });
    var tmr; document.getElementById('tq').oninput = function () { clearTimeout(tmr); tmr = setTimeout(function () { load(true); }, 300); };
    more.onclick = function () { load(false); };
    load(true);
  }

  // ── send: broadcast a message to a group of users ──────────────────────────
  var AUD = [['stuck', 'Trees with 0-2 friends'], ['circle', 'Qorbobo invite: owners with 3+ friends'], ['owners', 'All tree owners'], ['no_tree', 'Played, no tree'], ['all', 'Everyone'], ['quiet', 'Quiet 24h+']];
  var draftMsg = { audience: 'stuck', texts: { uz: '', ru: '', en: '' }, button: true, kit: '', max: 0 };
  var KITS = [['none', 'No button'], ['one', '🎄 Open Archa (one button)'], ['news', '4 buttons: 💌 box · 🎄 tree · 🎅 Qorbobo · 📢 channel'], ['letters', '✉️ Letters picture + 2 buttons: 🎄 tree · 💌 box (text up to 1,024 characters)']];
  function kitNow() { return !draftMsg.button ? 'none' : draftMsg.kit === 'news' || draftMsg.kit === 'letters' ? draftMsg.kit : 'one'; }
  function post(path, body) { return ctx.http('POST', path, body); }
  function send() {
    el.innerHTML =
      '<p class="adm-note">The bot sends this to every person in the group, in their own language. Empty languages get the Uzbek text.</p>' +
      '<div class="filters bc-aud">' + AUD.map(function (x) { return '<button data-a="' + x[0] + '" class="' + (draftMsg.audience === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<p class="adm-note" id="bc-count">…</p>' +
      [['uz', "O'zbekcha"], ['ru', 'Русский'], ['en', 'English']].map(function (l) {
        return '<label class="bc-l">' + l[1] + (l[0] === 'uz' ? '' : ' <span>(optional)</span>') + '</label><textarea class="input bc-t" data-l="' + l[0] + '" rows="4" maxlength="3500">' + esc(draftMsg.texts[l[0]]) + '</textarea>';
      }).join('') +
      '<label class="bc-l">Buttons under the message <span>(the Qorbobo invite always gets its own "➕ Add to a group")</span></label><div class="filters bc-kit">' + KITS.map(function (k) { return '<button data-k="' + k[0] + '" class="' + (kitNow() === k[0] ? 'on' : '') + '">' + k[1] + '</button>'; }).join('') + '</div>' +
      '<label class="bc-l">Wave size <span>(0 = everyone in the group; a Qorbobo wave never repeats people from earlier waves)</span></label><input class="input" id="bc-max" type="number" min="0" step="1000" value="' + (draftMsg.max || 0) + '">' +
      '<div class="row" style="margin-top:12px"><button class="btn green" id="bc-test">Test to me</button><button class="btn" id="bc-go">Send</button></div>' +
      '<div class="board-title" style="margin-top:22px">Sent before</div><div id="bc-list"></div>';
    function count() {
      // a big group takes up to a minute to count; until then nobody is told "0 people"
      var aud = draftMsg.audience; draftMsg.reach = null; setGo();
      document.getElementById('bc-count').textContent = 'Counting this group… (up to a minute for big groups)';
      post('/api/admin/broadcast/count', { audience: aud }).then(function (c) {
        if (aud !== draftMsg.audience) { return; } // another group was picked meanwhile
        // only people who allowed the bot to write can get it; ~20 messages a second
        draftMsg.reach = c.reachable;
        document.getElementById('bc-count').innerHTML = '<b>' + num(c.reachable) + '</b> will get it (of ' + num(c.total) + ' in this group; the rest never allowed bot messages) · takes about ' + Math.max(1, Math.round(c.reachable / 22 / 60)) + ' min · uz ' + c.uz + ' · ru ' + c.ru + ' · en ' + c.en;
        setGo();
      }).catch(function () { if (aud === draftMsg.audience) { document.getElementById('bc-count').textContent = 'Could not count this group right now. Sending still works; the panel shows progress.'; } });
    }
    [].forEach.call(el.querySelectorAll('[data-a]'), function (b) {
      b.onclick = function () { draftMsg.audience = b.getAttribute('data-a'); [].forEach.call(el.querySelectorAll('[data-a]'), function (x) { x.classList.toggle('on', x === b); }); count(); };
    });
    [].forEach.call(el.querySelectorAll('.bc-t'), function (t) { t.oninput = function () { draftMsg.texts[t.getAttribute('data-l')] = t.value; }; });
    [].forEach.call(el.querySelectorAll('[data-k]'), function (b) {
      b.onclick = function () { var k = b.getAttribute('data-k'); draftMsg.button = k !== 'none'; draftMsg.kit = k === 'news' || k === 'letters' ? k : ''; [].forEach.call(el.querySelectorAll('[data-k]'), function (x) { x.classList.toggle('on', x === b); }); };
    });
    function reach() { return draftMsg.max > 0 ? Math.min(draftMsg.max, draftMsg.reach || 0) : (draftMsg.reach || 0); }
    function known() { return draftMsg.reach != null; }
    function setGo() { document.getElementById('bc-go').textContent = known() ? 'Send to ' + num(reach()) : 'Send'; }
    document.getElementById('bc-max').oninput = function (e) { draftMsg.max = Math.max(0, Math.floor(Number(e.target.value) || 0)); setGo(); };
    function body(test) { return { audience: draftMsg.audience, texts: draftMsg.texts, button: draftMsg.button, kit: draftMsg.kit, max: draftMsg.max, test: test }; }
    function empty() { return !draftMsg.texts.uz.trim() && !draftMsg.texts.ru.trim() && !draftMsg.texts.en.trim(); }
    document.getElementById('bc-test').onclick = function () {
      if (empty()) { return toast('Write the message first'); }
      post('/api/admin/broadcast', body(true)).then(function (r) { toast('Sent to you: ' + r.test.join(', ')); }).catch(function (e) { toast(e.message); });
    };
    document.getElementById('bc-go').onclick = function () {
      if (empty()) { return toast('Write the message first'); }
      var label = AUD.filter(function (x) { return x[0] === draftMsg.audience; })[0][1];
      var m = sheet('<h2>' + (known() ? 'Send to ' + num(reach()) + ' people?' : 'Send to everyone in this group?') + '</h2><p class="sub">' + esc(label) + '. This can\'t be taken back once it goes out. Sent a test to yourself first?</p><button class="btn" id="bc-yes">Yes, send it</button>', 'Cancel');
      m.querySelector('#bc-yes').onclick = function () {
        m.remove();
        post('/api/admin/broadcast', body(false)).then(function () {
          draftMsg.texts = { uz: '', ru: '', en: '' }; toast('Sending…'); send();
        }).catch(function (e) { toast(e.message); });
      };
    };
    count(); history();
  }
  function history() {
    var box = document.getElementById('bc-list'); if (!box) { return; }
    get('/api/admin/broadcasts').then(function (r) {
      if (!document.getElementById('bc-list')) { return; }
      var live = false;
      box.innerHTML = r.list.length ? r.list.map(function (b) {
        if (b.status === 'sending') { live = true; }
        var txt = b.texts.uz || b.texts.en || b.texts.ru || '';
        return '<div class="bc-item"><div class="bc-top"><b>' + esc((AUD.filter(function (x) { return x[0] === b.audience; })[0] || [0, b.audience])[1]) + '</b> · ' + when(b.created_at) +
          ' · <span class="bc-st ' + b.status + '">' + b.status + '</span></div>' +
          '<div class="bc-txt">' + esc(txt.length > 140 ? txt.slice(0, 140) + '…' : txt) + '</div>' +
          '<div class="bc-num">✓ ' + b.sent + ' delivered · ✗ ' + b.failed + ' could not reach' + (b.status === 'sending' ? ' · ' + Math.max(0, b.total - b.sent - b.failed) + ' left' : '') + '</div>' +
          '<button class="link" data-stats="' + b.id + '">📊 Live stats</button>' +
          (b.status === 'sending' ? '<button class="link" data-stop="' + b.id + '">Stop</button>' : '') + '</div>';
      }).join('') : '<p class="adm-note">Nothing sent yet.</p>';
      [].forEach.call(box.querySelectorAll('[data-stats]'), function (x) { x.onclick = function () { bcastStats(Number(x.getAttribute('data-stats'))); }; });
      [].forEach.call(box.querySelectorAll('[data-stop]'), function (x) {
        x.onclick = function () { post('/api/admin/broadcast/' + x.getAttribute('data-stop') + '/stop', {}).then(history); };
      });
      stop(); if (live) { timer = setInterval(history, 3000); }
    }).catch(function () {});
  }
  /** A broadcast's own panel: progress, speed, time left, why some didn't get it, and what people did after it. */
  function bcastStats(id) {
    var m = sheet('<h2>📊 Broadcast</h2><div id="bs">Loading…</div>'), tm = null;
    var pct = function (a, b) { return b ? Math.round(a / b * 100) + '%' : '0%'; };
    function paint() {
      if (!document.body.contains(m)) { clearInterval(tm); return; }
      get('/api/admin/broadcast/' + id + '/stats').then(function (r) {
        var done = r.sent + r.failed, total = Math.max(r.total, done), A = r.after || {};
        var el = m.querySelector('#bs'); if (!el) { return; }
        el.innerHTML =
          '<p class="adm-note" style="text-align:center">' + esc((AUD.filter(function (x) { return x[0] === r.audience; })[0] || [0, r.audience])[1]) + ' · started ' + when(r.created_at) +
          ' · <span class="bc-st ' + r.status + '">' + r.status + '</span></p>' +
          '<div class="fr-bar" style="height:14px;margin:10px 0"><i style="width:' + (total ? Math.min(100, done / total * 100) : 0) + '%"></i></div>' +
          '<p style="text-align:center;font-weight:900;margin:0 0 12px">' + num(done) + ' / ' + num(total) + ' (' + pct(done, total) + ')' +
            (r.status === 'sending' ? ' · ' + num(r.perMin) + '/min · ' + (r.etaMin ? '~' + r.etaMin + ' min left' : 'starting…') : '') + '</p>' +
          '<div class="kpis">' + [
            ['Delivered ✓', r.sent, pct(r.sent, done)],
            ['Could not reach', r.failed, r.blocked + ' blocked the bot'],
            ['Left', r.left, r.status === 'sending' ? 'sending now' : r.status],
            ['Opened the app after', A.opened || 0, pct(A.opened || 0, r.sent) + ' of delivered'],
            ['Tapped Instagram Story', A.insta || 0, pct(A.insta || 0, r.sent)],
            ['Made a tree after', A.made_tree || 0, pct(A.made_tree || 0, r.sent)]
          ].map(function (k) { return '<div class="kpi"><span>' + k[0] + '</span><b>' + num(k[1]) + '</b><i>' + k[2] + '</i></div>'; }).join('') + '</div>' +
          (r.reasons && r.reasons.length ? '<h3>Why some didn\'t get it</h3>' + r.reasons.map(function (x) { return '<p class="adm-note">' + num(x.n) + ' · ' + esc(x.why) + '</p>'; }).join('') : '') +
          '<p class="adm-note" style="text-align:center">The "after" numbers update every minute (' + r.afterAgo + 's ago).</p>' +
          (r.status === 'sending' ? '<button class="btn" id="bsstop" style="margin-top:8px">Stop sending</button>' : '');
        var st = el.querySelector('#bsstop'); if (st) { st.onclick = function () { if (window.confirm('Stop this broadcast?')) { post('/api/admin/broadcast/' + id + '/stop', {}).then(paint); } }; }
      }).catch(function () {});
    }
    paint(); tm = setInterval(paint, 4000);
  }
  function toast(t) {
    var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 2600);
  }

  // ── detail sheets ─────────────────────────────────────────────────────────
  function sheet(html, closeLabel) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="sheet adm-sheet">' + html + '<div style="height:12px"></div><button class="btn green" data-close>' + (closeLabel || 'OK') + '</button></div>';
    m.onclick = function (e) { if (e.target === m || e.target.hasAttribute('data-close')) { m.remove(); } };
    document.body.appendChild(m);
    return m;
  }
  function userSheet(id) {
    get('/api/admin/user/' + id).then(function (r) {
      var u = r.user;
      var m = sheet('<h2>' + esc(u.first_name) + '</h2><p class="adm-note" style="text-align:center">' + (u.username ? '@' + esc(u.username) + ' · ' : '') + 'id ' + u.id + ' · ' + esc(u.lang).toUpperCase() +
        ' · joined ' + ago(u.created_at) + ' · ' + (u.source && u.source !== 'direct' ? 'came via ' + esc(u.source) : 'came direct') + (u.can_notify ? ' · 🔔' : '') + '</p>' +
        (u.username ? '<a class="btn" style="text-align:center;text-decoration:none;margin-bottom:12px" href="https://t.me/' + esc(u.username) + '">Message @' + esc(u.username) + '</a>' : '') +
        (u.id > 0 && u.can_notify ? '<h3>Message from the bot</h3><textarea class="input" id="um" rows="3" placeholder="Text the bot sends to this person"></textarea><div style="height:8px"></div><button class="btn green" id="ums">Send from @archa_ai</button>' : '') +
        (r.trees.length ? '<h3>Their tree</h3>' + treeList(r.trees.map(function (t) { return { code: t.code, owner_name: t.owner_name, created_at: t.created_at, deleted: !!t.deleted_at, players: t.players, wishes: 0 }; })) : '') +
        (r.plays.length ? '<h3>Played on</h3><div class="board">' + r.plays.map(function (p) {
          return '<div class="prow" data-tree="' + esc(p.code) + '"><span class="nm">' + esc(p.owner_name) + '\'s tree' + (p.wish ? '<div class="ev-t">💌 ' + esc(p.wish) + '</div>' : '') + '</span><span class="sc">' + (p.finished_at ? p.score + '/10' : 'unfinished') + '</span></div>';
        }).join('') + '</div>' : '') +
        '<h3>Everything they did</h3><div class="adm-feed">' + r.events.map(function (e) { return rowHtml(e, false); }).join('') + '</div>');
      [].forEach.call(m.querySelectorAll('[data-tree]'), function (x) { x.onclick = function () { m.remove(); treeSheet(x.getAttribute('data-tree')); }; });
      var ums = m.querySelector('#ums');
      if (ums) {
        ums.onclick = function () {
          var text = m.querySelector('#um').value.trim();
          if (!text) { return; }
          if (!window.confirm('Send this to ' + u.first_name + ' from the bot?')) { return; }
          ums.disabled = true;
          post('/api/admin/user/' + u.id + '/message', { text: text }).then(function () { toast('Sent ✅'); m.querySelector('#um').value = ''; }).catch(function (e) { toast(e.message); }).then(function () { ums.disabled = false; });
        };
      }
    }).catch(err);
  }
  function treeSheet(code) {
    get('/api/admin/tree/' + code).then(function (r) {
      var t = r.tree, lang = ctx.lang();
      var m = sheet('<h2>' + esc(t.owner) + '\'s tree</h2><button class="link" data-u="' + t.owner_id + '" style="margin:-6px auto 6px">Owner profile →</button><p class="adm-note" style="text-align:center">' + esc(t.code) + ' · ' + esc(t.lang).toUpperCase() + ' · made ' + ago(t.created_at) +
        (t.edited_at ? ' · answers edited ' + ago(t.edited_at) : '') + (t.deleted_at ? ' · taken down' : '') + '</p>' +
        '<div class="adm-link">' + esc(t.link) + '</div><button class="btn" id="cplink">Copy link</button>' +
        '<h3>Players (' + r.plays.length + ')</h3>' + (r.plays.length ? '<div class="board">' + r.plays.map(function (p, i) {
          return '<div class="prow" data-u="' + p.user_id + '"><span class="rk">' + (p.finished_at ? i + 1 : '…') + '</span><span class="nm">' + esc(p.name) + (p.wish ? '<div class="ev-t">💌 ' + esc(p.wish) + '</div>' : '') + '</span><span class="sc">' + (p.finished_at ? p.score + '/10' : p.answers.length + '/10 in progress') + '</span></div>';
        }).join('') + '</div>' : '<div class="empty">Nobody yet</div>') +
        '<h3>Owner\'s answers</h3><div class="adm-feed">' + t.questions.map(function (x, i) {
          var q = root.QUESTIONS.text(x.q, lang, t.owner); return '<div class="ev"><span class="ev-i">' + (i + 1) + '</span><div class="ev-b">' + esc(q.q) + '<div class="ev-t">→ ' + esc(q.o[x.a]) + '</div></div></div>';
        }).join('') + '</div>');
      [].forEach.call(m.querySelectorAll('[data-u]'), function (x) { x.onclick = function () { m.remove(); userSheet(x.getAttribute('data-u')); }; });
      m.querySelector('#cplink').onclick = function () { copy(t.link); toast('Link copied'); };
    }).catch(err);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).catch(fallback); } else { fallback(); }
    function fallback() { var a = document.createElement('textarea'); a.value = text; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove(); }
  }

  function err(e) { el.innerHTML = '<div class="empty">' + (e && e.status === 403 ? 'Admins only' : 'Could not load: ' + esc(e && e.message)) + '</div>'; }

  root.ArchaAdmin = { open: open };
})(window);
