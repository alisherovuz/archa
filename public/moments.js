// The things that make people wait for something: the New Year letter box (sealed until 1 January 00:00), writing a
// letter after a friend's quiz, the box opening on New Year's night, and the "Archa 2026" teaser for the year's recap.
// Letters are the same ones as in the bot (src/letters.js); this is the app's side of them.
(function (root) {
  root.ArchaMoments = function (x) {
    // x: { http, t, esc, haptic, toast, tg, S, me(), tree() }
    var t = x.t, esc = x.esc;
    var WRAP_AT = Date.parse('2026-12-28T15:00:00Z'); // Archa 2026 opens 28 December, 20:00 Tashkent

    function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
    function sheet(html, cls, onClose) {
      var m = el('<div class="modal ' + (cls || '') + '"><div class="sheet">' + html + '</div></div>');
      var closed = false;
      m.close = function () { if (closed) { return; } closed = true; m.classList.add('gone'); setTimeout(function () { m.remove(); }, 220); if (onClose) { onClose(); } };
      m.addEventListener('click', function (e) { if (e.target === m || (e.target.closest && e.target.closest('[data-x]'))) { x.S.tap(); m.close(); } });
      document.body.appendChild(m);
      return m;
    }
    function share(link, text) {
      var url = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
      try { if (x.tg) { x.tg.openTelegramLink(url); } else { window.open(url, '_blank'); } } catch (e) { window.open(url, '_blank'); }
    }
    /** Uzbek "to someone": -ga, but -ka after k and -qa after q (Nurbekka, Farruqqa, Malikaga). */
    function dat(name) { var n = String(name || ''), l = n.slice(-1).toLowerCase(); return n + (l === 'k' ? 'ka' : l === 'q' ? 'qa' : 'ga'); }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    /** Days · hours · minutes until a moment, ticking while it is on screen. */
    function countdown(at, box) {
      function draw() {
        if (!box.isConnected) { clearInterval(iv); return; }
        var ms = Math.max(0, at - Date.now()), m = Math.floor(ms / 60000);
        box.innerHTML = '<div><b>' + Math.floor(m / 1440) + '</b><small>' + t('cd.d') + '</small></div><div><b>' + pad(Math.floor(m / 60) % 24) + '</b><small>' + t('cd.h') + '</small></div><div><b>' + pad(m % 60) + '</b><small>' + t('cd.m') + '</small></div>';
      }
      var iv = setInterval(draw, 10000); draw();
    }
    function ago(iso) {
      var h = Math.floor((Date.now() - Date.parse(iso)) / 3600000);
      return h < 1 ? t('ago.now') : h < 24 ? t('ago.h', { n: h }) : h < 48 ? t('ago.y') : t('ago.d', { n: Math.floor(h / 24) });
    }

    // ── the letter box on the tree, and its badge ──
    var MAIL = '<svg viewBox="0 0 64 74" aria-hidden="true"><rect x="22" y="54" width="20" height="18" rx="2" fill="#6b3f1f"/><path d="M6 26 Q6 6 32 6 Q58 6 58 26 L58 56 L6 56 Z" fill="#e0313b" stroke="#7d1714" stroke-width="2"/>' +
      '<path d="M6 26 Q6 6 32 6 Q58 6 58 26" fill="none" stroke="#ff8a8f" stroke-width="3" opacity=".6"/><rect x="16" y="22" width="32" height="5" rx="2.5" fill="#5a0f15"/>' +
      '<g class="mb-env" transform="translate(19 8) rotate(-8)"><rect width="26" height="17" rx="2" fill="#fff6e5" stroke="#d9b98a"/><path d="M0 0 L13 10 L26 0" fill="none" stroke="#d9b98a" stroke-width="1.5"/><circle cx="13" cy="10" r="3.2" fill="#e0313b"/></g>' +
      '<text x="32" y="46" text-anchor="middle" font-size="12" font-weight="900" fill="#ffe9b0" font-family="Nunito, sans-serif">2027</text></svg>';
    function mailbox(stage, n, onTap) {
      if (!stage || stage.querySelector('.mailbox')) { return; }
      var b = el('<button class="mailbox" aria-label="' + esc(t('nl.title')) + '">' + MAIL + (n ? '<b class="n">' + n + '</b>' : '') + '</button>');
      b.onclick = function () { x.S.tap(); x.haptic(); onTap(); };
      stage.appendChild(b);
    }

    // ── 1 · your box ──
    /** One sealed letter. With clues (src/letters.js peekOf): the writer's first letter, emojis and the words open so far,
     *  every other word a smudge of ink as long as the word, so it is almost readable and never quite. */
    function more(l) { return l.self || !l.id ? '' : '<span class="env-more" role="button" tabindex="0" data-lid="' + l.id + '" aria-label="' + esc(t('nl.actions')) + '">⋯</span>'; }
    function envelope(l, i) {
      if (!l.peek) { return '<div class="env"><span class="seal">🔒</span><b>' + (l.self ? t('nl.self') : t('nl.sealed')) + '</b><small>' + ago(l.at) + '</small>' + more(l) + '</div>'; }
      var p = l.peek, k = i % 4;
      var ink = p.t.map(function (w) {
        if (typeof w === 'number') { return '<i style="width:' + (0.5 + w * 0.5).toFixed(1) + 'em"></i>'; }
        return /[A-Za-z\u00C0-\u024F\u0400-\u04FF]/.test(w) ? '<em>' + esc(w) + '</em>' : '<u>' + esc(w) + '</u>';
      }).join(' ') + (p.more ? ' …' : '');
      return '<button class="env peek c' + k + (p.t.length > 30 ? ' long' : '') + '" style="--r:' + [-1.2, 0.8, -0.5, 1.1][k] + 'deg"><span class="seal">💌</span><span class="pk">' +
        '<span class="pk-top"><b>' + esc(l.who) + '</b><small>' + ago(l.at) + '</small></span><span class="ink">' + ink + '</span>' +
        '<span class="pk-foot">' + (p.next > 1 ? t('nl.peekIn', { d: p.next }) : t(p.next === 1 || (p.next === undefined && p.open < p.max) ? 'nl.peekNext' : 'nl.peekMax')) + '</span></span>' + more(l) + '</button>';
    }
    /** ⋯ on a letter: take it out of the box, or report it (out of the box too, and we look at it). */
    function letterActions(id, done) {
      var a = sheet('<div class="lbox"><h2>' + t('nl.actions') + '</h2><p class="sub">' + t('nl.actSub') + '</p>' +
        '<button class="btn ghost-card" id="lhide">🙈 ' + t('nl.hide') + '</button><div style="height:10px"></div>' +
        '<button class="btn" id="lrep" style="background:#e0313b;box-shadow:0 4px 0 #9e1d27">🚩 ' + t('nl.report') + '</button>' +
        '<button class="link" data-x>' + t('fresh.later') + '</button></div>', 'lmodal lact');
      function go(kind, btn) {
        btn.disabled = true; x.S.tap();
        x.http('POST', '/api/letters/' + id + '/' + kind, {}, 1).then(function () {
          x.haptic('ok'); x.toast(t(kind === 'report' ? 'nl.reported' : 'nl.hidden')); a.close(); if (done) { done(); }
        }).catch(function () { btn.disabled = false; x.toast(t('error')); });
      }
      a.querySelector('#lhide').onclick = function () { go('hide', this); };
      a.querySelector('#lrep').onclick = function () { go('report', this); };
    }
    function letterBox(opts) {
      opts = opts || {};
      var m = sheet('<div class="lbox"><div class="pay-load">⏳</div></div>', 'lmodal');
      var s = m.firstChild;
      x.http('GET', '/api/letters').then(function (b) {
        x.http('POST', '/api/event', { type: 'nl_open_box', data: { n: b.n, open: b.open } }).catch(function () {});
        if (b.open && b.n) { m.close(); return nyNight(b.list); }
        s.innerHTML = '<div class="pay-head"><span></span><button class="pay-round" data-x aria-label="close">✕</button></div>' +
          '<div class="lbox"><div class="lb-art">' + MAIL + (b.n ? '<b class="n">' + b.n + '</b>' : '') + '</div>' +
          '<h2>' + t(b.open ? 'nl.opened' : 'nl.title') + '</h2><p class="sub">' + t(b.open ? 'nl.emptyOpen' : 'nl.sub') + '</p>' +
          (b.open ? '' : '<div class="cdown" id="lcd"></div>') +
          (b.n ? (b.list.some(function (l) { return l.peek; }) ? '<p class="pk-rule">' + t('nl.peekRule') + '</p>' : '') +
            '<div class="envs">' + b.list.slice().reverse().slice(0, 30).map(envelope).join('') + '</div>' : '<p class="lb-empty">' + t('nl.empty') + '</p>') +
          '<button class="btn" id="lshare">' + t('nl.share') + '</button><div style="height:12px"></div>' +
          '<button class="btn insta" id="lstory" style="margin-top:0">' + t('nl.storyBtn') + '</button><div style="height:12px"></div>' +
          '<button class="btn ghost-card" id="lself" style="margin-top:0">' + t('nl.writeSelf') + '</button></div>';
        if (!b.open) { countdown(Date.parse(b.at), s.querySelector('#lcd')); }
        [].forEach.call(s.querySelectorAll('.env.peek.long'), function (e) { e.onclick = function () { x.S.tap(); e.classList.toggle('big'); }; });
        [].forEach.call(s.querySelectorAll('.env-more'), function (e) {
          e.onclick = function (ev) { ev.stopPropagation(); x.S.tap(); letterActions(e.getAttribute('data-lid'), function () { m.close(); letterBox(opts); }); };
        });
        s.querySelector('#lshare').onclick = function () { x.S.tap(); x.haptic(); shareBox(b, this); };
        s.querySelector('#lstory').onclick = function () { x.S.tap(); x.haptic(); x.shareStory(b, this); };
        s.querySelector('#lself').onclick = function () { x.S.tap(); m.close(); compose('me', null, function () { letterBox(opts); }); };
      }).catch(function () { x.toast(t('error')); m.close(); });
    }

    /** Share my box: Telegram's own share sheet with the picture of the box and a "write me a letter" button. */
    function shareBox(b, btn) {
      if (!x.tg || !x.tg.shareMessage) { return share(b.link, t('nl.shareText')); }
      if (btn) { btn.disabled = true; }
      x.http('POST', '/api/share', { box: true, lang: I18N.get() }, 1).then(function (r) { x.tg.shareMessage(r.id); })
        .catch(function () { share(b.link, t('nl.shareText')); })
        .then(function () { if (btn) { btn.disabled = false; } });
    }
    /** Opened from a shared box (startapp=ny<id>): straight to writing that person a letter. */
    function writeTo(id) {
      var me = x.me();
      if (me && me.user && Number(me.user.id) === Number(id)) { return letterBox(); }
      // a web visitor's id is negative: the url's :id can't carry a '-', so it goes as ?id= instead (src/server.js)
      var url = Number(id) < 0 ? '/api/letters/to?id=' + id : '/api/letters/to/' + id;
      x.http('GET', url).then(function (u) { compose('u' + id, u.name); }).catch(function () { x.toast(t('error')); });
    }

    // ── 2 · writing one: a sheet of paper, sealed with a tap ──
    function compose(to, name, after) {
      var self = to === 'me';
      var m = sheet('<div class="pay-head"><span></span><button class="pay-round" data-x aria-label="close">✕</button></div>' +
        '<div class="paper"><div class="stamp">🎄</div><div class="to">' + (self ? t('nl.toSelf') : t('nl.to', { n: esc(name), d: esc(dat(name)) })) + '</div>' +
        '<textarea class="ptxt" maxlength="500" placeholder="' + esc(t(self ? 'nl.phSelf' : 'nl.ph')) + '"></textarea>' +
        '<div class="sig">✍️ ' + esc(self ? t('nl.me') : (x.me().user.name || '')) + '</div></div>' +
        '<p class="lock-note"><span>' + (self ? t('nl.noteSelf') : t('nl.note', { n: esc(name) })) + '</span> · <span class="lcnt">0/500</span></p>' +
        '<button class="btn seal" id="lseal">' + t('nl.seal') + '</button>', 'lmodal compose');
      var ta = m.querySelector('.ptxt'), cnt = m.querySelector('.lcnt'), btn = m.querySelector('#lseal');
      ta.oninput = function () { cnt.textContent = ta.value.length + '/500'; };
      setTimeout(function () { try { ta.focus(); } catch (e) {} }, 350);
      btn.onclick = function () {
        var text = ta.value.trim();
        if (!text) { ta.focus(); ta.classList.add('shake'); setTimeout(function () { ta.classList.remove('shake'); }, 500); return; }
        btn.disabled = true; x.S.tap();
        x.http('POST', '/api/letters', { to: to, text: text }, 1).then(function () {
          // the paper folds into an envelope and flies off
          x.haptic('ok'); if (x.S.bell) { x.S.bell(8); }
          m.querySelector('.sheet').classList.add('sealed');
          setTimeout(function () {
            m.close();
            if (self) { x.toast(t('nl.sentSelf')); if (after) { after(); } return; }
            var d = sheet('<div class="lbox"><div class="lb-art sent">' + MAIL + '</div><h2>' + t('nl.sent') + '</h2><p class="sub">' + t('nl.sentSub', { n: esc(name) }) + '</p>' +
              '<button class="btn" id="lmine">' + t('nl.mine') + '</button><button class="link" data-x>OK</button></div>', 'lmodal');
            d.querySelector('#lmine').onclick = function () { x.S.tap(); d.close(); letterBox(); };
          }, 900);
        }).catch(function (e) {
          btn.disabled = false; x.haptic('error');
          var c = e && e.message;
          x.toast(c === 'long' ? t('nl.long') : c === 'enough' ? t('nl.enough') : c === 'daily' ? t('nl.daily') : c === 'rude' ? t('nl.rude') : c === 'blocked' ? t('nl.blocked') : t('error'));
          if (c === 'rude') { ta.focus(); }
        });
      };
    }
    /** Under a friend's result: write the owner a letter for New Year. */
    function friendCard(d) {
      return '<button class="lcard-cta" id="lwrite"><span class="lc-ic">💌</span><span class="lc-tx"><b>' + t('nl.write', { n: esc(d.tree.ownerName), d: esc(dat(d.tree.ownerName)) }) + '</b><small>' + t('nl.writeSub') + '</small></span><span class="rg-go">›</span></button>';
    }
    function friendBind(root, d) {
      var b = root.querySelector('#lwrite'); if (!b) { return; }
      b.onclick = function () { x.S.tap(); x.haptic(); x.needName(function () { compose(d.tree.code, d.tree.ownerName); }); };
    }

    // ── 3 · New Year's night: the box opens, one letter at a time ──
    function nyNight(list) {
      var i = 0, n = document.createElement('div'); n.className = 'nynight';
      var cols = ['#ffc93c', '#ff6fae', '#4dd4ac', '#4db3ff', '#fff'], fw = '';
      for (var k = 0; k < 60; k++) { fw += '<i class="fw" style="left:' + (k * 37 % 100) + '%;top:' + (k * 61 % 100) + '%;background:' + cols[k % 5] + ';animation-delay:' + (k * 0.13 % 3).toFixed(2) + 's"></i>'; }
      n.innerHTML = fw + '<button class="pay-round ny-x" aria-label="close">✕</button><div class="nyt">' + t('nl.ny') + '</div><h1 class="nyh">' + t('nl.opened') + '</h1><div class="ny-slot"></div>' +
        '<div class="nyprog">' + list.map(function () { return '<i></i>'; }).join('') + '</div><button class="btn" id="nynext"></button>';
      document.body.appendChild(n);
      x.S.star && x.S.star(); x.haptic('ok');
      n.querySelector('.ny-x').onclick = function () { n.remove(); };
      function show() {
        var l = list[i], slot = n.querySelector('.ny-slot');
        slot.innerHTML = '<div class="lcard in"><div class="hd"><span>💌 ' + (i + 1) + ' / ' + list.length + '</span><span class="seal2">✓</span></div><p>' + esc(l.text) + '</p><div class="sig">' + (l.self ? t('nl.fromSelf') : esc(l.name)) + '</div></div>' +
          (l.self || !l.id ? '' : '<button class="link ny-rep" id="nyrep">🚩 ' + t('nl.report') + '</button>');
        var rb = slot.querySelector('#nyrep');
        if (rb) { rb.onclick = function () { x.S.tap(); letterActions(l.id, function () { list.splice(i, 1); if (!list.length) { n.remove(); return; } if (i >= list.length) { i = list.length - 1; } show(); }); }; };
        [].forEach.call(n.querySelectorAll('.nyprog i'), function (b, k) { b.classList.toggle('on', k <= i); });
        n.querySelector('#nynext').textContent = i + 1 < list.length ? t('nl.next') : t('nl.done');
      }
      n.querySelector('#nynext').onclick = function () { x.S.tap(); x.haptic(); if (i + 1 < list.length) { i++; show(); } else { n.remove(); } };
      show();
    }

    // ── Archa 2026: the card that says something big is coming ──
    function wrapCard(d) {
      // whole days left, as the film's own countdown shows them (24 days 7 hours → 24); the last day says 1, not 0
      var left = WRAP_AT - Date.now(), days = left <= 0 ? 0 : Math.max(1, Math.floor(left / 86400000)), top = d.board[0];
      return '<button class="cd wrap" id="wrapcard"><h4><span>' + t('wr.card') + '</span><span>🔒</span></h4><div class="big">' + t('wr.q') + '</div>' +
        '<div class="blur">' + t('wr.blur', { n: d.board.length, p: top ? esc(top.name) : '???' }) + '</div><span class="chip2">' + t('wr.chip', { n: days }) + '</span></button>';
    }
    function wrapTeaser(d) {
      x.http('POST', '/api/event', { type: 'wrap_open' }).catch(function () {});
      var top = d.board[0], asked = false;
      try { asked = localStorage.getItem('archa_wrapwait') === '1'; } catch (e) {}
      var n = document.createElement('div'); n.className = 'teaser';
      var sp = ''; for (var k = 0; k < 40; k++) { sp += '<i class="spark" style="left:' + (k * 53 % 100) + '%;top:' + (k * 29 % 100) + '%;animation-delay:' + (k * 0.21 % 3).toFixed(2) + 's"></i>'; }
      n.innerHTML = sp + '<button class="pay-round ny-x" aria-label="close">✕</button><div class="tt">' + t('wr.soon') + '</div><h1>' + t('wr.title') + '</h1><p class="ts">' + t('wr.sub') + '</p>' +
        '<div class="fan"><div class="sl"><b>' + t('wr.s2') + '</b><div class="n">👑</div><div class="l">' + (top ? esc(top.name) + ' · ' + (top.pts != null ? top.pts : top.score) + '/' + ((d.tree && d.tree.of) || 10) : '???') + '</div></div>' +
        '<div class="sl"><b>' + t('wr.s3') + '</b><div class="n">🕵️</div><div class="l">' + t('wr.s3l') + '</div></div>' +
        '<div class="sl"><b>' + t('wr.s1') + '</b><div class="n">' + d.board.length + '</div><div class="l">' + t('wr.s1l') + '</div><span class="lk">🔒</span></div></div>' +
        '<div class="cdown" id="wcd"></div><button class="btn" id="wnot">' + t(asked ? 'wr.notified' : 'wr.notify') + '</button><p class="hint">' + t('wr.hint') + '</p>';
      document.body.appendChild(n);
      countdown(WRAP_AT, n.querySelector('#wcd'));
      n.querySelector('.ny-x').onclick = function () { x.S.tap(); n.classList.add('gone'); setTimeout(function () { n.remove(); }, 250); };
      var b = n.querySelector('#wnot');
      if (asked) { b.classList.add('done'); }
      b.onclick = function () {
        if (b.classList.contains('done')) { return; }
        x.S.tap(); x.haptic('ok'); b.classList.add('done'); b.textContent = t('wr.notified');
        try { localStorage.setItem('archa_wrapwait', '1'); } catch (e) {}
        x.http('POST', '/api/wrap/notify', {}).catch(function () {});
      };
    }

    return { writeTo: writeTo, shareBox: shareBox, mailbox: mailbox, letterBox: letterBox, compose: compose, friendCard: friendCard, friendBind: friendBind, nyNight: nyNight, wrapCard: wrapCard, wrapTeaser: wrapTeaser };
  };
})(window);
