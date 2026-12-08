// Paying by card, in the app: what you get (one payment: all styles, all designs, or everything) and the price → the admin's card (copy the number, pay in Payme, Click or
// any bank app) → the receipt screenshot → "we'll tell you in the bot". Or the free way: invite 5 friends.
// Also the tree styles (archa turlari) row on the owner's screen. The server side is src/pay.js.
(function (root) {
  root.ArchaPay = function (x) {
    // x: { http, t, esc, haptic, toast, tg, S, me(), tree() }
    var t = x.t, esc = x.esc, state = null, Shop = root.ArchaShop;
    var ICON = { card: '🎁', tree: '🎄', pro: '⭐', retry: '🔁' };
    var retryBase = 0; // one-more-try purchases left when the checkout opened: one more means it was bought
    var SKIN_N = root.ArchaTree.SKINS.length;
    function lang() { return root.I18N && I18N.get ? I18N.get() : 'uz'; }
    function skinName(i) { return (Shop.NAMES[lang()] || Shop.NAMES.uz).tree[i]; }
    function priceOf(item) { return Shop.price(item, state && state.prices); }
    /** A bundle's name from the texts, one style or design by its own name. */
    function label(item) { return Shop.parse(item) && Shop.parse(item).kind === 'bundle' ? t('pay.' + item) : Shop.name(item, lang()); }
    /** Open for this person: the classic always, otherwise as the server says (bought, a bundle, or tier 1 with friends). */
    function treeOpen(i) { return i === 0 || !!(state && state.owned && state.owned.trees && state.owned.trees.indexOf(Shop.TREES[i].id) >= 0); }
    function owns(item) {
      // a retake is bought again each time: "owned" here means one more arrived since the checkout opened
      if (item === 'retry') { return !!(state && (state.owned && state.owned.pro || Number(state.retries || 0) > retryBase)); }
      var p = Shop.parse(item), o = state && state.owned; if (!p || !o) { return false; }
      if (p.kind === 'bundle') { return item === 'pro' ? !!o.pro : !!o[item]; }
      return (p.kind === 'tree' ? o.trees : o.cards).indexOf(p.id) >= 0;
    }

    function som(n) { return t('pay.som', { n: String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') }); }
    function load() { return x.http('GET', '/api/pay').then(function (s) { state = s; return s; }); }
    function copy(text) {
      var done = function () { x.haptic('ok'); x.toast(t('pay.copied')); };
      try { if (navigator.clipboard && navigator.clipboard.writeText) { return navigator.clipboard.writeText(text).then(done, fallback); } } catch (e) {}
      fallback();
      function fallback() {
        var a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select();
        try { document.execCommand('copy'); } catch (e) {}
        a.remove(); done();
      }
    }
    function invite(own) {
      var link = own || (state && state.link); if (!link) { return; }
      var url = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(t('pay.inviteText'));
      try { x.tg.openTelegramLink(url); } catch (e) { window.open(url, '_blank'); }
    }

    /** The receipt as a small JPEG, plus a 64-bit picture fingerprint (the same screenshot sent twice is spotted).
     *  Some phones' WebViews draw a freshly loaded picture as nothing at all, and the receipt went out as a white page
     *  (7 Dec). So the drawing is checked: blank → drawn again from createImageBitmap, then the original file as it is
     *  if it is small enough, and only then "pick it again". */
    function blank(c) {
      var t = document.createElement('canvas'); t.width = 16; t.height = 16;
      var tx = t.getContext('2d'); tx.drawImage(c, 0, 0, 16, 16);
      var d = tx.getImageData(0, 0, 16, 16).data, lo = 255, hi = 0;
      for (var i = 0; i < d.length; i += 4) { var v = (d[i] + d[i + 1] + d[i + 2]) / 3; if (v < lo) { lo = v; } if (v > hi) { hi = v; } }
      return hi - lo < 6; // one flat colour: nothing was drawn
    }
    function fingerprint(src) {
      var h = document.createElement('canvas'); h.width = 9; h.height = 8;
      var hx = h.getContext('2d'); hx.drawImage(src, 0, 0, 9, 8);
      var px = hx.getImageData(0, 0, 9, 8).data, bits = '';
      for (var y = 0; y < 8; y++) { for (var i = 0; i < 8; i++) { var a = (y * 9 + i) * 4, b = a + 4; bits += (px[a] + px[a + 1] + px[a + 2]) > (px[b] + px[b + 1] + px[b + 2]) ? '1' : '0'; } }
      var hex = ''; for (var j = 0; j < 64; j += 4) { hex += parseInt(bits.slice(j, j + 4), 2).toString(16); }
      return hex;
    }
    function draw(src, w, h) {
      var k = Math.min(1, 1400 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      var cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(src, 0, 0, c.width, c.height);
      return c;
    }
    function done(c, res) {
      var data = c.toDataURL('image/jpeg', 0.82);
      if (data.length > 2.1e6) { data = c.toDataURL('image/jpeg', 0.6); }
      res({ data: data, hash: fingerprint(c) });
    }
    function asIs(file, res, rej) { // the original, when the phone can't draw it: only a small JPEG or PNG
      if (!/^image\/(jpeg|png)$/.test(file.type) || file.size > 1.5e6 || !window.FileReader) { rej(new Error('blank picture')); return; }
      var fr = new FileReader();
      fr.onload = function () { res({ data: String(fr.result), hash: '' }); };
      fr.onerror = function () { rej(new Error('blank picture')); };
      fr.readAsDataURL(file);
    }
    function shrink(file) {
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          var c = draw(im, im.width, im.height);
          if (!blank(c)) { URL.revokeObjectURL(url); done(c, res); return; }
          // drawn as nothing: let the picture finish decoding and try again, then another way, then the file itself
          var again = function () {
            URL.revokeObjectURL(url);
            if (!window.createImageBitmap) { asIs(file, res, rej); return; }
            createImageBitmap(file).then(function (bm) {
              var c2 = draw(bm, bm.width, bm.height);
              if (!blank(c2)) { done(c2, res); } else { asIs(file, res, rej); }
            }, function () { asIs(file, res, rej); });
          };
          var c1;
          (im.decode ? im.decode() : Promise.resolve()).then(function () {
            c1 = draw(im, im.width, im.height);
            if (!blank(c1)) { URL.revokeObjectURL(url); done(c1, res); } else { again(); }
          }, again);
        };
        im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('bad picture')); };
        im.src = url;
      });
    }

    /** Opens the checkout. item: 'card' | 'tree' | 'pro'. opts.onClose(bought?) runs when it closes. */
    function open(item, opts) {
      opts = opts || {};
      var m = document.createElement('div'); m.className = 'modal paymodal';
      m.innerHTML = '<div class="sheet paysheet"><div class="pay-load">⏳</div></div>';
      document.body.appendChild(m);
      item = Shop.sellAs(item); // one payment: a style or a design sells all of its kind
      var sheet = m.firstChild, pick = item, closed = false;
      function close() { if (closed) { return; } closed = true; m.classList.add('gone'); setTimeout(function () { m.remove(); }, 220); if (opts.onClose) { opts.onClose(); } }
      m.addEventListener('click', function (e) { if (e.target === m || (e.target.closest && e.target.closest('[data-x]'))) { x.S.tap(); close(); } });
      x.http('GET', '/api/pay').then(function (s) {
        state = s; retryBase = Number(s.retries || 0);
        x.http('POST', '/api/event', { type: 'pay_open', data: { item: item, from: opts.retry ? 'retry' : undefined } }).catch(function () {});
        if (s.wait) { return waiting(); }
        offer();
      }).catch(function () { x.toast(t('error')); close(); });

      function head(back) {
        return '<div class="pay-head">' + (back ? '<button class="pay-round" data-b aria-label="back">‹</button>' : '<span></span>') +
          '<button class="pay-round" data-x aria-label="close">✕</button></div>';
      }
      function bindBack(fn) { var b = sheet.querySelector('[data-b]'); if (b) { b.onclick = function () { x.S.tap(); fn(); }; } }

      // ── 1 · what you get, the price, or friends ──
      // one payment: all the styles (or all the designs), or everything together; two choices at most
      function offer() {
        var both = priceOf('tree') + priceOf('card');
        var choices = (item === 'pro' ? ['pro'] : [item, 'pro']).filter(function (it) { return !owns(it); });
        if (!choices.length) { x.toast(t('pay.open')); return close(); }
        if (choices.indexOf(pick) < 0) { pick = choices[0]; }
        // from the retake lock: Pro is chosen at first (the better deal), one try is a tap away
        if (item === 'retry' && !offer.seen && choices.indexOf('pro') >= 0) { pick = 'pro'; } offer.seen = true;
        // opened from the retake lock: the window talks about the retake (it used to sell styles and cards only,
        // and asked for 5 friends where the lock had said 3)
        var rt = opts.retry || null;
        var k = rt ? rt.need : state.need.tree, have = Math.min(rt ? rt.have : state.friends, k);
        var n = { t: Shop.TREES.length - 1, c: Shop.CARDS.filter(function (z) { return z.tier; }).length };
        sheet.innerHTML = head(false) +
          '<div class="pay-pill">PRO</div>' +
          (rt ? '<h2 class="pay-h pay-rt">' + t('pay.retryT') + '</h2>' : '') +
          (opts.preview ? '<p class="pay-note">' + t('pay.preview') + '</p>' : '') +
          '<div class="pay-opts">' + choices.map(function (it) {
            var save = it === 'pro' ? both - priceOf('pro') : 0;
            return '<button class="pay-opt' + (it === pick ? ' on' : '') + '" data-it="' + it + '">' +
              (it === 'pro' && choices.length > 1 ? '<span class="pay-best">' + t('pay.best') + '</span>' : '') +
              '<span class="pay-em">' + ICON[it] + '</span><span class="pay-txt"><b>' + t('pay.' + it) + '</b><small>' + t(rt && it === 'pro' ? 'pay.proRetrySub' : 'pay.' + it + 'Sub', n) + '</small></span>' +
              '<span class="pay-price">' + (save > 0 ? '<s>' + som(both) + '</s>' : '') + '<b>' + som(priceOf(it)) + '</b>' + (save > 0 ? '<em>' + t('pay.save', { n: som(save) }) + '</em>' : '') + '</span>' +
              '</button>';
          }).join('') + '</div>' +
          (state.on ? '<button class="btn paygo" id="pgo"><span class="pay-cardico"></span>' + t(x.tg ? 'pay.go' : 'pay.goTg', { n: som(priceOf(pick)) }) + '</button>' +
            (x.tg ? '' : '<p class="pay-note">' + t('pay.goTgSub') + '</p>')
            : '<p class="pay-note">' + t('pay.off') + '</p>') +
          // ⭐ Telegram Stars as the second way: any country, no card (src/pay.js starsLink sets the price)
          (x.tg && x.tg.openInvoice && state.stars && starsFor(pick) ? '<button class="btn ghost-card pay-stars" id="pstars">' + t('pay.stars', { n: starsFor(pick) }) + '</button>' : '') +
          // the free way (friends through your invite link) is offered in Telegram only; the website just sells
          (x.tg ? '<div class="pay-or"><span>' + t('pay.or') + '</span></div>' + '<div class="pay-fr"><div class="pay-frt">👥 ' + t(rt ? 'pay.retryFriends' : 'pay.friends', { k: k }) + '</div>' +
            '<div class="pay-dots">' + Array.apply(null, Array(k)).map(function (_, i) { return '<i class="' + (i < have ? 'on' : '') + '">' + (i < have ? '✓' : i + 1) + '</i>'; }).join('') + '</div>' +
            '<button class="btn green" id="pinv">' + t('pay.invite') + '</button></div>'
          : '');
        [].forEach.call(sheet.querySelectorAll('.pay-opt'), function (b) {
          b.onclick = function () { x.S.tap(); x.haptic(); pick = b.getAttribute('data-it'); offer(); };
        });
        if (sheet.querySelector('#pgo')) {
          sheet.querySelector('#pgo').onclick = function () {
            x.S.tap(); x.haptic();
            if (state.click && state.payme) { return choose(); }
            if (state.click) { return clickPay('click'); }
            if (state.payme) { return clickPay('payme'); }
            if (x.tg) { return card(); }
            // the website can't tell anyone their receipt was accepted: paying happens in the mini app, and the
            // website account (tree, games) moves along with the same link (/go in src/server.js)
            x.http('POST', '/api/event', { type: 'pay_to_tg', data: { item: pick } }).catch(function () {});
            location.href = '/go?pay=' + encodeURIComponent(pick); // same tab, like the other Telegram buttons: in-app browsers block new windows
          };
        }
        if (sheet.querySelector('#pinv')) { sheet.querySelector('#pinv').onclick = function () { x.S.tap(); x.haptic(); invite(rt && rt.link); }; }
        if (sheet.querySelector('#pstars')) { sheet.querySelector('#pstars').onclick = function () { x.S.tap(); x.haptic(); starsPay(this); }; }
      }

      // ── ⭐ Telegram Stars: Telegram's own payment sheet; the item opens when the bot hears the payment ──
      function starsFor(it) { var b = Shop.sellAs(it); return state.stars && Number(state.stars[b]) > 0 ? Number(state.stars[b]) : 0; }
      function starsPay(btn) {
        if (btn) { btn.disabled = true; }
        x.http('POST', '/api/pay/stars', { item: pick }).then(function (r) {
          x.http('POST', '/api/event', { type: 'pay_stars', data: { item: pick, stars: r.stars } }).catch(function () {});
          x.tg.openInvoice(r.url, function (status) {
            if (btn) { btn.disabled = false; }
            if (status !== 'paid') { x.http('POST', '/api/event', { type: 'pay_stars_cancel', data: { item: pick, status: status } }).catch(function () {}); return; }
            // Telegram says paid; the grant lands a moment later through the bot, so this watches for it
            sheet.innerHTML = head(false) + '<div class="pay-wait"><div class="pay-spin">⭐</div><h2 class="pay-h">' + t('pay.clickDone') + '</h2><p class="sub pay-sub">' + esc(label(pick)) + '</p></div>';
            var tries = 0;
            (function poll() {
              if (closed || ++tries > 40) { return; }
              setTimeout(function () {
                x.http('GET', '/api/pay').then(function (s) {
                  state = s;
                  if (owns(pick)) {
                    x.haptic();
                    x.http('POST', '/api/event', { type: 'pay_stars_done', data: { item: pick } }).catch(function () {});
                    sheet.innerHTML = head(false) + '<div class="pay-wait"><div class="pay-spin">🎉</div><h2 class="pay-h">' + t('pay.clickDone') + '</h2>' +
                      '<p class="sub pay-sub">' + esc(label(pick)) + '</p><button class="btn paygo" data-x>' + t('pay.clickOk') + '</button></div>';
                    return;
                  }
                  poll();
                }, poll);
              }, 1500);
            })();
          });
        }).catch(function () { if (btn) { btn.disabled = false; } x.toast(t('error')); });
      }

      // ── 2a · Click or Payme: pay on their page, the item opens here by itself (src/click.js, src/payme.js) ──
      var PNAME = { click: 'Click', payme: 'Payme' };
      function choose() {
        sheet.innerHTML = head(true) + '<h2 class="pay-h">' + t('pay.choose') + '</h2>' +
          '<p class="sub pay-sub">' + esc(label(pick)) + ' · ' + som(priceOf(pick)) + '</p>' +
          '<button class="btn paygo" id="pvclick">Click</button>' +
          '<button class="btn paygo pay-payme" id="pvpayme">Payme</button>';
        bindBack(offer);
        sheet.querySelector('#pvclick').onclick = function () { x.S.tap(); clickPay('click'); };
        sheet.querySelector('#pvpayme').onclick = function () { x.S.tap(); clickPay('payme'); };
      }
      function clickPay(via) {
        var back = state.click && state.payme ? choose : offer;
        sheet.innerHTML = head(true) + '<div class="pay-load">⏳</div>';
        bindBack(back);
        x.http('POST', '/api/pay/' + via, { item: pick }).then(function (r) {
          x.http('POST', '/api/event', { type: 'pay_' + via, data: { item: pick } }).catch(function () {});
          if (x.tg && x.tg.openLink) { x.tg.openLink(r.url); } else { location.href = r.url; }
          var tries = 0, done = false;
          sheet.innerHTML = head(true) +
            '<div class="pay-wait"><div class="pay-spin">💳</div><h2 class="pay-h">' + t('pay.clickWait', { p: PNAME[via] }) + '</h2>' +
            '<p class="sub pay-sub">' + esc(label(pick)) + ' · ' + som(r.amount) + '</p>' +
            '<p class="pay-hint">' + t('pay.clickHint') + '</p>' +
            '<button class="btn paygo" id="pagain">' + t('pay.clickAgain', { p: PNAME[via] }) + '</button>' +
            (x.tg && state.card ? '<button class="pay-alt" id="pcard">' + t('pay.clickCard') + '</button>' : '') + '</div>';
          bindBack(function () { done = true; back(); });
          sheet.querySelector('#pagain').onclick = function () { x.S.tap(); if (x.tg && x.tg.openLink) { x.tg.openLink(r.url); } else { location.href = r.url; } };
          if (sheet.querySelector('#pcard')) { sheet.querySelector('#pcard').onclick = function () { x.S.tap(); done = true; card(); }; }
          // the payment lands on our server from Click; this just watches for it (every 3 s, for 15 minutes)
          (function poll() {
            if (done || closed || ++tries > 300) { return; }
            setTimeout(function () {
              if (done || closed) { return; }
              x.http('GET', '/api/pay').then(function (s) {
                state = s;
                if (owns(pick)) {
                  done = true; x.haptic();
                  sheet.innerHTML = head(false) + '<div class="pay-wait"><div class="pay-spin">🎉</div><h2 class="pay-h">' + t('pay.clickDone') + '</h2>' +
                    '<p class="sub pay-sub">' + esc(label(pick)) + '</p><button class="btn paygo" data-x>' + t('pay.clickOk') + '</button></div>';
                  x.http('POST', '/api/event', { type: 'pay_' + via + '_done', data: { item: pick } }).catch(function () {});
                  return;
                }
                poll();
              }, poll);
            }, 3000);
          })();
        }).catch(function () { x.toast(t('error')); if (x.tg && state.card) { card(); } else { offer(); } });
      }

      // ── 2 · the card: copy the number, pay, come back ──
      function card() {
        var c = state.card, num = c.number.replace(/(\d{4})(?=\d)/g, '$1 '), amt = priceOf(pick);
        var bank = (c.bank || '').toLowerCase();
        sheet.innerHTML = head(true) +
          '<div class="pcard-wrap"><div class="pcard b-' + (bank || 'any') + '">' +
            '<div class="pcard-shine"></div><div class="pcard-snow"></div>' +
            '<div class="pcard-top"><span class="pcard-chip"></span><span class="pcard-bank"><i>)))</i>' + esc(c.bank || '') + '</span></div>' +
            '<button class="pcard-num" id="pnum">' + esc(num) + '<span class="pcopy"></span></button>' +
            '<div class="pcard-bot"><span>' + esc(c.name) + '</span><span class="pcard-brand">archa 🎄</span></div>' +
          '</div></div>' +
          '<button class="pay-amt" id="pamt">' + som(amt) + '<span class="pcopy"></span></button>' +
          '<p class="pay-hint">' + t('pay.send') + '<br><small>' + t('pay.how') + '</small></p>' +
          '<button class="btn paygo" id="ppaid">✅ ' + t('pay.paid') + '</button>';
        bindBack(offer);
        sheet.querySelector('#pnum').onclick = function () { copy(c.number); };
        sheet.querySelector('#pamt').onclick = function () { copy(String(amt)); };
        sheet.querySelector('#ppaid').onclick = function () { x.S.tap(); x.haptic(); receipt(); };
        x.http('POST', '/api/event', { type: 'pay_card', data: { item: pick } }).catch(function () {});
      }

      // ── 3 · the receipt screenshot ──
      function receipt() {
        var file = null;
        sheet.innerHTML = head(true) +
          '<h2 class="pay-h">' + t('pay.rcTitle') + '</h2><p class="sub pay-sub">' + t('pay.rcSub') + ' · ' + esc(label(pick)) + ' · ' + som(priceOf(pick)) + '</p>' +
          '<label class="pay-drop" id="pdrop"><input type="file" accept="image/*" id="pfile">' +
            '<span class="pay-up"></span><b>' + t('pay.pick') + '</b><small>' + t('pay.pickSub') + '</small></label>' +
          '<button class="btn paygo" id="psend" disabled>' + t('pay.upload') + '</button>';
        bindBack(card);
        var input = sheet.querySelector('#pfile'), drop = sheet.querySelector('#pdrop'), send = sheet.querySelector('#psend');
        input.onchange = function () {
          var f = input.files && input.files[0]; if (!f) { return; }
          file = f; send.disabled = false; x.haptic();
          var u = URL.createObjectURL(f);
          drop.classList.add('has');
          drop.innerHTML = '<input type="file" accept="image/*" id="pfile2"><img src="' + u + '" alt=""><small>' + t('pay.change') + '</small>';
          var again = drop.querySelector('#pfile2'); again.onchange = function () { input.files = again.files; input.onchange(); };
        };
        send.onclick = function () {
          if (!file) { return; }
          x.S.tap(); send.disabled = true; send.classList.add('busy'); send.textContent = '⏳';
          shrink(file).then(function (img) {
            return x.http('POST', '/api/pay/receipt', { item: pick, img: img.data, hash: img.hash }, 1);
          }).then(function (r) {
            state.wait = r.wait; x.haptic('ok'); x.S.star && x.S.star(); waiting(true);
            if (x.tg && x.askNotify) { x.askNotify(); } // the answer comes as a bot message: only if they let the bot write
            // remembered on this phone: if the bot can't tell them the answer (or on the website), the app shows it next time
            try { localStorage.setItem('archa_paywait', String(r.id)); } catch (e) {}
          }).catch(function (e) {
            send.disabled = false; send.classList.remove('busy'); send.textContent = t('pay.upload');
            x.haptic('error'); x.toast(e && e.status === 429 ? t('pay.many') : t('pay.err'));
          });
        };
      }

      // ── 4 · sent: the answer comes in the bot ──
      function waiting(fresh) {
        var w = state.wait;
        sheet.innerHTML = head(false) +
          '<div class="pay-wait' + (fresh ? ' fresh' : '') + '"><div class="pay-receipt"><i></i><i></i><i></i><b>✓</b></div>' +
          '<h2 class="pay-h">' + t('pay.waitTitle') + '</h2>' +
          '<p class="sub pay-sub">' + t('pay.waitFor', { n: esc(label(w.item)) }) + '</p>' +
          '<p class="pay-hint">' + t(x.tg ? 'pay.waitSub' : 'pay.waitSubWeb') + '</p></div>' +
          '<button class="btn green" data-x>OK</button>' +
          '<button class="link" id="pagain">' + t('pay.waitAgain') + '</button>';
        sheet.querySelector('#pagain').onclick = function () { x.S.tap(); pick = w.item; state.wait = null; if (state.on) { card(); } else { offer(); } };
      }
      return { close: close };
    }

    // ── the tree styles row on the owner's screen ──
    function swatch(i) {
      var S = ArchaTree.SKINS[i], c = S ? S.leaf : ['#2f9e5b', '#1f7f46', '#145f35'];
      return '<svg viewBox="0 0 40 46" aria-hidden="true"><defs><linearGradient id="sw' + i + '" x1="0" x2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset=".55" stop-color="' + c[1] + '"/><stop offset="1" stop-color="' + c[2] + '"/></linearGradient></defs>' +
        '<path d="M20 3 L31 18 L26 18 L35 31 L28 31 L37 41 L3 41 L12 31 L5 31 L14 18 L9 18 Z" fill="url(#sw' + i + ')"/>' +
        (i === 1 ? '<path d="M20 20 L24 27 L20 34 L16 27 Z" fill="#e0313b"/><path d="M20 24 L22 27 L20 30 L18 27 Z" fill="#ffc93c"/>' : '') +
        (i === 2 ? '<path d="M8 30.5 L32 30.5 M12 18 L28 18 M4 40.5 L36 40.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>' : '') +
        (i === 3 ? '<circle cx="15" cy="26" r="2" fill="#fff"/><circle cx="25" cy="34" r="2" fill="#fff"/><circle cx="22" cy="16" r="1.6" fill="#fff"/>' : '') +
        (i === 4 ? '<circle cx="14" cy="33" r="1" fill="#fff"/><circle cx="24" cy="24" r="1.2" fill="#ffe9a8"/><circle cx="19" cy="13" r="1" fill="#fff"/><circle cx="28" cy="36" r="1" fill="#fff"/>' : '') +
        (i === 5 ? '<path d="M10 39 L30 14 M17 40 L33 22 M5 34 L24 9" stroke="#fff" stroke-width="2.4" opacity=".75"/>' : '') +
        (i === 6 ? '<circle cx="15" cy="27" r="2.7" fill="#fff"/><circle cx="25" cy="35" r="2.7" fill="#fff"/><circle cx="21" cy="17" r="2.3" fill="#fff"/><circle cx="12" cy="37" r="2.2" fill="#fff"/>' : '') +
        (i === 7 ? '<path d="M8 30.5 Q14 33.5 20 30.5 T32 30.5 M12 18 Q20 21 28 18 M4 40.5 Q20 44 36 40.5" stroke="#fffaf2" stroke-width="2.2" fill="none" stroke-linecap="round"/><rect x="15" y="24" width="3" height="1.4" fill="#ffd23f"/><rect x="23" y="35" width="3" height="1.4" fill="#4dd4ac"/>' : '') +
        (i === 8 ? '<g fill="#ff6b82"><circle cx="15" cy="28" r="1.9"/><circle cx="18.4" cy="29.2" r="1.9"/><circle cx="16.6" cy="25.6" r="1.9"/><circle cx="25" cy="36" r="1.9"/><circle cx="28.2" cy="34.4" r="1.9"/><circle cx="22" cy="17" r="1.7"/></g>' : '') +
        (i === 9 ? '<circle cx="14" cy="22" r="1.4" fill="#fff3c8"/><circle cx="26" cy="15" r="1.1" fill="#fff"/><circle cx="23" cy="30" r="1.6" fill="#ffd36a"/><circle cx="16" cy="36" r="1.1" fill="#fff"/><circle cx="30" cy="38" r="1.3" fill="#ffe08a"/>' : '') +
        (i === 10 ? '<path d="M6 31 Q14 24 22 29 T38 25 L38 30 Q30 35 22 33 T6 36 Z" fill="#5cffc4" opacity=".6"/><circle cx="16" cy="18" r="1" fill="#fff"/><circle cx="26" cy="38" r="1" fill="#fff"/>' : '') +
        (i === 11 ? '<path d="M8 33 L20 21 L32 33 M14 39 L20 33 L26 39 M14 27 L20 21 L26 27 M17 18 L20 15 L23 18" stroke="#e9c97a" stroke-width="1.2" fill="none"/><circle cx="20" cy="33" r="1.5" fill="#f6dc8a"/><circle cx="20" cy="21" r="1.3" fill="#f6dc8a"/>' : '') +
        '<rect x="17" y="41" width="6" height="4" rx="1" fill="#7a4a14"/></svg>';
    }
    /** The style's lock and price, until it is known to be open for this person. */
    function lockTag(i) { return i ? '<i class="sk-lock">🔒</i>' : ''; }
    function markOpen(box) { [].forEach.call(box.querySelectorAll('[data-sk]'), function (b) { b.classList.toggle('open', treeOpen(Number(b.getAttribute('data-sk')))); }); }
    function skinCard(d) {
      var cur = d.tree.skin || 0;
      return '<div class="skincard" id="skincard"><div class="sk-top"><b>🎨 ' + t('skin.title') + '</b><span>' + t('skin.sub') + '</span></div><div class="sk-row">' +
        Array.apply(null, Array(SKIN_N)).map(function (_, i) {
          return '<button class="sk' + (i === cur ? ' on' : '') + (i === 0 ? ' open' : '') + '" data-sk="' + i + '">' + swatch(i) + '<span>' + esc(skinName(i)) + '</span>' + lockTag(i) + '</button>';
        }).join('') + '</div></div>';
    }
    /** Locks come off the styles this person has open once that is known. onSet(n) after the owner picks one. */
    function skinBind(root, d, onSet) {
      var box = root.querySelector('#skincard'); if (!box) { return; }
      var cur = d.tree.skin || 0;
      function mark(n) { [].forEach.call(box.querySelectorAll('.sk'), function (b) { b.classList.toggle('on', Number(b.getAttribute('data-sk')) === n); }); }
      if (state) { markOpen(box); }
      // the locks: asked once the row is on screen (not on every open of the owner's tree)
      else if (window.IntersectionObserver) {
        var io = new IntersectionObserver(function (es) {
          if (!es[0].isIntersecting) { return; }
          io.disconnect(); load().then(function () { markOpen(box); }).catch(function () {});
        });
        io.observe(box);
      }
      [].forEach.call(box.querySelectorAll('.sk'), function (b) {
        b.onclick = function () {
          var n = Number(b.getAttribute('data-sk')); x.S.tap(); x.haptic();
          var tree = x.tree(); if (tree && tree.skin) { tree.skin(n); }
          var known = state ? Promise.resolve(state) : load();
          known.then(function () {
            markOpen(box);
            if (treeOpen(n)) {
              return x.http('POST', '/api/skin', { skin: n }).then(function () {
                cur = n; d.tree.skin = n; mark(n); x.toast(t('skin.set', { n: skinName(n) })); if (onSet) { onSet(n); }
              });
            }
            // not theirs yet: the tree turns into it with a little sparkle first, then the checkout for this one comes up
            mark(n);
            var tr0 = x.tree(); if (tr0 && tr0.sparkle) { [[180, 60], [130, 220], [235, 260], [160, 380], [220, 430]].forEach(function (q, k) { setTimeout(function () { tr0.sparkle(q[0], q[1]); }, k * 120); }); }
            setTimeout(function () {
              open('tree:' + Shop.TREES[n].id, { preview: true, onClose: function () {
                markOpen(box);
                if (treeOpen(n)) { return; }
                var tr = x.tree(); if (tr && tr.skin) { tr.skin(cur); } mark(cur);
              } });
            }, 1300);
          }).catch(function () { var tr = x.tree(); if (tr && tr.skin) { tr.skin(cur); } mark(cur); x.toast(t('error')); });
        };
      });
    }

    /** A reward ad from AdsGram (https://adsgram.ai): their script is only fetched the first time someone taps the
     *  button, so nobody else downloads it. Resolves when the ad was watched to the end, rejects otherwise. */
    var adCtl = null, adBlock = '';
    function showAd(block) {
      return new Promise(function (ok, no) {
        function go() {
          try {
            if (!adCtl || adBlock !== block) { adCtl = window.Adsgram.init({ blockId: String(block) }); adBlock = block; }
            adCtl.show().then(function (r) { if (r && r.done) { ok(); } else { no(r); } }, no);
          } catch (e) { no(e); }
        }
        if (window.Adsgram) { return go(); }
        var sc = document.createElement('script'); sc.src = 'https://sad.adsgram.ai/js/sad.min.js'; sc.async = true;
        sc.onload = go; sc.onerror = function () { no(new Error('ad script')); };
        document.head.appendChild(sc);
      });
    }

    /** The 🎨 sheet: pick a style and the tree changes right away; a locked one shows its own price under the row. */
    function styleSheet(d, onSet) {
      var cur = d.tree.skin || 0, pick = cur, closed = false;
      var m = document.createElement('div'); m.className = 'modal clear stylemodal';
      m.innerHTML = '<div class="sheet stylesheet"><div class="grip"></div><h2>🎨 ' + t('skin.title') + '</h2><p class="sub">' + t('skin.live') + '</p><div class="st-row">' +
        Array.apply(null, Array(SKIN_N)).map(function (_, i) {
          return '<button class="st' + (i === cur ? ' on' : '') + (i === 0 ? ' open' : '') + '" data-sk="' + i + '">' + (i ? '<span class="lk">🔒</span>' : '') + swatch(i) + '<span class="st-n">' + esc(skinName(i)) + '</span>' +
            '</button>';
        }).join('') + '</div><div class="st-cta" id="stcta" hidden></div></div>';
      document.body.appendChild(m);
      x.http('POST', '/api/event', { type: 'style_open' }).catch(function () {});
      function mark(n) { [].forEach.call(m.querySelectorAll('.st'), function (b) { b.classList.toggle('on', Number(b.getAttribute('data-sk')) === n); }); }
      function close() {
        if (closed) { return; } closed = true;
        var tr = x.tree(); if (pick !== cur && tr && tr.skin) { tr.skin(cur); } // only tried on, not theirs
        m.classList.add('gone'); setTimeout(function () { m.remove(); }, 220);
      }
      function apply(n) {
        return x.http('POST', '/api/skin', { skin: n }).then(function () {
          cur = n; pick = n; d.tree.skin = n; mark(n); m.querySelector('#stcta').hidden = true;
          x.haptic('ok'); x.toast(t('skin.set', { n: skinName(n) })); if (onSet) { onSet(n); }
        });
      }
      m.addEventListener('click', function (e) { if (e.target === m) { close(); } });
      (state ? Promise.resolve(state) : load()).then(function () { markOpen(m); }).catch(function () {});
      [].forEach.call(m.querySelectorAll('.st'), function (b) {
        b.onclick = function () {
          var n = Number(b.getAttribute('data-sk')); x.S.tap(); x.haptic();
          pick = n; mark(n);
          var tr = x.tree(); if (tr && tr.skin) { tr.skin(n); if (n && tr.sparkle) { [[180, 70], [125, 230], [240, 270], [170, 400]].forEach(function (q, k) { setTimeout(function () { tr.sparkle(q[0], q[1]); }, k * 110); }); } }
          var cta = m.querySelector('#stcta'), sub = m.querySelector('.stylesheet > .sub');
          (state ? Promise.resolve(state) : load()).then(function (s) {
            markOpen(m);
            // a style that's theirs: everyone sees it now; a locked one is only being tried on
            if (sub) { sub.textContent = t(treeOpen(n) ? 'skin.live' : 'skin.preview'); }
            if (treeOpen(n)) { return apply(n); }
            var item = 'tree';
            cta.hidden = false;
            cta.innerHTML = (s.on ? '<button class="btn paygo" id="stbuy">' + t('skin.unlock', { n: som(priceOf(item)) }) + '</button>' : '') +
              (x.tg ? '<small>' + t('skin.orFriends', { k: s.need.tree }) + '</small>' : '') +
              (s.ads && s.ads.reward && x.tg ? '<button class="btn ghost-card" id="stad">' + t('skin.ad') + '</button>' : '');
            var bb = cta.querySelector('#stbuy');
            if (bb) { bb.onclick = function () { x.S.tap(); x.haptic(); open(item, { preview: true, onClose: function () { markOpen(m); if (treeOpen(pick)) { apply(pick).catch(function () {}); } } }); }; }
            if (!s.on) { cta.onclick = function () { open(item); }; }
            var ab = cta.querySelector('#stad');
            if (ab && !m.adShown) { m.adShown = true; x.http('POST', '/api/event', { type: 'ad_show' }).catch(function () {}); }
            if (ab) {
              ab.onclick = function (e) {
                e.stopPropagation(); x.S.tap(); x.haptic();
                var want = n, it = 'tree:' + Shop.TREES[want].id;
                ab.disabled = true;
                x.http('POST', '/api/event', { type: 'ad_open' }).catch(function () {});
                showAd(s.ads.reward).then(function () {
                  return x.http('POST', '/api/ad/reward', { item: it }).then(function () {
                    if (state && state.owned && state.owned.trees.indexOf(Shop.TREES[want].id) < 0) { state.owned.trees.push(Shop.TREES[want].id); }
                    markOpen(m); x.toast(t('skin.adDone', { n: skinName(want) }));
                    if (pick === want) { return apply(want); }
                  }, function (er) { x.toast(t(er && er.status === 429 ? 'skin.adMax' : 'error')); });
                }, function (r) {
                  // AdsGram: closed before the end, or nothing to show right now (description says which)
                  var why = String((r && (r.description || r.state || r.message)) || 'unknown').slice(0, 60);
                  x.http('POST', '/api/event', { type: 'ad_skip', data: { why: why } }).catch(function () {});
                  x.toast(t('skin.adNo'));
                }).then(function () { ab.disabled = false; }, function () { ab.disabled = false; });
              };
            }
          }).catch(function () { x.toast(t('error')); });
        };
      });
      return { close: close };
    }

    return { open: open, load: load, skinCard: skinCard, skinBind: skinBind, styleSheet: styleSheet, swatch: swatch, state: function () { return state; } };
  };
})(window);
