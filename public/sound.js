// Tiny synthesized sounds (no audio files): bells, dings, a thud, the star's shimmer.
(function (root) {
  var ctx = null, muted = false;
  try { muted = localStorage.getItem('archa-muted') === '1'; } catch (e) {}
  function ac() {
    if (!ctx) { var C = root.AudioContext || root.webkitAudioContext; if (!C) { return null; } ctx = new C(); }
    if (ctx.state === 'suspended') { ctx.resume(); }
    return ctx;
  }
  function tone(freq, start, dur, type, vol) {
    var a = ac(); if (!a || muted) { return; }
    var o = a.createOscillator(), g = a.createGain(), t = a.currentTime + (start || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  var NOTES = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319];
  root.ArchaSound = {
    unlock: function () { ac(); },
    isMuted: function () { return muted; },
    toggle: function () { muted = !muted; try { localStorage.setItem('archa-muted', muted ? '1' : '0'); } catch (e) {} return muted; },
    tap: function () { tone(880, 0, .06, 'triangle', .08); },
    bell: function (n) { var f = NOTES[Math.min(9, (n || 1) - 1)]; tone(f, 0, .5, 'sine', .16); tone(f * 2, 0, .35, 'sine', .05); tone(f * 1.5, .08, .4, 'sine', .07); },
    right: function (n) { var f = NOTES[Math.min(9, (n || 1) - 1)]; tone(f, 0, .18, 'triangle', .14); tone(f * 1.25, .1, .2, 'triangle', .14); tone(f * 1.5, .2, .45, 'sine', .14); },
    wrong: function () { tone(150, 0, .35, 'sawtooth', .07); tone(110, .08, .4, 'sine', .14); },
    star: function () { [0, .07, .14, .21, .28, .35, .42].forEach(function (d, i) { tone(1047 + i * 180, d, .6, 'sine', .07); }); tone(523, 0, 1.4, 'sine', .1); tone(784, .1, 1.3, 'sine', .08); },
    whoosh: function () { var a = ac(); if (!a || muted) { return; } [300, 500, 800, 1200].forEach(function (f, i) { tone(f, i * .06, .2, 'sine', .04); }); },
    pop: function () { tone(1400, 0, .08, 'sine', .1); tone(700, .03, .1, 'triangle', .06); }
  };
})(window);
