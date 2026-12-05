// Product analytics and session replay (PostHog, EU) for a small random slice of users, to see where the app is
// hard to use. The server decides who is in the slice (/api/me answers `ph` only for them); for everyone else
// nothing here runs and nothing extra is downloaded.
//
// Privacy: no names, letters, wishes or tree codes are sent.
// - People are known to PostHog by a random-looking id made on the server, never their Telegram id or name.
// - Replays hide every piece of text except Archa's own fixed texts (buttons, titles, answer options) and numbers.
//   Anything a person typed, and any text with a name in it, shows as ****. Inputs are always hidden.
// - Pictures (share pictures, cards, payment receipts) are left out of replays. Clicks are recorded without their text.
// - The Telegram login data in the address (#tgWebAppData=...) is removed before PostHog starts.
(function (root) {
  var on = false, screen = 'start', lastScreen = null;
  var BASE = 'https://app.archa.site/'; // screens as pretend addresses, so PostHog's paths and heatmaps can tell them apart

  // ── the texts a replay may show: Archa's own, in every language ─────────────
  var safe = null, templates = [];
  function addText(s) {
    String(s).split(/<[^>]*>/).forEach(function (part) {
      part = part.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
      if (!part) { return; }
      if (part.indexOf('{') < 0) { safe[norm(part)] = 1; return; }
      // "Top 100 gacha {k} ta do'st": shown only when every gap is filled with a number, never with a name
      var rx = part.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '[0-9][0-9 .,:%+#/-]{0,11}');
      try { templates.push(new RegExp('^' + rx + '$')); } catch (e) {}
    });
  }
  function build() {
    safe = {}; templates = [];
    var S = root.I18N && root.I18N.strings ? root.I18N.strings() : {};
    for (var l in S) { for (var k in S[l]) { addText(S[l][k]); } }
    ['UZ', 'RU', 'EN'].forEach(addText); // the language chip
    var Q = root.QUESTIONS && root.QUESTIONS.list || [];
    Q.forEach(function (q) { ['uz', 'ru', 'en'].forEach(function (l) { if (q[l]) { q[l][1].forEach(addText); } }); }); // answer options; the question itself has the owner's name
  }
  var NO_LETTERS = /^[^A-Za-zÀ-ɏЀ-ӿʻʼ']*$/; // digits, emoji, punctuation only
  // compared by letters and digits only: the app splits an answer's emoji into its own element, adds "…" and so on
  function norm(x) { return String(x).toLowerCase().replace(/[^0-9a-zà-ɏа-ӿ]+/g, ' ').trim(); }
  function maskText(text) {
    var s = String(text == null ? '' : text), k = s.trim();
    if (!k || NO_LETTERS.test(k)) { return s; }
    if (!safe) { build(); }
    if (safe[norm(k)]) { return s; }
    if (/[0-9]/.test(k)) { for (var i = 0; i < templates.length; i++) { if (templates[i].test(k)) { return s; } } }
    return s.replace(/\S/g, '*');
  }

  // ── keep addresses free of anything personal ─────────────────────────────────
  var ORIGIN = location.origin;
  function cleanUrl(v) {
    if (typeof v !== 'string') { return v; }
    if (v.indexOf('tgWebApp') >= 0) { return v.split(/[?#]/)[0]; }
    if (v.indexOf(ORIGIN) === 0) { return v.split(/[?#]/)[0]; }
    return v;
  }
  function cleanProps(p, depth) {
    if (!p || typeof p !== 'object') { return; }
    for (var k in p) {
      var v = p[k];
      if (typeof v === 'string' && (/url|referrer|href/i.test(k) || k === '$pathname')) { p[k] = cleanUrl(v); }
      else if (v && typeof v === 'object' && (depth || 0) < 3) { cleanProps(v, (depth || 0) + 1); } // web vitals keep their own copies
    }
  }
  function beforeSend(ev) {
    if (!ev) { return ev; }
    if (ev.event === '$snapshot') { return ev; } // the replay itself: its address was cleaned before recording began
    var p = ev.properties || (ev.properties = {});
    cleanProps(p); cleanProps(ev.$set); cleanProps(ev.$set_once); cleanProps(p.$set); cleanProps(p.$set_once);
    p.$current_url = BASE + screen; p.$pathname = '/' + screen; p.screen = screen;
    return ev;
  }

  function load(host) {
    /* eslint-disable */
    !function(t,e){var o,n,p,r;e.__SV||(window.posthog && window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}p||((p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",p.onerror=function(){p=null},(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r));var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagResult isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
    /* eslint-enable */
  }

  /** cfg: { key, host, id } from /api/me, only for people in the slice. props: a few plain facts, no names. */
  function init(cfg, props) {
    if (on || !cfg || !cfg.key || !cfg.id) { return; }
    try {
      // Telegram's login data rides in the address after #; Telegram's own script has already read it (and keeps it
      // for reloads), so it is taken out before anything could record the address
      if (location.hash && location.hash.indexOf('tgWebApp') >= 0 && root.history && history.replaceState) {
        history.replaceState(history.state, '', location.pathname + location.search);
      }
      load(cfg.host);
      root.posthog.init(cfg.key, {
        api_host: cfg.host, ui_host: 'https://eu.posthog.com', defaults: '2026-08-30',
        person_profiles: 'identified_only',
        capture_pageview: false, capture_pageleave: true, // screens are sent by hand: the app never changes its address
        autocapture: true, mask_all_text: true,
        capture_heatmaps: false, // the app never changes its address, so every screen's taps would land on one map; taps are in the replays
        mask_personal_data_properties: true, custom_personal_data_properties: ['t', 'pay', 'go', 'from', 'dev', 'name', 'letters', 'make'],
        disable_surveys: true,
        // pictures are left out of replays entirely: share pictures and cards carry names, receipts carry bank details
        session_recording: { maskAllInputs: true, maskTextSelector: '*', maskTextFn: maskText, blockSelector: 'img, input[type="file"], .shot-pic' },
        before_send: beforeSend,
        bootstrap: { distinctID: cfg.id, isIdentifiedID: true }
      });
      root.posthog.identify(cfg.id, props || {});
      on = true;
      if (lastScreen) { sentScreen = null; view(lastScreen); }
    } catch (e) { on = false; }
  }

  /** A new screen (home, quiz, the owner's tree...). */
  var sentScreen = null, sentAt = 0;
  function view(name) {
    screen = name || 'other'; lastScreen = screen;
    if (!on) { return; }
    // a screen drawing itself again (new data, a language switch) is not a new visit
    if (screen === sentScreen && Date.now() - sentAt < 60000) { return; }
    sentScreen = screen; sentAt = Date.now();
    try { root.posthog.capture('$pageview', { $current_url: BASE + screen, $pathname: '/' + screen, screen: screen }); } catch (e) {}
  }

  /** Something happened. Only short, plain values go along: numbers, true/false and short ids, never free text. */
  function capture(name, data) {
    if (!on || !name) { return; }
    var p = {};
    if (data && typeof data === 'object') {
      for (var k in data) {
        var v = data[k];
        if (typeof v === 'number' || typeof v === 'boolean') { p[k] = v; }
        else if (typeof v === 'string' && v.length <= 24 && /^[a-z0-9_:.-]*$/i.test(v)) { p[k] = v; }
      }
    }
    try { root.posthog.capture(String(name).slice(0, 40), p); } catch (e) {}
  }
  function set(props) { if (on) { try { root.posthog.setPersonProperties(props); } catch (e) {} } }

  root.ArchaPH = { init: init, view: view, capture: capture, set: set, isOn: function () { return on; }, _mask: maskText };
})(window);
