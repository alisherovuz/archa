// 📺 Ads from AdsGram and Monetag (ad networks made for Telegram mini apps; they find advertisers and pay us).
// The server decides if ads are on and hands the IDs in /api/me (src/ads.js, /ads in the bot); without them nothing here
// loads. Each place asks AdsGram first and Monetag if AdsGram has nothing to show.
// - rewarded(): the person asked for it (a free retake for a short video). True only when watched to the end.
// - inter(): a full-screen ad, at most cfg.inter a day, never on the first open of the day.
(function (root) {
  var cfg = null, ev = function () {}, scripts = {}, opens = 0;
  var day = function () { return new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10); };
  var store = {
    get: function (k) { try { return Number(localStorage.getItem('ads_' + k + '_' + day())) || 0; } catch (e) { return 0; } },
    add: function (k) { try { localStorage.setItem('ads_' + k + '_' + day(), String(store.get(k) + 1)); } catch (e) {} }
  };

  function load(src, attrs) {
    if (scripts[src]) { return scripts[src]; }
    scripts[src] = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      for (var k in (attrs || {})) { s.setAttribute(k, attrs[k]); }
      s.onload = function () { ok(); }; s.onerror = function () { delete scripts[src]; no(new Error('load ' + src)); };
      document.head.appendChild(s);
      setTimeout(function () { no(new Error('timeout ' + src)); }, 12000);
    });
    return scripts[src];
  }
  function adsgram(blockId) {
    return load('https://sad.adsgram.ai/js/sad.min.js').then(function () {
      if (!root.Adsgram) { throw new Error('no Adsgram'); }
      return root.Adsgram.init({ blockId: blockId }).show(); // resolves when watched (rewarded) or closed (interstitial)
    });
  }
  function monetag() {
    var fn = 'show_' + cfg.mt;
    return load('https://libtl.com/sdk.js', { 'data-zone': cfg.mt, 'data-sdk': fn }).then(function () {
      if (typeof root[fn] !== 'function') { throw new Error('no Monetag'); }
      return root[fn]();
    });
  }

  /** A video the person asked for. Resolves true when it was watched to the end. */
  function rewarded(place) {
    if (!cfg || !cfg.rewarded) { return Promise.resolve(false); }
    ev('ad_r_show', { place: place });
    var viaMonetag = function () {
      if (!cfg.mt) { return false; }
      return monetag().then(function (r) {
        // Monetag's promise also resolves when the person closes the ad early: only "valued" counts
        return !!(r && r.reward_event_type === 'valued');
      });
    };
    var first = cfg.ag && cfg.ag.r ? adsgram(cfg.ag.r).then(function (r) { return !r || r.done !== false; }, function () { return viaMonetag(); }) : Promise.resolve(viaMonetag());
    return first.then(function (ok) {
      ev(ok ? 'ad_r_done' : 'ad_none', { place: place });
      return !!ok;
    }, function (e) { ev('ad_fail', { place: place, net: String(e && e.message || '').slice(0, 20) }); return false; });
  }

  /** A full-screen ad at a natural pause. Quietly does nothing when it's not time. */
  function inter(place) {
    if (!cfg || !cfg.inter || opens < 2 || store.get('i') >= cfg.inter) { return; }
    if (document.querySelector('.modal, .sheet-open')) { return; } // never on top of something the person is doing
    store.add('i');
    ev('ad_i_show', { place: place });
    var viaMonetag = function () { return cfg.mt ? monetag() : null; };
    var p = cfg.ag && cfg.ag.i ? adsgram(cfg.ag.i).catch(viaMonetag) : Promise.resolve(viaMonetag());
    p.catch(function (e) { ev('ad_fail', { place: place, net: String(e && e.message || '').slice(0, 20) }); });
  }

  /** cfg from /api/me; event(type, data) counts what happened. Called once when the app opens. */
  function init(c, event) {
    cfg = c || null; ev = event || ev;
    if (!cfg) { return; }
    store.add('open'); opens = store.get('open');
    // warm up the scripts in the background so a tap shows the video right away
    setTimeout(function () {
      if (cfg.ag && (cfg.ag.r || cfg.ag.i)) { load('https://sad.adsgram.ai/js/sad.min.js').catch(function () {}); }
    }, 4000);
  }

  root.ArchaAds = { init: init, rewarded: rewarded, inter: inter, canRewarded: function () { return !!(cfg && cfg.rewarded); } };
})(window);
