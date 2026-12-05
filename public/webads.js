// 💵 Monetag on the website only (src/webads.js, /webads in the bot). Inside Telegram this file does nothing.
// The server hands the zones in /api/me; a visitor is put in the ads group or the comparison group once (kept in
// localStorage), and each zone's script is added at its moment:
//   place('open')   the website has opened
//   place('result') a friend has just seen their score
//   place('tree')   an owner came back to their own tree (not right after making it)
// done('m') / done('f'): made their own tree / finished a friend's quiz, counted per group, so the bot can show
// whether the ads cost us new trees.
(function (root) {
  var cfg = null, ev = function () {}, group = null, added = {};
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function add(tag) {
    if (added[tag.src]) { return; }
    added[tag.src] = true;
    var s = document.createElement('script');
    s.src = tag.src; s.async = true;
    if (tag.zone) { s.setAttribute('data-zone', tag.zone); s.setAttribute('data-cfasync', 'false'); }
    s.onload = function () { ev('wa_load'); };
    s.onerror = function () { ev('wa_fail'); };
    (document.body || document.documentElement).appendChild(s);
  }

  /** cfg from /api/me (undefined when ads are off); event(type) counts. Called once when the website opens. */
  function init(c, event) {
    ev = event || ev;
    if (!c || !c.tags || !c.tags.length) { return; }
    cfg = c;
    // the group is drawn once per visitor, so the two groups stay apart from day to day
    var r = Number(get('archa_wa_r'));
    if (!(r >= 0 && r < 100) || get('archa_wa_r') === null) { r = Math.floor(Math.random() * 100); set('archa_wa_r', String(r)); }
    group = r < cfg.share ? 1 : 0;
    if (!get('archa_wa_seen')) { set('archa_wa_seen', '1'); ev('wa_v' + group); }
    place('open');
  }

  function place(where) {
    if (!cfg || group !== 1) { return; }
    for (var i = 0; i < cfg.tags.length; i++) {
      if (cfg.tags[i].at === where) { add(cfg.tags[i]); }
    }
  }

  // each counted once per visitor, so a visitor who plays three friends' quizzes still counts once
  function done(what) {
    if (!cfg || group === null || get('archa_wa_' + what)) { return; }
    set('archa_wa_' + what, '1');
    ev('wa_' + what + group);
  }

  root.ArchaWebAds = { init: init, place: place, done: done };
})(window);
