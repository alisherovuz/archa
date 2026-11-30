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
    var lux = d === 'gold' || d === 'atlas' || d === 'archa';
    if (d === 'atlas') { ink = '#6a0f1f'; accent = '#a8741c'; }
    if (d === 'gold') { accent = '#e9c97a'; }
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
      // black and gold: warm glow, gold dust, a double metallic frame with corner ornaments, a crest and 2027
      x.fillStyle = '#0c0a08'; x.fillRect(0, 0, W, H);
      var gg = x.createRadialGradient(W / 2, 520, 60, W / 2, 700, 1100); gg.addColorStop(0, 'rgba(214,160,64,.30)'); gg.addColorStop(.5, 'rgba(120,80,25,.10)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gg; x.fillRect(0, 0, W, H);
      for (var gi = 0; gi < 520; gi++) { x.fillStyle = 'rgba(' + (220 + rnd() * 35 | 0) + ',' + (170 + rnd() * 50 | 0) + ',90,' + (rnd() * .5) + ')'; x.beginPath(); x.arc(rnd() * W, rnd() * H, rnd() * 2.2 + .3, 0, 7); x.fill(); }
      glints(x, rnd, 60, '255,214,130');
      x.lineWidth = 9; x.strokeStyle = metal(x, 0, H); rr(x, 48, 48, W - 96, H - 96, 8); x.stroke();
      x.lineWidth = 2.5; rr(x, 74, 74, W - 148, H - 148, 4); x.stroke();
      [[74, 74, 1, 1], [W - 74, 74, -1, 1], [74, H - 74, 1, -1], [W - 74, H - 74, -1, -1]].forEach(function (c) { flourish(x, c[0], c[1], c[2], c[3], metal(x, 0, H)); });
      crest(x, W / 2, 330, metal(x, 230, 430));
      x.textAlign = 'center'; x.font = '800 110px "Playfair Display", Georgia, serif'; x.fillStyle = metal(x, H - 330, H - 230);
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowOffsetY = 4; x.fillText('2027', W / 2, H - 240); x.shadowColor = 'transparent'; x.shadowOffsetY = 0;
      x.strokeStyle = metal(x, H - 380, H - 360); x.lineWidth = 2;
      x.beginPath(); x.moveTo(250, H - 380); x.lineTo(W / 2 - 40, H - 380); x.moveTo(W / 2 + 40, H - 380); x.lineTo(W - 250, H - 380); x.stroke();
      diamond(x, W / 2, H - 380, 14, metal(x, H - 394, H - 366));
    } else if (d === 'atlas') {
      // Uzbek atlas, palace style: deep crimson, ikat bands outlined in gold, an ivory arch (mihrab) for the words
      grad(x, ['#6a0f1f', '#4e0a17', '#2f050d']);
      ikatLux(x, 0, 230); ikatLux(x, H - 230, 230);
      var ax = 120, aw = W - 240, ay = 330, ah = H - 660;
      x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 40; arch(x, ax, ay, aw, ah); x.fillStyle = '#fbf3e3'; x.fill(); x.restore();
      var ivg = x.createLinearGradient(0, ay, 0, ay + ah); ivg.addColorStop(0, '#fffaf0'); ivg.addColorStop(1, '#f4e6cb'); arch(x, ax, ay, aw, ah); x.fillStyle = ivg; x.fill();
      x.lineWidth = 8; x.strokeStyle = metal(x, ay, ay + ah); arch(x, ax, ay, aw, ah); x.stroke();
      x.lineWidth = 2; arch(x, ax + 22, ay + 22, aw - 44, ah - 44); x.stroke();
      islimi(x, W / 2, ay + 150, metal(x, ay + 100, ay + 200));
      islimi(x, W / 2, ay + ah - 70, metal(x, ay + ah - 110, ay + ah - 30), true);
    } else if (d === 'archa') {
      // midnight crystal: aurora, a glowing tree with light rays from the star, gold and ice bokeh, a fine gold frame
      grad(x, ['#0a2733', '#071b24', '#030c12']);
      aurora(x, rnd);
      stars(x, rnd, 120, 1100);
      glints(x, rnd, 40, '190,230,255');
      if (mark) {
        var th = 900, tw = th * mark.width / mark.height, tx0 = (W - tw) / 2, ty0 = H - th - 110;
        var gl = x.createRadialGradient(W / 2, ty0 + th * .55, 40, W / 2, ty0 + th * .55, 620); gl.addColorStop(0, 'rgba(255,205,110,.42)'); gl.addColorStop(1, 'rgba(255,205,110,0)');
        x.fillStyle = gl; x.fillRect(0, 0, W, H);
        x.save(); x.globalCompositeOperation = 'lighter';
        for (var ri = 0; ri < 18; ri++) { var ang = ri / 18 * Math.PI * 2; x.strokeStyle = 'rgba(255,225,150,.07)'; x.lineWidth = 10; x.beginPath(); x.moveTo(W / 2, ty0 + 60); x.lineTo(W / 2 + Math.cos(ang) * 520, ty0 + 60 + Math.sin(ang) * 520); x.stroke(); }
        x.restore();
        x.drawImage(mark, tx0, ty0, tw, th);
        glints(x, rnd, 50, '255,214,120');
      }
      for (var si = 0; si < 90; si++) { x.fillStyle = 'rgba(255,255,255,' + (rnd() * .8) + ')'; x.beginPath(); x.arc(rnd() * W, rnd() * H, rnd() * 3 + .5, 0, 7); x.fill(); }
      x.lineWidth = 3; x.strokeStyle = metal(x, 0, H); rr(x, 40, 40, W - 80, H - 80, 36); x.stroke();
    }
    if (st.thumb) { return; }
    var L = TEXT[st.lang] ? st.lang : 'uz', tx = TEXT[L], f = st.font || 'classic';
    var top = d === 'archa' ? 250 : d === 'atlas' ? 640 : d === 'red' ? 520 : d === 'gold' ? 600 : 500;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = accent; x.font = f === 'hand' ? fontCss('hand', 50) : f === 'classic' ? fontCss('classic', 44) : '800 44px Nunito, sans-serif';
    x.fillText(tx.hello, W / 2, top);
    var name = clean(st.to) || tx.name;
    var ns = 150; x.font = fontCss(f, ns);
    while (x.measureText(name + '!').width > W - 150 && ns > 70) { ns -= 6; x.font = fontCss(f, ns); }
    x.fillStyle = clean(st.to) ? ink : light ? 'rgba(15,35,64,.3)' : 'rgba(255,255,255,.35)';
    if (lux && clean(st.to) && d !== 'atlas') { x.fillStyle = metal(x, top + 20, top + ns + 30); }
    if (!light || d === 'atlas') { x.shadowColor = d === 'atlas' ? 'rgba(168,116,28,.35)' : 'rgba(0,0,0,.45)'; x.shadowOffsetY = d === 'atlas' ? 3 : 6; x.shadowBlur = d === 'atlas' ? 0 : 4; }
    x.fillText(name + '!', W / 2, top + ns + 20);
    x.shadowColor = 'transparent'; x.shadowOffsetY = 0; x.shadowBlur = 0;
    if (lux) { x.strokeStyle = d === 'atlas' ? metal(x, top + ns + 50, top + ns + 70) : 'rgba(233,201,122,.6)'; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2 - 160, top + ns + 62); x.lineTo(W / 2 + 160, top + ns + 62); x.stroke(); diamond(x, W / 2, top + ns + 62, 9, d === 'atlas' ? '#a8741c' : '#e9c97a'); }
    var wish = st.wish === -1 ? clean(st.own) : (WISHES[L][st.wish || 0] || '');
    var bs = 52; x.font = bodyCss(f, bs);
    var lines = wrap(x, wish, W - 220);
    while (lines.length > 7 && bs > 36) { bs -= 4; x.font = bodyCss(f, bs); lines = wrap(x, wish, W - 220); }
    x.fillStyle = d === 'atlas' ? 'rgba(74,16,26,.88)' : d === 'gold' ? '#f3e7cf' : light ? 'rgba(15,35,64,.86)' : 'rgba(255,255,255,.93)';
    var y = top + ns + (lux ? 150 : 130);
    lines.slice(0, 8).forEach(function (ln) { x.fillText(ln, W / 2, y); y += bs * 1.42; });
    var from = clean(st.from);
    if (from) { x.fillStyle = accent; x.font = f === 'nunito' ? '800 46px Nunito, sans-serif' : fontCss(f, f === 'hand' ? 54 : 46); x.fillText(tx.sign.replace('{n}', from), W / 2, y + 50); }
    x.font = '800 30px Nunito, sans-serif'; x.fillStyle = light && d !== 'atlas' ? 'rgba(15,35,64,.45)' : d === 'gold' ? 'rgba(233,201,122,.6)' : 'rgba(255,255,255,.55)';
    x.fillText('archa.site', W / 2, d === 'gold' ? H - 110 : d === 'atlas' ? H - 260 : H - 70);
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
      x.restore();
      x.setTransform(1, 0, 0, 1, 0, 0);
      var r = tw * .2, mx = cx + tw / 2, my = cy + th / 2;
      x.fillStyle = 'rgba(11,26,51,.82)'; x.beginPath(); x.arc(mx, my, r, 0, 7); x.fill();
      x.strokeStyle = '#ffc93c'; x.lineWidth = 5; x.stroke();
      x.fillStyle = '#ffc93c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 ' + Math.round(r * 1.25) + 'px Nunito, sans-serif';
      x.fillText(String(i + 1), mx, my + 2);
      if (!dz.free) {
        var bw = tw * .78, bh = r * .78, by = cy + th - bh - 18;
        x.fillStyle = metal(x, by, by + bh); rr(x, mx - bw / 2, by, bw, bh, bh / 2); x.fill();
        x.fillStyle = '#3a2400'; x.font = '900 ' + Math.round(r * .42) + 'px Nunito, sans-serif'; x.fillText('PREMIUM', mx, by + bh / 2 + 2);
      }
    });
    x.textBaseline = 'alphabetic';
  }


  /** Gold foil: a vertical metallic gradient for strokes and fills between y0 and y1. */
  function metal(x, y0, y1) {
    var g = x.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, '#8a5a12'); g.addColorStop(.22, '#f6dc8a'); g.addColorStop(.45, '#b8862b'); g.addColorStop(.62, '#fff0b8'); g.addColorStop(.82, '#c8922e'); g.addColorStop(1, '#7a4c0e');
    return g;
  }
  function diamond(x, cx, cy, r, fill) { x.fillStyle = fill; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath(); x.fill(); }
  /** A corner ornament: two scrolls and a small diamond, pointing into the card. */
  function flourish(x, cx, cy, sx, sy, stroke) {
    x.save(); x.translate(cx, cy); x.scale(sx, sy); x.strokeStyle = stroke; x.lineWidth = 3;
    x.beginPath(); x.moveTo(0, 120); x.bezierCurveTo(10, 60, 40, 30, 110, 22); x.stroke();
    x.beginPath(); x.moveTo(120, 0); x.bezierCurveTo(60, 10, 30, 40, 22, 110); x.stroke();
    x.beginPath(); x.arc(46, 46, 16, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(110, 22); x.bezierCurveTo(140, 18, 150, 40, 132, 46); x.stroke();
    x.beginPath(); x.moveTo(22, 110); x.bezierCurveTo(18, 140, 40, 150, 46, 132); x.stroke();
    diamond(x, 46, 46, 7, stroke);
    x.restore();
  }
  /** A small crest: a star with rays between two laurel branches. */
  function crest(x, cx, cy, fill) {
    x.save(); x.fillStyle = fill; x.strokeStyle = fill;
    x.beginPath(); for (var i = 0; i < 10; i++) { var r = i % 2 ? 18 : 44, a = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); x.fill();
    [-1, 1].forEach(function (s) {
      x.lineWidth = 3; x.beginPath(); x.moveTo(cx + s * 60, cy + 40); x.quadraticCurveTo(cx + s * 150, cy + 30, cx + s * 210, cy - 30); x.stroke();
      for (var k = 0; k < 6; k++) { var t = k / 6, lx = cx + s * (70 + t * 135), ly = cy + 38 - t * 60; x.save(); x.translate(lx, ly); x.rotate(s * (-.6 - t * .5)); x.beginPath(); x.ellipse(0, -12, 7, 16, 0, 0, Math.PI * 2); x.fill(); x.beginPath(); x.ellipse(0, 12, 7, 16, 0, 0, Math.PI * 2); x.fill(); x.restore(); }
    });
    x.restore();
  }
  /** A pointed palace arch (mihrab) outline. */
  function arch(x, ax, ay, aw, ah) {
    var mid = ax + aw / 2, sh = aw * .42;
    x.beginPath(); x.moveTo(ax, ay + ah); x.lineTo(ax, ay + sh);
    x.quadraticCurveTo(ax, ay + sh * .25, mid - aw * .12, ay + sh * .12); x.quadraticCurveTo(mid - 10, ay + 10, mid, ay);
    x.quadraticCurveTo(mid + 10, ay + 10, mid + aw * .12, ay + sh * .12); x.quadraticCurveTo(ax + aw, ay + sh * .25, ax + aw, ay + sh);
    x.lineTo(ax + aw, ay + ah); x.closePath();
  }
  /** Islimi: a symmetric arabesque of curls around a diamond. */
  function islimi(x, cx, cy, stroke, flip) {
    x.save(); x.translate(cx, cy); if (flip) { x.scale(1, -1); } x.strokeStyle = stroke; x.fillStyle = stroke; x.lineWidth = 3;
    [-1, 1].forEach(function (s) {
      x.beginPath(); x.moveTo(s * 20, 0); x.bezierCurveTo(s * 70, -40, s * 130, -30, s * 150, 0); x.bezierCurveTo(s * 165, 25, s * 135, 40, s * 120, 22); x.stroke();
      x.beginPath(); x.moveTo(s * 20, 0); x.bezierCurveTo(s * 60, 30, s * 100, 30, s * 115, 10); x.stroke();
      x.beginPath(); x.arc(s * 185, 0, 6, 0, Math.PI * 2); x.fill();
    });
    diamond(x, 0, 0, 14, stroke);
    x.restore();
  }
  /** Ikat bands in jewel tones with gold outlines. */
  function ikatLux(x, y0, h) {
    var cols = ['#c0203a', '#e3b04b', '#0f6b5c', '#22306b', '#f6ead3'];
    x.save(); x.beginPath(); x.rect(0, y0, W, h); x.clip();
    x.fillStyle = '#3a0812'; x.fillRect(0, y0, W, h);
    var w = 108, rows = 4, bh = h / rows;
    for (var r = 0; r < rows; r++) {
      for (var i = -1; i < W / w + 1; i++) {
        var cx = i * w + (r % 2 ? w / 2 : 0), cy = y0 + r * bh + bh / 2;
        x.fillStyle = cols[(i * 2 + r + 20) % cols.length];
        x.beginPath(); x.moveTo(cx, cy - bh * .58); x.lineTo(cx + w * .44, cy); x.lineTo(cx, cy + bh * .58); x.lineTo(cx - w * .44, cy); x.closePath(); x.fill();
        x.strokeStyle = 'rgba(240,200,110,.85)'; x.lineWidth = 2; x.stroke();
        x.fillStyle = '#3a0812'; x.beginPath(); x.moveTo(cx, cy - bh * .2); x.lineTo(cx + w * .15, cy); x.lineTo(cx, cy + bh * .2); x.lineTo(cx - w * .15, cy); x.fill();
      }
    }
    x.restore();
    x.fillStyle = metal(x, y0 ? y0 - 6 : y0 + h - 6, y0 ? y0 + 6 : y0 + h + 6); x.fillRect(0, y0 ? y0 - 5 : y0 + h - 5, W, 10);
  }
  /** Small soft points of light (finer than bokeh). */
  function glints(x, rnd, n, rgb) {
    for (var i = 0; i < n; i++) {
      var cx = rnd() * W, cy = rnd() * H, r = 4 + rnd() * 16, g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(' + rgb + ',' + (.25 + rnd() * .45) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }
  }
  /** Soft aurora bands over the night sky. */
  function aurora(x, rnd) {
    x.save(); x.globalCompositeOperation = 'lighter';
    [[260, 'rgba(60,220,170,'], [420, 'rgba(70,160,230,'], [330, 'rgba(120,230,200,']].forEach(function (a, i) {
      var g = x.createRadialGradient(W * (.3 + i * .25), a[0], 20, W * (.3 + i * .25), a[0], 520); g.addColorStop(0, a[1] + '.11)'); g.addColorStop(1, a[1] + '0)');
      x.fillStyle = g; x.beginPath(); x.ellipse(W * (.3 + i * .25), a[0], 700, 260, -.25 + i * .2, 0, Math.PI * 2); x.fill();
    });
    x.restore();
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
