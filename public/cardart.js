// Archa greeting cards (tabriknoma): the same drawing code runs in the browser (website maker)
// and on the server (the bot draws the card and sends it as a photo).
(function (root) {
  var DESIGNS = [
    { id: 'night', free: true }, { id: 'red', free: true }, { id: 'snow', free: true },
    { id: 'gold', free: false }, { id: 'atlas', free: false }, { id: 'archa', free: false }
  ];
  var FONTS = ['classic', 'hand', 'nunito'];
  var UNLOCK = 3;
  var WISHES = {
    uz: ["Yangi yilingiz baxt, sog'liq va quvonchga to'la bo'lsin. Barcha orzularingiz ushalsin!", "Kirib kelayotgan 2027-yil sizga yangi imkoniyatlar, katta yutuqlar va iliq lahzalar olib kelsin.", "Siz bilan bo'lgan har bir kun men uchun sovg'a. Yangi yilingiz muborak!", "Uyingizdan fayz, dasturxoningizdan baraka arimasin. Yangi yil muborak!", "Yangi yilda ham shunday ajoyib inson bo'lib qoling. Hammasi zo'r bo'ladi!", "Yangi yil sizga sog'lik, tinchlik va cheksiz omad olib kelsin. Har bir kuningiz quvonchli o'tsin!"],
    ru: ['Пусть Новый год принесёт счастье, здоровье и радость. Пусть сбудутся все мечты!', 'Пусть 2027 год подарит новые возможности, большие победы и тёплые моменты.', 'Каждый день рядом с тобой — подарок. С Новым годом!', 'Пусть в доме будет тепло, а на столе всегда достаток. С Новым годом!', 'Оставайся таким же замечательным человеком. Всё будет отлично!', 'Пусть Новый год принесёт здоровье, покой и удачу. Пусть каждый день будет радостным!'],
    en: ['May the new year bring you happiness, health and joy. May all your dreams come true!', 'May 2027 bring you new chances, big wins and warm moments.', 'Every day with you is a gift. Happy New Year!', 'Wishing your home warmth and your table plenty. Happy New Year!', 'Stay the wonderful person you are. Everything will be great!', 'May the new year bring you health, peace and endless luck. May every day be a happy one!']
  };
  var TEXT = {
    uz: { hello: 'Yangi yil muborak,', sign: 'Hurmat bilan, {n}', name: 'Ism' },
    ru: { hello: 'С Новым годом,', sign: 'С теплом, {n}', name: 'Имя' },
    en: { hello: 'Happy New Year,', sign: 'Warmly, {n}', name: 'Name' }
  };
  var W = 1080, H = 1920;

  function fontCss(font, s) {
    if (font === 'classic') { return '800 ' + s + 'px "Playfair Display", Georgia, serif'; }
    if (font === 'hand') { return '400 ' + Math.round(s * 1.08) + 'px Lobster, cursive'; }
    return '900 ' + s + 'px Nunito, sans-serif';
  }
  function bodyCss(font, s) {
    if (font === 'classic') { return '800 ' + Math.round(s * .9) + 'px "Playfair Display", Georgia, serif'; }
    return '700 ' + s + 'px Nunito, sans-serif';
  }
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  /**
   * Draws one card on a 2D context sized to any canvas (scaled from 1080×1920).
   * st: { design, font, to, from, wish (index, -1 = own), own, lang, thumb (background only) }
   * mark: the loaded Archa tree picture (for the 'archa' design), or null.
   */
  function draw(x, cw, ch, st, mark, ox, oy) {
    x.setTransform(cw / W, 0, 0, ch / H, ox || 0, oy || 0);
    var rnd = seeded(7), d = st.design, light = d === 'snow' || d === 'atlas';
    var ink = light ? '#0f2340' : '#ffffff';
    var accent = d === 'red' || d === 'gold' ? '#ffd36a' : d === 'snow' ? '#1f7a55' : d === 'atlas' ? '#b3261e' : '#ffc93c';
    if (d === 'night') {
      grad(x, ['#16365f', '#0d2547', '#08162c']); stars(x, rnd, 140, 1250);
      x.fillStyle = '#fff3cf'; x.beginPath(); x.arc(850, 250, 70, 0, 7); x.fill();
      x.fillStyle = '#10294e'; x.beginPath(); x.arc(880, 228, 64, 0, 7); x.fill();
      hills(x, '#dfe9f5', '#ffffff'); village(x);
    } else if (d === 'red') {
      grad(x, ['#c4161f', '#9a0f19', '#5e0810']); bokeh(x, rnd, 30, 'rgba(255,210,120,');
      garland(x, [90, 170, 120, 220, 140, 260, 110], ['#ffd36a', '#ffffff', '#ffd36a', '#1f7a55', '#ffd36a', '#ffffff', '#ffd36a']);
      gifts(x);
    } else if (d === 'snow') {
      grad(x, ['#f7fbff', '#eaf3fb', '#dbe9f5']);
      x.fillStyle = 'rgba(120,160,200,.35)'; for (var i = 0; i < 160; i++) { x.beginPath(); x.arc(rnd() * W, rnd() * H * .8, rnd() * 5 + 2, 0, 7); x.fill(); }
      hills(x, '#cfe0ef', '#ffffff');
      [[120, 260], [250, 190], [840, 280], [960, 200], [700, 160], [380, 140]].forEach(function (p, i) { fir(x, p[0], H - 250 + (i % 2) * 30, p[1], ['#1f6b57', '#2d8a6e', '#174f41'][i % 3]); });
    } else if (d === 'gold') {
      grad(x, ['#13294d', '#0b1a33', '#07111f']); bokeh(x, rnd, 40, 'rgba(255,205,110,');
      x.strokeStyle = '#d9a74a'; x.lineWidth = 6; rr(x, 50, 50, W - 100, H - 100, 30); x.stroke();
      x.strokeStyle = 'rgba(217,167,74,.5)'; x.lineWidth = 2; rr(x, 72, 72, W - 144, H - 144, 22); x.stroke();
      [[160, 150, 46], [920, 170, 38], [140, 1780, 34], [930, 1760, 50]].forEach(function (b) { bauble(x, b[0], b[1], b[2], '#ffd36a', '#a8700c'); });
      sparkles(x, rnd, 26, '#ffe9a8');
    } else if (d === 'atlas') {
      grad(x, ['#fffaf0', '#fbf2e2', '#f6ead6']); ikat(x, 0, 300); ikat(x, H - 300, 300);
      x.strokeStyle = 'rgba(179,38,30,.35)'; x.lineWidth = 3; x.beginPath(); x.moveTo(140, 330); x.lineTo(W - 140, 330); x.moveTo(140, H - 330); x.lineTo(W - 140, H - 330); x.stroke();
    } else if (d === 'archa') {
      grad(x, ['#0f4a32', '#0a3524', '#061f15']); bokeh(x, rnd, 36, 'rgba(255,220,140,'); stars(x, rnd, 60, 900);
      if (mark) {
        var gl = x.createRadialGradient(W / 2, 1450, 40, W / 2, 1450, 520); gl.addColorStop(0, 'rgba(255,210,110,.30)'); gl.addColorStop(1, 'rgba(255,210,110,0)');
        x.fillStyle = gl; x.fillRect(0, 900, W, H - 900);
        var th = 780, tw = th * mark.width / mark.height; x.drawImage(mark, (W - tw) / 2, H - th - 70, tw, th);
      }
    }
    if (st.thumb) { return; }
    var L = TEXT[st.lang] ? st.lang : 'uz', tx = TEXT[L], f = st.font || 'classic';
    var top = d === 'archa' ? 260 : d === 'atlas' ? 560 : d === 'red' ? 520 : d === 'gold' ? 620 : 500;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = accent; x.font = f === 'hand' ? fontCss('hand', 50) : f === 'classic' ? fontCss('classic', 44) : '800 44px Nunito, sans-serif';
    x.fillText(tx.hello, W / 2, top);
    var name = clean(st.to) || tx.name;
    var ns = 150; x.font = fontCss(f, ns);
    while (x.measureText(name + '!').width > W - 150 && ns > 70) { ns -= 6; x.font = fontCss(f, ns); }
    x.fillStyle = clean(st.to) ? ink : light ? 'rgba(15,35,64,.3)' : 'rgba(255,255,255,.35)';
    if (!light) { x.shadowColor = 'rgba(0,0,0,.3)'; x.shadowOffsetY = 6; }
    x.fillText(name + '!', W / 2, top + ns + 20);
    x.shadowColor = 'transparent'; x.shadowOffsetY = 0;
    var wish = st.wish === -1 ? clean(st.own) : (WISHES[L][st.wish || 0] || '');
    var bs = 52; x.font = bodyCss(f, bs);
    var lines = wrap(x, wish, W - 220);
    while (lines.length > 7 && bs > 36) { bs -= 4; x.font = bodyCss(f, bs); lines = wrap(x, wish, W - 220); }
    x.fillStyle = light ? 'rgba(15,35,64,.86)' : 'rgba(255,255,255,.93)';
    var y = top + ns + 130;
    lines.slice(0, 8).forEach(function (ln) { x.fillText(ln, W / 2, y); y += bs * 1.42; });
    var from = clean(st.from);
    if (from) { x.fillStyle = accent; x.font = f === 'nunito' ? '800 46px Nunito, sans-serif' : fontCss(f, f === 'hand' ? 54 : 46); x.fillText(tx.sign.replace('{n}', from), W / 2, y + 50); }
    x.font = '800 30px Nunito, sans-serif'; x.fillStyle = light ? 'rgba(15,35,64,.45)' : 'rgba(255,255,255,.55)';
    x.fillText('archa.site', W / 2, H - 44);
  }

  /** A sheet of the 6 designs with big numbers (and locks on premium ones), for choosing in the bot. */
  function drawPicker(x, cw, ch, locked, mark) {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#0b1a33'; x.fillRect(0, 0, cw, ch);
    var pad = 16, cols = 3, tw = (cw - pad * (cols + 1)) / cols, th = tw * 16 / 9;
    DESIGNS.forEach(function (dz, i) {
      var cx = pad + (i % cols) * (tw + pad), cy = pad + Math.floor(i / cols) * (th + pad);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); rr(x, cx, cy, tw, th, 18); x.clip();
      draw(x, tw, th, { design: dz.id, thumb: true }, mark, cx, cy);
      x.setTransform(1, 0, 0, 1, 0, 0);
      if (locked && !dz.free) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(cx, cy, tw, th); }
      x.restore();
      x.setTransform(1, 0, 0, 1, 0, 0);
      var r = tw * .2, mx = cx + tw / 2, my = cy + th / 2;
      x.fillStyle = 'rgba(11,26,51,.82)'; x.beginPath(); x.arc(mx, my, r, 0, 7); x.fill();
      x.strokeStyle = '#ffc93c'; x.lineWidth = 5; x.stroke();
      x.fillStyle = '#ffc93c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 ' + Math.round(r * 1.25) + 'px Nunito, sans-serif';
      x.fillText(String(i + 1), mx, my + 2);
      if (locked && !dz.free) { x.font = '900 ' + Math.round(r * .55) + 'px Nunito, sans-serif'; x.fillStyle = '#fff'; x.fillText('PREMIUM', mx, my + r * 1.6); }
    });
    x.textBaseline = 'alphabetic';
  }

  function seeded(s) { return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
  function grad(x, cs) { var g = x.createLinearGradient(0, 0, 0, H); cs.forEach(function (c, i) { g.addColorStop(i / (cs.length - 1), c); }); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function stars(x, rnd, n, h) { for (var i = 0; i < n; i++) { x.fillStyle = 'rgba(255,255,255,' + (0.3 + rnd() * .6) + ')'; x.beginPath(); x.arc(rnd() * W, rnd() * h, rnd() * 2.6 + .6, 0, 7); x.fill(); } }
  function bokeh(x, rnd, n, c) { for (var i = 0; i < n; i++) { var r = 20 + rnd() * 70; x.fillStyle = c + (0.05 + rnd() * .12) + ')'; x.beginPath(); x.arc(rnd() * W, rnd() * H, r, 0, 7); x.fill(); } }
  function sparkles(x, rnd, n, c) {
    x.fillStyle = c;
    for (var i = 0; i < n; i++) { var cx = 100 + rnd() * (W - 200), cy = 100 + rnd() * (H - 200), s = 6 + rnd() * 12; x.beginPath(); x.moveTo(cx, cy - s); x.lineTo(cx + s * .25, cy - s * .25); x.lineTo(cx + s, cy); x.lineTo(cx + s * .25, cy + s * .25); x.lineTo(cx, cy + s); x.lineTo(cx - s * .25, cy + s * .25); x.lineTo(cx - s, cy); x.lineTo(cx - s * .25, cy - s * .25); x.fill(); }
  }
  function hills(x, c1, c2) {
    x.fillStyle = c1; x.beginPath(); x.moveTo(0, H - 330); x.quadraticCurveTo(W * .3, H - 430, W * .62, H - 340); x.quadraticCurveTo(W * .85, H - 280, W, H - 360); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    x.fillStyle = c2; x.beginPath(); x.moveTo(0, H - 220); x.quadraticCurveTo(W * .45, H - 330, W, H - 230); x.lineTo(W, H); x.lineTo(0, H); x.fill();
  }
  function fir(x, cx, by, h, c) { x.fillStyle = c; for (var k = 0; k < 3; k++) { var w = h * (.38 - k * .08), y0 = by - h * (k * .28), y1 = y0 - h * .46; x.beginPath(); x.moveTo(cx - w, y0); x.lineTo(cx, y1); x.lineTo(cx + w, y0); x.fill(); } }
  function village(x) {
    [[150, 230], [300, 170], [880, 240], [990, 160]].forEach(function (p, i) { fir(x, p[0], H - 260 + (i % 2) * 20, p[1], i % 2 ? '#1d5a45' : '#174836'); });
    [[430, H - 300, 150], [640, H - 285, 130]].forEach(function (hs) {
      var hx = hs[0], hy = hs[1], w = hs[2];
      x.fillStyle = '#2b3c5a'; x.fillRect(hx, hy - w * .55, w, w * .55);
      x.fillStyle = '#f4f8fd'; x.beginPath(); x.moveTo(hx - 18, hy - w * .52); x.lineTo(hx + w / 2, hy - w * 1.02); x.lineTo(hx + w + 18, hy - w * .52); x.fill();
      x.fillStyle = '#ffcf6b'; x.fillRect(hx + w * .2, hy - w * .38, w * .2, w * .18); x.fillRect(hx + w * .6, hy - w * .38, w * .2, w * .18);
    });
    fir(x, 590, H - 330, 330, '#1f6b4a');
    x.fillStyle = '#ffd36a'; x.beginPath(); x.arc(590, H - 670, 12, 0, 7); x.fill();
  }
  function bauble(x, cx, cy, r, c, c2) {
    var g = x.createRadialGradient(cx - r * .35, cy - r * .35, r * .1, cx, cy, r); g.addColorStop(0, '#fffbe8'); g.addColorStop(.25, c); g.addColorStop(1, c2);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.fillStyle = '#c9952e'; x.fillRect(cx - r * .25, cy - r - r * .25, r * .5, r * .3);
  }
  function garland(x, lens, cols) {
    lens.forEach(function (len, i) {
      var cx = 90 + i * (W - 180) / (lens.length - 1);
      x.strokeStyle = 'rgba(255,230,170,.7)'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, 0); x.lineTo(cx, len); x.stroke();
      bauble(x, cx, len + 34, 34 + (i % 3) * 6, cols[i], cols[i] === '#ffffff' ? '#9fb3c8' : cols[i] === '#1f7a55' ? '#0e4430' : '#a8700c');
    });
  }
  function gifts(x) {
    x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.moveTo(0, H - 200); x.quadraticCurveTo(W / 2, H - 290, W, H - 200); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    [[140, 170, '#1f7a55'], [330, 130, '#ffd36a'], [740, 150, '#ffffff'], [900, 190, '#1f7a55']].forEach(function (g) {
      var gx = g[0], s = g[1], gy = H - 210 - s * .6;
      x.fillStyle = g[2]; x.fillRect(gx - s / 2, gy, s, s * .85);
      x.fillStyle = g[2] === '#ffd36a' ? '#c4161f' : '#ffd36a'; x.fillRect(gx - 9, gy, 18, s * .85); x.fillRect(gx - s / 2, gy + s * .3, s, 16);
      x.beginPath(); x.ellipse(gx - 22, gy - 8, 24, 13, -.5, 0, 7); x.fill(); x.beginPath(); x.ellipse(gx + 22, gy - 8, 24, 13, .5, 0, 7); x.fill();
    });
  }
  function ikat(x, y0, h) {
    var cols = ['#b3261e', '#e0a11a', '#1f6f6b', '#22223b', '#b3261e'];
    x.save(); x.beginPath(); x.rect(0, y0, W, h); x.clip();
    x.fillStyle = '#fbf2e2'; x.fillRect(0, y0, W, h);
    var w = 120, rows = 5, bh = h / rows;
    for (var r = 0; r < rows; r++) {
      for (var i = -1; i < W / w + 1; i++) {
        var cx = i * w + (r % 2 ? w / 2 : 0), cy = y0 + r * bh + bh / 2;
        x.fillStyle = cols[(i + r + 10) % cols.length];
        x.beginPath(); x.moveTo(cx, cy - bh * .55); x.lineTo(cx + w * .42, cy); x.lineTo(cx, cy + bh * .55); x.lineTo(cx - w * .42, cy); x.fill();
        x.fillStyle = '#fbf2e2'; x.beginPath(); x.moveTo(cx, cy - bh * .22); x.lineTo(cx + w * .16, cy); x.lineTo(cx, cy + bh * .22); x.lineTo(cx - w * .16, cy); x.fill();
      }
    }
    x.restore();
  }
  function wrap(x, text, max) {
    var words = String(text).split(' '), lines = [], cur = '';
    words.forEach(function (w) { var tst = cur ? cur + ' ' + w : w; if (x.measureText(tst).width > max && cur) { lines.push(cur); cur = w; } else { cur = tst; } });
    if (cur) { lines.push(cur); }
    return lines;
  }

  var api = { DESIGNS: DESIGNS, FONTS: FONTS, WISHES: WISHES, UNLOCK: UNLOCK, W: W, H: H, draw: draw, drawPicker: drawPicker };
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.ArchaCard = api; }
})(typeof window !== 'undefined' ? window : this);
