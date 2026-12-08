// The archa: an SVG New Year tree with 10 light garlands, the owner's 10 decorations,
// friends' glass baubles placed by score, the star, an atlas-wrapped pot and a gift box.
(function (root) {
  var NS = 'http://www.w3.org/2000/svg';
  var W = 360, H = 560, CX = 180;
  var BULB_COLORS = ['#ff4d4d', '#ffc93c', '#4dd4ac', '#4db3ff', '#ff8a3d', '#ff6fae'];
  var DECOS = ['bell', 'anor', 'candy', 'atlas', 'mandarin', 'snowflake', 'gift', 'bow', 'non', 'heart'];
  var DECO_X = [-0.48, 0.5, -0.18, 0.36, -0.55, 0.12, -0.38, 0.52, -0.05, 0.3];
  var LOW_COLORS = ['#3aa7ff', '#2fbf8f', '#ff8a3d', '#ff6fae', '#4dd4ac'];

  function w(y) { return Math.max(0, Math.min(162, (y - 62) * 0.39)); }
  function tierY(n) { return 455 - (n - 1) * 36; } // tier 1 (bottom) … 10 (top)

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) { if (attrs[k] != null) { e.setAttribute(k, attrs[k]); } }
    if (parent) { parent.appendChild(e); }
    return e;
  }

  function defs(svg) {
    var d = el('defs', {}, svg);
    d.innerHTML =
      '<linearGradient id="leaf" x1="0" x2="1"><stop offset="0" stop-color="#2f9e5b"/><stop offset=".55" stop-color="#1f7f46"/><stop offset="1" stop-color="#145f35"/></linearGradient>' +
      '<radialGradient id="starG" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffd23f"/><stop offset="1" stop-color="#e09a12"/></radialGradient>' +
      '<radialGradient id="starGlow"><stop offset="0" stop-color="#ffe27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffe27a" stop-opacity="0"/></radialGradient>' +
      '<filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<pattern id="atlas" width="24" height="20" patternUnits="userSpaceOnUse">' +
        '<rect width="24" height="20" fill="#0f6c8c"/>' +
        '<path d="M0 0 L6 10 L0 20 Z" fill="#d93b3b"/><path d="M6 0 L12 10 L6 20 L10 10 Z" fill="#f5b82e"/>' +
        '<path d="M12 0 L18 10 L12 20 L16 10 Z" fill="#fff6e5"/><path d="M18 0 L24 10 L18 20 L22 10 Z" fill="#2fbf8f"/>' +
        '<path d="M24 0 L18 10 L24 20 Z" fill="#d93b3b" opacity=".8"/>' +
      '</pattern>' +
      '<clipPath id="ballClip"><circle r="10"/></clipPath>' + SKIN_DEFS +
      // depth on every branch layer: light at the top, a little darker where the needles hang
      '<linearGradient id="shadeV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".10"/><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".24"/></linearGradient>' +
      // the band of light that sweeps across Kumush, Oltin, Olmos and the silk and candy styles
      '<linearGradient id="sheenG" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="rayG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>' +
      '<linearGradient id="shootG" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<filter id="ballShadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#06140c" flood-opacity=".55"/></filter>';
    return d;
  }

  function ballGrad(svg, id, c1, c2) {
    var d = svg.querySelector('defs');
    if (d.querySelector('#' + id)) { return 'url(#' + id + ')'; }
    var g = el('radialGradient', { id: id, cx: '.35', cy: '.3', r: '.75' }, d);
    el('stop', { offset: '0', 'stop-color': '#ffffff', 'stop-opacity': '.85' }, g);
    el('stop', { offset: '.25', 'stop-color': c1 }, g);
    el('stop', { offset: '1', 'stop-color': c2 }, g);
    return 'url(#' + id + ')';
  }

  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var m = function (v) { return Math.max(0, Math.min(255, Math.round(v * f))); };
    return '#' + ((1 << 24) + (m(r) << 16) + (m(g) << 8) + m(b)).toString(16).slice(1);
  }

  // ── the painted tree ───────────────────────────────────────────────────────
  function layerPath(yTop, yBot, apex) {
    var wT = apex ? 0 : w(yTop) * 0.5, wB = w(yBot) + 8;
    var n = Math.max(3, Math.round((2 * wB) / 30)), step = (2 * wB) / n;
    var p = 'M' + (CX - wT) + ' ' + yTop + ' L' + (CX + wT) + ' ' + yTop + ' L' + (CX + wB) + ' ' + yBot;
    for (var i = 0; i < n; i++) {
      var x1 = CX + wB - step * i, x2 = x1 - step;
      p += ' Q' + ((x1 + x2) / 2) + ' ' + (yBot + 13) + ' ' + x2 + ' ' + yBot;
    }
    return p + ' Z';
  }

  var LAYERS = [[54, 165, true], [112, 245], [180, 322], [250, 400], [322, 478]];
  /** The points where a layer's scallops meet, right to left (the needle tips hang between them). */
  function tips(L) {
    var wB = w(L[1]) + 8, n = Math.max(3, Math.round((2 * wB) / 30)), step = (2 * wB) / n, out = [];
    for (var i = 0; i <= n; i++) { out.push(CX + wB - step * i); }
    return out;
  }
  function drawTree(svg, scene) {
    var g = el('g', { class: 'xleaves' }, scene), clip = el('clipPath', { id: 'treeClip' }, svg.querySelector('defs'));
    // shadows first so each layer darkens the one below it
    for (var i = LAYERS.length - 1; i >= 0; i--) {
      var L = LAYERS[i], d = layerPath(L[0], L[1], L[2]), wT = L[2] ? 0 : w(L[0]) * 0.5, xs = tips(L);
      el('path', { d: d }, clip);
      el('path', { d: d, fill: '#0c4224', transform: 'translate(0 7)', class: 'xleaf-sh' }, g);
      el('path', { d: d, fill: 'url(#leaf)' }, g);
      el('path', { d: d, fill: 'url(#shadeV)' }, g);
      // soft branch lines fanning down from the top of the layer, and needles at the hem
      var br = '', nd = '';
      for (var k = 1; k < xs.length - 1; k++) {
        var tx = CX + (xs[k] - CX) * (wT / (w(L[1]) + 8) || 0) * 0.9;
        br += 'M' + tx.toFixed(1) + ' ' + (L[0] + 8) + ' Q' + ((tx + xs[k]) / 2 + (xs[k] - CX) * 0.08).toFixed(1) + ' ' + ((L[0] + L[1]) / 2).toFixed(1) + ' ' + xs[k].toFixed(1) + ' ' + (L[1] - 2);
      }
      for (var j = 0; j < xs.length - 1; j++) {
        var m = (xs[j] + xs[j + 1]) / 2, h = (xs[j] - xs[j + 1]) / 2;
        [-0.55, -0.18, 0.18, 0.55].forEach(function (f) { nd += 'M' + (m + f * h).toFixed(1) + ' ' + (L[1] - 9) + ' l' + (f * 2.5).toFixed(1) + ' ' + (11 - Math.abs(f) * 7).toFixed(1); });
      }
      el('path', { d: br, class: 'xbranch', fill: 'none', stroke: '#0c4224', 'stroke-width': 1.4, 'stroke-linecap': 'round', opacity: '.22' }, g);
      el('path', { d: nd, class: 'xneedle', fill: 'none', stroke: '#5cc884', 'stroke-width': 1.3, 'stroke-linecap': 'round', opacity: '.4' }, g);
      // a light rim on the left of each layer
      el('path', { d: 'M' + (CX - wT) + ' ' + (L[0] + 4) + ' L' + (CX - w(L[1]) - 2) + ' ' + (L[1] - 4), stroke: '#5cc884', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: '.35', fill: 'none', class: 'xrim' }, g);
    }
    return g;
  }

  function drawPot(g) {
    el('ellipse', { cx: CX, cy: 545, rx: 150, ry: 16, fill: '#e8f1ff', opacity: '.9' }, g);
    el('rect', { x: 171, y: 470, width: 18, height: 22, fill: '#6b3f1f' }, g);
    el('path', { d: 'M126 488 L234 488 L222 546 L138 546 Z', fill: 'url(#atlas)', stroke: '#7a4a14', 'stroke-width': 2 }, g);
    el('rect', { x: 120, y: 482, width: 120, height: 12, rx: 5, fill: '#f5b82e', stroke: '#b8860b', 'stroke-width': 1.5 }, g);
    el('path', { d: 'M132 520 Q180 530 228 520', stroke: '#fff6e5', 'stroke-width': 1.2, fill: 'none', opacity: '.5' }, g);
  }

  function drawBox(g) {
    var b = el('g', { class: 'xbox', transform: 'translate(268 500)' }, g);
    el('g', { class: 'xbox-in' }, b);
    el('rect', { x: -32, y: 0, width: 64, height: 42, rx: 4, fill: '#c9302c', stroke: '#7d1714', 'stroke-width': 1.5 }, b);
    el('rect', { x: -5, y: 0, width: 10, height: 42, fill: '#f5b82e' }, b);
    el('path', { d: 'M-36 -6 L34 -16 L36 -6 L-34 4 Z', fill: '#e0443f', stroke: '#7d1714', 'stroke-width': 1.5 }, b);
    var t = el('text', { class: 'xbox-n', x: 0, y: 30, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: '#fff6e5' }, b);
    t.textContent = '';
    b.style.display = 'none';
    return b;
  }

  function starPoints(r1, r2) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var r = i % 2 ? r2 : r1, a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push((Math.cos(a) * r).toFixed(1) + ',' + (Math.sin(a) * r).toFixed(1));
    }
    return pts.join(' ');
  }

  function drawStar(g) {
    var s = el('g', { class: 'xstar', transform: 'translate(' + CX + ' 44)' }, g);
    var rays = el('g', { class: 'xstar-rays' }, s);
    for (var i = 0; i < 12; i++) {
      el('path', { d: 'M0 0 L4 -62 L-4 -62 Z', fill: '#fff1a8', opacity: '.35', transform: 'rotate(' + i * 30 + ')' }, rays);
    }
    el('circle', { r: 46, fill: 'url(#starGlow)', class: 'xstar-glow' }, s);
    el('polygon', { points: starPoints(25, 11), fill: '#7d6a35', stroke: '#5a4a1f', 'stroke-width': 2, 'stroke-linejoin': 'round', class: 'xstar-body' }, s);
    return s;
  }

  function drawGarlands(g) {
    var tiers = [];
    for (var n = 1; n <= 10; n++) {
      var y = tierY(n), hw = w(y) * 0.92, xL = CX - hw, xR = CX + hw, sag = 12 + hw * 0.04;
      var tg = el('g', { class: 'xtier', 'data-n': n }, g);
      el('path', { d: 'M' + xL + ' ' + (y - 6) + ' Q' + CX + ' ' + (y + sag) + ' ' + xR + ' ' + (y - 6), stroke: '#0d2e1b', 'stroke-width': 1.3, fill: 'none' }, tg);
      var count = Math.max(3, Math.round((2 * hw) / 23)), bulbs = [];
      for (var i = 0; i < count; i++) {
        var t = (i + 0.5) / count, mt = 1 - t;
        var bx = mt * mt * xL + 2 * mt * t * CX + t * t * xR;
        var by = mt * mt * (y - 6) + 2 * mt * t * (y + sag) + t * t * (y - 6) + 3;
        var color = BULB_COLORS[(i + n) % BULB_COLORS.length];
        var b = el('circle', { cx: bx.toFixed(1), cy: by.toFixed(1), r: 4.2, class: 'bulb', 'data-c': color, fill: '#22382b', stroke: '#0f2a1a', 'stroke-width': .8 }, tg);
        b.style.animationDelay = (-Math.random() * 3).toFixed(2) + 's';
        bulbs.push(b);
      }
      tiers.push(bulbs);
    }
    return tiers;
  }

  // ── decorations (the owner's ten) ─────────────────────────────────────────
  function deco(kind, parent) {
    var g = el('g', { class: 'xdeco' }, parent);
    el('line', { x1: 0, y1: -18, x2: 0, y2: -9, stroke: '#d9c58a', 'stroke-width': 1 }, g);
    switch (kind) {
      case 'bell':
        el('path', { d: 'M-10 6 Q-10 -9 0 -10 Q10 -9 10 6 L13 9 L-13 9 Z', fill: '#ffc93c', stroke: '#b8860b', 'stroke-width': 1.3 }, g);
        el('circle', { cy: 11, r: 3, fill: '#b8860b' }, g);
        el('path', { d: 'M-6 -11 Q0 -6 6 -11 Q0 -15 -6 -11', fill: '#d93b3b' }, g);
        break;
      case 'anor':
        el('circle', { cy: 1, r: 10.5, fill: '#c62835', stroke: '#7d1520', 'stroke-width': 1.2 }, g);
        el('path', { d: 'M-4 -9 L-3 -13 L-1 -10 L0 -14 L1 -10 L3 -13 L4 -9 Z', fill: '#8e1a24' }, g);
        el('ellipse', { cx: -4, cy: -3, rx: 3, ry: 4.5, fill: '#fff', opacity: '.35' }, g);
        break;
      case 'candy':
        el('path', { d: 'M3 12 L3 -4 Q3 -11 -3 -11 Q-8 -11 -8 -6', stroke: '#fff', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }, g);
        el('path', { d: 'M3 12 L3 -4 Q3 -11 -3 -11 Q-8 -11 -8 -6', stroke: '#e0313b', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': '3 4' }, g);
        break;
      case 'atlas':
        el('rect', { x: -3, y: -13, width: 6, height: 4, fill: '#f5b82e' }, g);
        var c = el('g', { 'clip-path': 'url(#ballClip)' }, g);
        el('rect', { x: -12, y: -12, width: 24, height: 24, fill: 'url(#atlas)' }, c);
        el('circle', { r: 10, fill: 'none', stroke: '#7a4a14', 'stroke-width': 1 }, g);
        el('ellipse', { cx: -4, cy: -4, rx: 3, ry: 4, fill: '#fff', opacity: '.4' }, g);
        break;
      case 'mandarin':
        el('circle', { cy: 1, r: 9.5, fill: '#ff9a1f', stroke: '#c26a00', 'stroke-width': 1.2 }, g);
        el('path', { d: 'M0 -8 Q6 -15 11 -11 Q6 -6 0 -8', fill: '#2fbf5f' }, g);
        el('ellipse', { cx: -3.5, cy: -2, rx: 2.5, ry: 3.5, fill: '#fff', opacity: '.35' }, g);
        break;
      case 'snowflake':
        var s = el('g', { stroke: '#eaf6ff', 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
        for (var i = 0; i < 6; i++) {
          var a = el('g', { transform: 'rotate(' + i * 60 + ')' }, s);
          el('line', { x1: 0, y1: 0, x2: 0, y2: -11 }, a);
          el('line', { x1: 0, y1: -6, x2: 3.5, y2: -9 }, a);
          el('line', { x1: 0, y1: -6, x2: -3.5, y2: -9 }, a);
        }
        break;
      case 'gift':
        el('rect', { x: -9, y: -7, width: 18, height: 17, rx: 2, fill: '#2fbf8f', stroke: '#16775a', 'stroke-width': 1.2 }, g);
        el('rect', { x: -2, y: -7, width: 4, height: 17, fill: '#ffc93c' }, g);
        el('path', { d: 'M0 -7 Q-8 -15 -6 -8 Z M0 -7 Q8 -15 6 -8 Z', fill: '#ffc93c' }, g);
        break;
      case 'bow':
        el('path', { d: 'M0 0 Q-13 -10 -12 2 Q-11 8 0 0 Q11 8 12 2 Q13 -10 0 0', fill: '#e0313b', stroke: '#8e1520', 'stroke-width': 1.2 }, g);
        el('path', { d: 'M-2 1 L-7 13 M2 1 L7 13', stroke: '#e0313b', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, g);
        el('circle', { r: 2.8, fill: '#b51f2a' }, g);
        break;
      case 'non':
        el('circle', { cy: 1, r: 11, fill: '#e3a85c', stroke: '#9c6424', 'stroke-width': 1.3 }, g);
        el('circle', { cy: 1, r: 6, fill: '#c98b42' }, g);
        for (var j = 0; j < 8; j++) {
          var aa = (j / 8) * Math.PI * 2;
          el('circle', { cx: (Math.cos(aa) * 3).toFixed(1), cy: (1 + Math.sin(aa) * 3).toFixed(1), r: .9, fill: '#7a4a14' }, g);
        }
        break;
      default:
        el('path', { d: 'M0 10 C-14 0 -10 -12 0 -5 C10 -12 14 0 0 10 Z', fill: '#ff4d6d', stroke: '#a3132f', 'stroke-width': 1.2 }, g);
        el('ellipse', { cx: -4, cy: -3, rx: 2, ry: 3, fill: '#fff', opacity: '.4' }, g);
    }
    return g;
  }

  function decoPos(i) {
    var y = tierY(i + 1) - 18;
    return [CX + DECO_X[i] * w(y), y];
  }

  // ── friend baubles ─────────────────────────────────────────────────────────
  // your score is your height: n right → hanging from light string n (10 = under the star), 0 → the gift box
  function baubleColors(tier, i) {
    if (tier >= 10) { return ['#ffd23f', '#b8780b']; }
    if (tier >= 7) { return ['#ff5a5a', '#9c1b1b']; }
    var c = (tier >= 4 ? ['#3aa7ff', '#2fbf8f', '#4dd4ac'] : ['#ff8a3d', '#ff6fae', '#f5b82e'])[i % 3];
    return [c, shade(c, 0.45)];
  }

  function bauble(svg, parent, opts) {
    var r = opts.r, g = el('g', { class: 'xball' + (opts.you ? ' is-you' : '') + ' t-' + opts.tier, 'data-id': opts.id }, parent);
    var cols = baubleColors(opts.tier, opts.i || 0);
    el('line', { x1: 0, y1: -r - 9, x2: 0, y2: -r - 2, stroke: '#d9c58a', 'stroke-width': 1 }, g);
    if (opts.you) { el('circle', { r: r + 5, class: 'xball-ring', fill: 'none', stroke: '#fff6c2', 'stroke-width': 2.5 }, g); }
    el('rect', { x: -r * 0.28, y: -r - 4, width: r * 0.56, height: 5, rx: 1.5, fill: '#f5b82e', stroke: '#9c6b10', 'stroke-width': .8 }, g);
    el('circle', { r: r, fill: ballGrad(svg, 'bg' + cols[0].slice(1), cols[0], cols[1]), stroke: '#fff8e6', 'stroke-width': Math.max(1, r * 0.09).toFixed(2), filter: r >= 9 ? 'url(#ballShadow)' : null }, g);
    el('ellipse', { cx: -r * 0.38, cy: -r * 0.42, rx: r * 0.22, ry: r * 0.32, fill: '#fff', opacity: '.55', transform: 'rotate(-25 ' + (-r * 0.38) + ' ' + (-r * 0.42) + ')' }, g);
    var name = String(opts.name || '').trim();
    if (name.charAt(0) !== '+' && !opts.full) { name = name.split(/\s+/)[0]; } // first name on the glass; the full name is one tap away
    var max = r >= 18 ? 10 : r >= 14 ? 9 : r >= 9 ? 7 : 6;
    if (name.length > max) { name = name.slice(0, max - 1) + '…'; }
    var fs = Math.min(r * 0.62, (2 * r * 0.9) / Math.max(2.2, name.length * 0.58));
    var t = el('text', { class: 'xname', y: (fs * 0.36).toFixed(1), 'text-anchor': 'middle', 'font-size': fs.toFixed(1), 'font-weight': 900, fill: '#fff', stroke: 'rgba(0,0,0,.45)', 'stroke-width': (fs * 0.1).toFixed(2), 'paint-order': 'stroke', 'font-family': 'Nunito, system-ui, sans-serif' }, g);
    t.textContent = name;
    if (opts.crown) { el('text', { y: -r - 7, 'text-anchor': 'middle', 'font-size': 11 }, g).textContent = '👑'; }
    return g;
  }

  var R_MIN = 6; // smallest bauble; names on it are read by zooming in
  var BIG_TREE = 40, PER_STRING = 6; // past 40 friends: at most 6 readable baubles a string (+N for the rest)

  /** The star club: right under the star, then fanning out down both sides, spaced by bauble size. */
  function starSpots(r) {
    var out = [[CX, 104]], step = 2 * r + 4;
    for (var lane = 0; lane < 3; lane++) {
      var x0 = 40 + lane * (step + 2), y0 = 64 + lane * (step * 0.9), len = 150 - lane * 20;
      for (var d = 0; d <= len; d += step) {
        var x = x0 + d * 0.78, y = y0 + d * 0.62;
        if (x > 172) { break; }
        out.push([CX - x, y]); out.push([CX + x, y]);
      }
    }
    return out;
  }

  /** How many baubles of radius r fit on string n (two rows; the star club fans out). */
  function tierCap(n, r) {
    if (n >= 10) { return starSpots(r).length; }
    var y0 = tierY(n) + r + 3, per = Math.max(1, Math.floor((2 * (w(y0) - 10)) / (2 * r + 4)));
    return per * rowsFor(r);
  }
  /** How many baubles of radius r fit side by side on string n (one row, nothing hanging over the next string). */
  function perRow(n, r) { var y0 = tierY(n) + r + 3; return Math.max(1, Math.floor((2 * (w(y0) - 10)) / (2 * r + 4))); }
  /** Small baubles stack in more rows within the gap to the next string. */
  function rowsFor(r) { return Math.max(2, Math.floor(34 / (r * 1.15))); }

  /** The biggest radius (≤ R) at which k baubles fit on string n; R_MIN if even that is not enough. */
  function fitRadius(n, k, R) {
    for (var r = R; r > R_MIN; r--) { if (tierCap(n, r) >= k) { return r; } }
    return R_MIN;
  }

  /** Spots for k baubles of radius r on light string n, centre first, then outwards; extra rows hang lower. */
  function tierSpots(n, k, r) {
    var out = [];
    if (n >= 10) { return starSpots(r).slice(0, k); }
    var y0 = tierY(n) + r + 3, per = Math.max(1, Math.floor((2 * (w(y0) - 10)) / (2 * r + 4)));
    for (var row = 0; out.length < k; row++) {
      var y = y0 + row * (r * 1.15), m = Math.min(per, k - out.length), step = 2 * r + 4;
      var xs = [];
      for (var i = 0; i < m; i++) { xs.push((i - (m - 1) / 2) * step + (row % 2 ? step / 2 : 0)); }
      xs.sort(function (a, b) { return Math.abs(a) - Math.abs(b) || a - b; });
      xs.forEach(function (x) { out.push([CX + x, y]); });
    }
    return out;
  }

  /** One or two big baubles on string n, out along the branches (the regions' tree): a pair sits wide on even strings
   *  and closer in on odd ones, so baubles on neighbouring strings never cover each other. */
  function spreadSpots(n, k, r) {
    var y = tierY(n) + r + 3;
    if (k < 2) { return [[CX, y]]; }
    var x = Math.max(r + 3, w(y) * (n % 2 ? 0.3 : 0.62));
    return [[CX - x, y], [CX + x, y]];
  }

  // ── tree levels: 3 friends Kumush (frosted silver), 10 Oltin (gold), 25 Olmos (cut crystal) ─────────
  // Each level adds to the one before: Kumush frost and a sweep of light, Oltin warm rays and rising gold dust,
  // Olmos crystal facets, cool rays and prism glints. Only transform and opacity move, a few dozen shapes in all.
  var LEVELS = [
    { leaf: ['#36a865', '#1f7f46', '#125a32'], sh: '#0b3d21', rim: '#6fd497' },
    { leaf: ['#ffffff', '#cfdae4', '#8ba0b4'], sh: '#40546a', rim: '#ffffff', sheen: '#ffffff', frost: true },
    { leaf: ['#fff3b8', '#f0bd45', '#b27511'], sh: '#5f3a08', rim: '#fff8dc', sheen: '#fffdf0', rays: '#ffd25e', motes: '#ffe08a' },
    { leaf: ['#ffffff', '#c2cfdd', '#43556e'], sh: '#101a2b', rim: '#ffffff', sheen: '#ffffff', rays: '#ffffff', motes: '#ffffff', facets: true, prism: true }
  ];
  var AURA = [null, '#dff3ff', '#ffd36b', '#e3f1ff'];
  // little four-point glints over the tree (Oltin and Olmos): where they sit
  var GLINTS = [[150, 120], [205, 160], [128, 205], [232, 238], [160, 270], [118, 318], [214, 330], [250, 382], [142, 388], [190, 420], [100, 440], [262, 452]];
  // Olmos: bigger glints in the colours light splits into (no violet: it reads as purple on a phone)
  var PRISM = [[176, 98, '#ffffff'], [118, 176, '#ffffff'], [244, 214, '#fff1c2'], [96, 300, '#ffffff'], [266, 300, '#c9f6ff'], [72, 420, '#ffffff'], [292, 436, '#fff1c2'], [210, 372, '#ffffff'], [150, 250, '#ffffff'], [232, 140, '#ffffff'], [140, 458, '#c9f6ff'], [250, 470, '#ffffff']];
  var GLINT_D = 'M0 -7 L1.6 -1.6 L7 0 L1.6 1.6 L0 7 L-1.6 1.6 L-7 0 L-1.6 -1.6 Z';
  function glint(g, x, y, i, k, fill) {
    var s = el('g', { transform: 'translate(' + x + ' ' + y + ')' + (k ? ' scale(' + k + ')' : '') }, g);
    el('path', { class: 'xglint', style: 'animation-delay:' + (i * 0.37 % 2.6).toFixed(2) + 's', d: GLINT_D, fill: fill || '#fff' }, s);
  }

  /** Olmos: every layer cut like a jewel: many small facets, brilliant white, steel and deep shadow side by side
   *  (that contrast is what makes a diamond sparkle; soft blue reads as glass), a touch of fire in the light's
   *  colours, and crystal points hanging from the hem. Static shapes, grouped into a few paths per layer. */
  var GEM = [['#ffffff', '.92'], ['#f3f9ff', '.6'], ['#d3e1ee', '.55'], ['#9fb3c9', '.5'], ['#50678a', '.55'], ['#14213a', '.6'], ['#fff1b8', '.5'], ['#c6f3ff', '.5'], ['#d6ffe8', '.4']];
  var GEM_W = [5, 3, 3, 3, 4, 5, 1, 1, 1];
  function gemTone(r) { var t = r() * 26, i = 0; while (t > GEM_W[i]) { t -= GEM_W[i]; i++; } return i; }
  function facets(g, L) {
    var wT = L[2] ? 0 : w(L[0]) * 0.5, wB = w(L[1]) + 8, h = L[1] - L[0], r = seeded(L[0] * 31 + 7);
    var tp = tips(L).reverse(), bot = [];
    for (var i = 0; i < tp.length; i++) { bot.push([tp[i], L[1] - 1]); if (i < tp.length - 1) { bot.push([(tp[i] + tp[i + 1]) / 2, L[1] + 5]); } }
    var m = bot.length - 1, rows = [];
    [0, 0.2, 0.4, 0.6, 0.8].forEach(function (f, ri) {
      var y = L[0] + h * f, hw = wT + (wB - 8) * f + (ri ? 0 : 0), row = [];
      hw = wT + (wB - wT) * f;
      for (var i = 0; i <= m; i++) {
        var x = CX - hw + 2 * hw * i / m;
        if (ri && i && i < m) { x += (ri % 2 ? 0.5 : 0) * (2 * hw / m) + (r() - 0.5) * (2 * hw / m) * 0.5; }
        row.push([Math.max(CX - hw, Math.min(CX + hw, x)), y + (ri && i && i < m ? (r() - 0.5) * 6 : 0)]);
      }
      rows.push(row);
    });
    rows.push(bot);
    var paths = GEM.map(function () { return ''; }), edges = '';
    function tri(a, b, c) {
      var d = 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + ' L' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + ' L' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + ' Z';
      paths[gemTone(r)] += d; edges += d;
    }
    for (var k = 0; k < rows.length - 1; k++) {
      var A = rows[k], B = rows[k + 1];
      for (var j = 0; j < m; j++) { tri(A[j], A[j + 1], B[j]); tri(A[j + 1], B[j + 1], B[j]); }
    }
    paths.forEach(function (d, i) { if (d) { el('path', { d: d, fill: GEM[i][0], opacity: GEM[i][1] }, g); } });
    el('path', { d: edges, fill: 'none', stroke: '#ffffff', 'stroke-width': .5, 'stroke-linejoin': 'round', opacity: '.55' }, g);
  }
  /** Crystal points under every hem, each cut in two: a lit side and a shadow side. */
  function shards(g) {
    var lit = '', dark = '', line = '';
    LAYERS.forEach(function (L) {
      tips(L).forEach(function (x, i, all) {
        var big = i % 2 === 0, hw = big ? 5.5 : 4, len = big ? 15 : 10, y = L[1] - 4, out = (x - CX) * 0.05;
        lit += 'M' + (x - hw).toFixed(1) + ' ' + y + ' L' + x.toFixed(1) + ' ' + (y - 2) + ' L' + (x + out).toFixed(1) + ' ' + (y + len) + ' Z';
        dark += 'M' + x.toFixed(1) + ' ' + (y - 2) + ' L' + (x + hw).toFixed(1) + ' ' + y + ' L' + (x + out).toFixed(1) + ' ' + (y + len) + ' Z';
        line += 'M' + (x - hw).toFixed(1) + ' ' + y + ' L' + (x + out).toFixed(1) + ' ' + (y + len) + ' L' + (x + hw).toFixed(1) + ' ' + y;
      });
    });
    el('path', { d: lit, fill: '#ffffff' }, g);
    el('path', { d: dark, fill: '#8193ab' }, g);
    el('path', { d: line, fill: 'none', stroke: '#eef5ff', 'stroke-width': .7, opacity: '.8' }, g);
  }

  /** Kumush: a fine line of frost along every hem and on the top of each layer. */
  function frost(g) {
    LAYERS.forEach(function (L) {
      var xs = tips(L), p = 'M' + xs[0].toFixed(1) + ' ' + (L[1] - 2);
      for (var i = 0; i < xs.length - 1; i++) { p += ' Q' + ((xs[i] + xs[i + 1]) / 2).toFixed(1) + ' ' + (L[1] + 10) + ' ' + xs[i + 1].toFixed(1) + ' ' + (L[1] - 2); }
      el('path', { d: p, stroke: '#fff', 'stroke-width': 2.6, 'stroke-linecap': 'round', fill: 'none', opacity: '.85' }, g);
    });
  }

  // ── archa turlari: tree styles the owner can pick (bought by card or opened with 5 friends) ──
  // 0 is the classic green, which follows the tree's level. A style sets its own colours on top of the level
  // (the level keeps its glow, rays and glints), adds one small layer of its own between the branches and the lights,
  // and one thing that moves: a sweep of light on silk and candy, falling snow, falling petals, a shooting star.
  var SKINS = [
    null,
    { id: 'atlas', em: '🏺', leaf: ['#2cc4bd', '#13898d', '#09535c'], sh: '#04333a', rim: '#c4f7f0', pat: 'skAtlas', op: '.62', sheen: '#ffe7a3' },
    { id: 'qor', em: '❄️', leaf: ['#5aa688', '#347b64', '#1d5646'], sh: '#113a2f', rim: '#ffffff', snow: true, fall: 'snow' },
    { id: 'sakura', em: '🌸', leaf: ['#ffd6e7', '#f59ac2', '#cd6797'], sh: '#8a3a5e', rim: '#fff4fa', dots: 'flower', fall: 'petal' },
    { id: 'tun', em: '🌌', leaf: ['#3b74bf', '#1c3f7a', '#0b1d42'], sh: '#040d24', rim: '#bcd6ff', dots: 'star', shoot: true },
    { id: 'konfet', em: '🍬', leaf: ['#ff7486', '#e93a52', '#b31c37'], sh: '#690d1e', rim: '#ffe8ec', pat: 'skCandy', op: '.5', sheen: '#ffffff' },
    // 5 Dec: six more (public/catalog.js has their tiers and prices)
    { id: 'paxta', em: '☁️', leaf: ['#a6d6b3', '#62a57c', '#3a7455'], sh: '#1d4733', rim: '#ffffff', dots: 'cotton' },
    { id: 'shokolad', em: '🍫', leaf: ['#ad6f42', '#7c4726', '#4c2813'], sh: '#271307', rim: '#ffe6cc', icing: true, dots: 'sprinkle' },
    { id: 'anor', em: '🍎', leaf: ['#e8505f', '#ae2036', '#68101f'], sh: '#360510', rim: '#ffd6dc', dots: 'seeds', sheen: '#ffe0b0' },
    { id: 'olov', em: '🔥', leaf: ['#ffc45c', '#f2632b', '#9c1f18'], sh: '#420b06', rim: '#ffe9b0', motes: '#ffb347', sheen: '#fff3c8' },
    { id: 'shimol', em: '🌌', leaf: ['#33a59b', '#145a62', '#072b36'], sh: '#02161c', rim: '#b8fff0', dots: 'star', aurora: true },
    { id: 'saroy', em: '👑', leaf: ['#4a4a55', '#202028', '#0a0a0e'], sh: '#000000', rim: '#f6dc8a', pat: 'skSaroy', op: '.9', sheen: '#ffe7a3', motes: '#ffd36b' }
  ];
  var SKIN_DEFS =
    // atlas: the ikat diamonds of Uzbek atlas silk over teal branches
    '<pattern id="skAtlas" width="26" height="34" patternUnits="userSpaceOnUse"><path d="M13 0 L23 17 L13 34 L3 17 Z" fill="#e0313b"/><path d="M13 6 L19 17 L13 28 L7 17 Z" fill="#ffc93c"/><path d="M13 12 L16 17 L13 22 L10 17 Z" fill="#fff6e5"/><path d="M0 0 L3 5 L0 10 Z M26 24 L23 29 L26 34 Z" fill="#fff6e5" opacity=".7"/></pattern>' +
    // konfet: candy-cane stripes
    '<pattern id="skCandy" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="8" height="20" fill="#fff"/></pattern>' +
    // saroy: a gold lattice with small four-petal flowers, like palace woodwork, over near-black branches
    '<pattern id="skSaroy" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M14 0 L28 14 L14 28 L0 14 Z" fill="none" stroke="#d9b45a" stroke-width="1.1"/><path d="M14 9 Q16.5 14 14 19 Q11.5 14 14 9 Z M9 14 Q14 11.5 19 14 Q14 16.5 9 14 Z" fill="#f2d27e"/><circle cx="14" cy="14" r="1.6" fill="#fff3c4"/></pattern>' +
    '<linearGradient id="aurG" x1="0" x2="1"><stop offset="0" stop-color="#5cffc4" stop-opacity="0"/><stop offset=".5" stop-color="#5cffc4" stop-opacity=".7"/><stop offset="1" stop-color="#6fd8ff" stop-opacity="0"/></linearGradient>';
  function seeded(n) { return function () { n = (n * 16807) % 2147483647; return (n - 1) / 2147483646; }; }
  /** Points inside the tree's outline (the same ones every time, so a tree looks the same on every phone). */
  function insidePoints(k, seed) {
    var r = seeded(seed), pts = [];
    while (pts.length < k) { var y = 80 + r() * 390, x = CX + (r() * 2 - 1) * w(y) * 0.82; pts.push([x, y]); }
    return pts;
  }
  function skinLayer(g, S) {
    if (S.pat) { LAYERS.forEach(function (L) { el('path', { d: layerPath(L[0], L[1], L[2]), fill: 'url(#' + S.pat + ')', opacity: S.op }, g); }); }
    if (S.snow) {
      // snow lying on the tips of every layer, and a little on the top
      LAYERS.forEach(function (L) {
        var wB = w(L[1]) + 8, n = Math.max(3, Math.round((2 * wB) / 30)), step = (2 * wB) / n, p = 'M' + (CX + wB) + ' ' + (L[1] - 3);
        for (var i = 0; i < n; i++) { var x1 = CX + wB - step * i, x2 = x1 - step; p += ' Q' + ((x1 + x2) / 2) + ' ' + (L[1] + 9) + ' ' + x2 + ' ' + (L[1] - 3); }
        el('path', { d: p, stroke: '#fff', 'stroke-width': 6, 'stroke-linecap': 'round', fill: 'none', opacity: '.95' }, g);
        el('path', { d: 'M' + (CX - (L[2] ? 0 : w(L[0]) * 0.5) - 1) + ' ' + (L[0] + 3) + ' L' + (CX + (L[2] ? 0 : w(L[0]) * 0.5) + 1) + ' ' + (L[0] + 3), stroke: '#fff', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: '.9' }, g);
      });
      el('path', { d: 'M168 82 Q180 62 192 82 Q180 78 168 82 Z', fill: '#fff' }, g);
      insidePoints(22, 7).forEach(function (p) { el('circle', { cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 1.6, fill: '#fff', opacity: '.85' }, g); });
    }
    if (S.dots === 'flower') {
      insidePoints(26, 11).forEach(function (p, i) {
        var f = el('g', { transform: 'translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ') rotate(' + (i * 37 % 72) + ')' }, g);
        for (var k = 0; k < 5; k++) { var a = k * Math.PI * 2 / 5; el('circle', { cx: (Math.cos(a) * 3).toFixed(2), cy: (Math.sin(a) * 3).toFixed(2), r: 2.4, fill: i % 3 ? '#fff' : '#ffe1ee' }, f); }
        el('circle', { r: 1.3, fill: '#ffc93c' }, f);
      });
    }
    if (S.dots === 'cotton') {
      // cotton bolls: three soft white puffs on a brown star
      insidePoints(20, 61).forEach(function (p, i) {
        var c = el('g', { transform: 'translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ') rotate(' + (i * 41 % 60 - 30) + ')' }, g);
        el('path', { d: 'M0 5 L-4 2 L-3 7 Z M0 5 L4 2 L3 7 Z', fill: '#7a4a24' }, c);
        el('circle', { cx: -4, cy: 0, r: 4.4, fill: '#fff' }, c); el('circle', { cx: 4, cy: 0, r: 4.4, fill: '#fff' }, c); el('circle', { cx: 0, cy: -4.2, r: 4.8, fill: '#ffffff' }, c);
        el('circle', { cx: -1.2, cy: -4.4, r: 1.3, fill: '#eef4f0' }, c);
      });
    }
    if (S.icing) {
      // white icing along every hem with drips at the tips, and a line on top of each layer
      LAYERS.forEach(function (L) {
        var xs = tips(L), p = 'M' + xs[0].toFixed(1) + ' ' + (L[1] - 3), dr = '';
        for (var i = 0; i < xs.length - 1; i++) { p += ' Q' + ((xs[i] + xs[i + 1]) / 2).toFixed(1) + ' ' + (L[1] + 9) + ' ' + xs[i + 1].toFixed(1) + ' ' + (L[1] - 3); }
        xs.forEach(function (x, i) { if (i % 2) { dr += 'M' + x.toFixed(1) + ' ' + (L[1] - 2) + ' l0 ' + (6 + (i * 7) % 7); } });
        el('path', { d: p, stroke: '#fffaf2', 'stroke-width': 4.5, 'stroke-linecap': 'round', fill: 'none' }, g);
        el('path', { d: dr, stroke: '#fffaf2', 'stroke-width': 3.6, 'stroke-linecap': 'round', fill: 'none' }, g);
      });
    }
    if (S.dots === 'sprinkle') {
      var SPR = ['#ff5a5a', '#ffd23f', '#4dd4ac', '#ffffff', '#4db3ff'];
      insidePoints(46, 67).forEach(function (p, i) { el('rect', { x: (p[0] - 2.4).toFixed(1), y: (p[1] - .9).toFixed(1), width: 4.8, height: 1.8, rx: .9, fill: SPR[i % SPR.length], transform: 'rotate(' + (i * 53 % 180) + ' ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ')' }, g); });
    }
    if (S.dots === 'seeds') {
      // pomegranate seeds: little ruby clusters with a gold leaf
      insidePoints(18, 71).forEach(function (p, i) {
        var c = el('g', { transform: 'translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ')' }, g);
        [[0, 0], [3.4, 1.2], [-3.4, 1.2], [1.7, -2.8], [-1.7, -2.8], [0, 3.6]].forEach(function (q) { el('circle', { cx: q[0] * 1.2, cy: q[1] * 1.2, r: 2.4, fill: '#ff5a73', stroke: '#fff0f2', 'stroke-width': .6 }, c); el('circle', { cx: q[0] * 1.2 - .7, cy: q[1] * 1.2 - .7, r: .7, fill: '#fff', opacity: '.85' }, c); });
        if (i % 2) { el('path', { d: 'M3 -4 Q8 -8 9 -3 Q6 -2 3 -4 Z', fill: '#f2c14e' }, c); }
      });
    }
    if (S.dots === 'star') {
      insidePoints(34, 23).forEach(function (p, i) {
        el('circle', { class: 'xtw2', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: (i % 4 ? 1.1 : 1.8), fill: i % 5 ? '#fff' : '#ffe9a8', style: 'animation-delay:' + (i * 0.29 % 2.4).toFixed(2) + 's' }, g);
      });
      el('path', { d: 'M112 128 A15 15 0 1 0 128 150 A12 12 0 1 1 112 128 Z', fill: '#ffe9a8', opacity: '.9' }, g);
    }
  }

  /** What the level and the style add around the branches: rays behind, facets/frost and the light sweep on them,
   *  glints, gold dust and falling snow or petals in front. Parts that only make sense moving carry .xanim, and the
   *  share picture leaves them out. */
  function material(svg, scene, at, lvl, sk) {
    ['.xrays', '.xmat', '.xsparkle'].forEach(function (c) { var o = scene.querySelector(c); if (o) { o.remove(); } });
    var LV = LEVELS[lvl], S = SKINS[sk], M = S || LV;
    if (LV.rays) {
      var R = el('g', { class: 'xrays', transform: 'translate(' + CX + ' 250)', opacity: lvl >= 3 ? '.34' : '.3' }, scene);
      scene.insertBefore(R, at.leaves);
      var ri = el('g', { class: 'xrays-in' }, R);
      [].forEach.call(svg.querySelectorAll('#rayG stop'), function (st) { st.setAttribute('stop-color', LV.rays); });
      for (var i = 0; i < 16; i++) { var rl = i % 2 ? 200 : 265, rw = i % 2 ? 6 : 10; el('path', { d: 'M0 0 L' + rw + ' -' + rl + ' L-' + rw + ' -' + rl + ' Z', fill: 'url(#rayG)', transform: 'rotate(' + (i * 22.5 + 11) + ')' }, ri); }
    }
    var mat = el('g', { class: 'xmat' }, scene);
    scene.insertBefore(mat, at.tier);
    if (!S && LV.facets) { LAYERS.forEach(function (L) { facets(mat, L); }); shards(mat); }
    if (!S && LV.frost) { frost(mat); }
    if (M.sheen) {
      [].forEach.call(svg.querySelectorAll('#sheenG stop'), function (st) { st.setAttribute('stop-color', M.sheen); });
      var sw = el('g', { class: 'xanim', 'clip-path': 'url(#treeClip)' }, mat);
      el('rect', { class: 'xsheen-bar', x: 0, y: 40, width: 70, height: 460, fill: 'url(#sheenG)', transform: 'translate(-400 0)' }, sw);
    }
    var sp = el('g', { class: 'xsparkle' }, scene);
    scene.insertBefore(sp, at.balls);
    if (LV.frost && !S) {
      insidePoints(26, 41).forEach(function (p, i) { el('circle', { class: 'xtw2', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: i % 3 ? 1.1 : 1.7, fill: '#fff', style: 'animation-delay:' + (i * 0.31 % 2.4).toFixed(2) + 's' }, sp); });
    }
    if (lvl >= 2) { GLINTS.forEach(function (p, i) { glint(sp, p[0], p[1], i, 0, lvl >= 3 ? '#e9fdff' : '#fff'); }); }
    if (LV.prism) {
      PRISM.forEach(function (p, i) { glint(sp, p[0], p[1], i + 3, 1.5 + (i % 3) * 0.3, p[2]); });
      // glitter: tiny points of light all over the stones
      insidePoints(40, 53).forEach(function (p, i) { el('circle', { class: 'xtw2', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: i % 4 ? 1 : 1.8, fill: '#fff', style: 'animation-delay:' + (i * 0.23 % 2.4).toFixed(2) + 's' }, sp); });
    }
    var motes = (S && S.motes) || LV.motes;
    if (motes) {
      var mo = el('g', { class: 'xanim' }, sp);
      insidePoints(S && S.id === 'olov' ? 26 : 16, 31).forEach(function (p, i) { el('circle', { class: 'xmote', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: i % 3 ? 1.3 : 2, fill: motes, style: 'animation-delay:-' + (i * 0.57 % 4.5).toFixed(2) + 's' }, mo); });
    }
    if (S && S.aurora) {
      // northern lights drifting across the branches: three soft green and cyan ribbons, clipped to the tree
      var au = el('g', { 'clip-path': 'url(#treeClip)' }, mat);
      [[150, 0], [270, 1], [390, 2]].forEach(function (a) {
        var y = a[0], d = 'M-120 ' + (y + 30) + ' C0 ' + (y - 40) + ' 120 ' + (y + 60) + ' 240 ' + y + ' S420 ' + (y - 30) + ' 520 ' + (y + 20) + ' L520 ' + (y + 70) + ' C400 ' + (y + 40) + ' 260 ' + (y + 100) + ' 120 ' + (y + 60) + ' S-60 ' + (y + 80) + ' -120 ' + (y + 70) + ' Z';
        el('path', { class: 'xaurora', d: d, fill: 'url(#aurG)', style: 'animation-delay:-' + (a[1] * 2.7) + 's' }, au);
      });
    }
    if (S && S.fall) {
      var fa = el('g', { class: 'xanim' }, sp), rnd = seeded(sk * 97);
      for (var f = 0; f < (S.fall === 'snow' ? 26 : 14); f++) {
        var x = 30 + rnd() * 300, dur = 7 + rnd() * 6, dx = (rnd() * 2 - 1) * 26;
        var fg = el('g', { transform: 'translate(' + x.toFixed(1) + ' 0)' }, fa);
        var st2 = '--dx:' + dx.toFixed(1) + 'px;animation-duration:' + dur.toFixed(1) + 's;animation-delay:-' + (rnd() * dur).toFixed(1) + 's';
        if (S.fall === 'snow') { el('circle', { class: 'xfall', r: (1.4 + rnd() * 1.9).toFixed(1), fill: '#fff', opacity: '.9', style: st2 }, fg); }
        else { el('path', { class: 'xfall xpetal', d: 'M0 -4.5 C3.4 -4.5 4.4 0 0 5 C-4.4 0 -3.4 -4.5 0 -4.5 Z', fill: f % 3 ? '#ffd3e4' : '#fff', style: st2 }, fg); }
      }
    }
    if (S && S.shoot) {
      var sh = el('g', { class: 'xanim', transform: 'translate(318 70)' }, sp);
      el('path', { class: 'xshoot', d: 'M0 0 L56 -32', stroke: 'url(#shootG)', 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' }, sh);
    }
  }

  // ── public: build a tree ──────────────────────────────────────────────────
  function create(container, opts) {
    opts = opts || {};
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'xtree', preserveAspectRatio: 'xMidYMid meet' });
    defs(svg);
    var scene = el('g', { class: 'xscene' }, svg);
    var leaves = drawTree(svg, scene);
    var tiers = drawGarlands(scene);
    var decoLayer = el('g', { class: 'xdecos' }, scene);
    drawPot(scene);
    var box = drawBox(scene);
    var ballLayer = el('g', { class: 'xballs' }, scene);
    var climbLayer = el('g', { class: 'xclimb' }, scene);
    var star = drawStar(scene);
    var fx = el('g', { class: 'xfx' }, svg);
    container.appendChild(svg);

    var api = {
      svg: svg,
      light: function (n, on) {
        var bulbs = tiers[n - 1]; if (!bulbs) { return; }
        bulbs.forEach(function (b) { b.setAttribute('fill', on ? b.getAttribute('data-c') : '#22382b'); b.classList.toggle('on', !!on); if (on) { b.setAttribute('filter', 'url(#glow)'); } else { b.removeAttribute('filter'); } });
      },
      lightSeq: function (n, done) {
        var bulbs = tiers[n - 1] || [];
        bulbs.forEach(function (b, i) {
          setTimeout(function () { b.setAttribute('fill', b.getAttribute('data-c')); b.setAttribute('filter', 'url(#glow)'); b.classList.add('on', 'pop'); }, i * 45);
        });
        if (done) { setTimeout(done, bulbs.length * 45 + 100); }
      },
      fizzle: function (n) {
        var bulbs = tiers[n - 1] || [];
        bulbs.forEach(function (b, i) {
          b.setAttribute('fill', '#ffe9a8'); b.classList.add('fizz');
          setTimeout(function () { b.setAttribute('fill', '#22382b'); b.removeAttribute('filter'); b.classList.remove('on'); }, 260 + i * 25);
        });
      },
      lightAll: function (stagger) {
        for (var n = 1; n <= 10; n++) { (function (n) { setTimeout(function () { api.light(n, true); }, stagger ? n * stagger : 0); })(n); }
      },
      star: function (on) {
        star.classList.toggle('on', !!on);
        star.querySelector('.xstar-body').setAttribute('fill', on ? 'url(#starG)' : '#7d6a35');
        star.querySelector('.xstar-body').setAttribute('stroke', on ? '#c98a0b' : '#5a4a1f');
      },
      decorate: function (i, animate) {
        var p = decoPos(i), g = deco(DECOS[i], decoLayer);
        if (!animate) { g.setAttribute('transform', 'translate(' + p[0] + ' ' + p[1] + ')'); return; }
        fly(g, [CX, -30], p, 650, 'drop');
      },
      decorateAll: function () { for (var i = 0; i < 10; i++) { api.decorate(i, false); } },
      /** Hangs every friend on the light string that matches their score; returns {where: {id: [x, y]}, r: {id: radius}}. */
      bigTree: function (n) { return n > BIG_TREE; },
      placeFriends: function (players, opts2) {
        opts2 = opts2 || {};
        ballLayer.textContent = '';
        ballLayer.style.opacity = opts2.dim ? '.45' : '';
        var crowd = players.length, R = opts2.R || (crowd <= 6 ? 23 : crowd <= 14 ? 19 : crowd <= 30 ? 16 : 15);
        // a tree shared in a big channel gets hundreds of friends: instead of shrinking everyone to unreadable dots,
        // each string keeps a few normal-size baubles and a gold "+N" holds the rest (the full list opens from it)
        var big = crowd > BIG_TREE;
        if (big && !opts2.R) { R = 15; }
        decoLayer.classList.toggle('quiet', crowd > 0);
        var where = {}, radius = {}, byTier = {}, groups = [];
        players.forEach(function (p) { var n = Math.max(0, Math.min(10, p.score)); (byTier[n] = byTier[n] || []).push(p); });
        Object.keys(byTier).forEach(function (n) {
          n = Number(n); if (!n) { return; }
          var list = byTier[n], r = big ? (n >= 10 ? R + 2 : R) : fitRadius(n, list.length, n >= 10 ? R + 2 : R);
          var cap = big ? (n >= 10 ? Math.min(tierCap(n, r), 4) : Math.max(2, Math.min(perRow(n, r), PER_STRING))) : tierCap(n, r);
          var shown = list.length > cap ? list.slice(0, cap - 1) : list;
          var s = opts2.spread && n < 10 && list.length <= 2 ? spreadSpots(n, list.length, r) : tierSpots(n, Math.min(list.length, cap), r);
          shown.forEach(function (p, i) { where[p.id] = s[i]; radius[p.id] = r; });
          if (list.length > cap) {
            // a gold "+N" bauble holds everyone who didn't fit; the player's own bauble is always shown
            var rest = list.slice(cap - 1), mine = rest.filter(function (p) { return p.you; })[0];
            if (mine) { var swap = shown[shown.length - 1]; delete where[swap.id]; where[mine.id] = s[shown.length - 1]; radius[mine.id] = r; rest = rest.filter(function (p) { return !p.you; }).concat([swap]); }
            groups.push({ n: n, list: rest, at: s[cap - 1], r: r });
          }
        });
        players.forEach(function (p, i) {
          var pos = where[p.id]; if (!pos || p.id === opts2.skip) { return; }
          var g = bauble(svg, ballLayer, { id: p.id, name: p.name, full: p.full, tier: p.score, you: p.you, r: radius[p.id], i: i, crown: p.rank === 1 });
          g.setAttribute('transform', 'translate(' + pos[0].toFixed(1) + ' ' + pos[1].toFixed(1) + ')');
          if (opts2.onTap) { g.addEventListener('click', function () { opts2.onTap(p); }); }
        });
        groups.forEach(function (gr) {
          var g = bauble(svg, ballLayer, { id: 'g' + gr.n, name: '+' + gr.list.length, tier: 10, r: gr.r, i: 0 });
          g.classList.add('xgroup');
          g.setAttribute('transform', 'translate(' + gr.at[0].toFixed(1) + ' ' + gr.at[1].toFixed(1) + ')');
          if (opts2.onGroup) { g.addEventListener('click', function () { opts2.onGroup(gr.list, gr.n); }); }
        });
        var inBox = (byTier[0] || []).filter(function (p) { return p.id !== opts2.skip; });
        box.style.display = inBox.length ? '' : 'none';
        var inner = box.querySelector('.xbox-in'); inner.textContent = '';
        inBox.slice(0, 5).forEach(function (p, i) {
          var g = bauble(svg, inner, { id: p.id, name: p.name, full: p.full, tier: 1, you: p.you, r: 9, i: i });
          g.setAttribute('transform', 'translate(' + (-22 + i * 11) + ' ' + (-8 - (i % 2) * 6) + ')');
          if (opts2.onTap) { g.addEventListener('click', function () { opts2.onTap(p); }); }
        });
        box.querySelector('.xbox-n').textContent = inBox.length ? '×' + inBox.length : '';
        return { where: where, r: radius };
      },
      /** The friend's own bauble flies up from below the tree to its string (or drops into the box). */
      flyBauble: function (p, pos, r, done) {
        var g = bauble(svg, ballLayer, { id: p.id, name: p.name, tier: p.score, you: true, r: (r || 14) + 2, i: 0, crown: p.rank === 1 });
        var to = pos || [268, 486];
        if (!pos) { box.style.display = ''; }
        fly(g, [CX, 600], to, 1500, 'arc', function () { sparkle(fx, to[0], to[1]); if (done) { done(); } });
      },
      /** The player's own bauble during the quiz: starts by the pot, climbs one string per right answer. */
      climber: function (name, start) {
        var R = 20, tier = start || 0, g = null;
        // climbs up its own lane on the right, so it passes the (faded) friends instead of covering them
        function pos(n) { if (n <= 0) { return [CX, 476]; } if (n >= 10) { return [CX, 104]; } var y = tierY(n) + R + 3; return [CX + Math.max(0, w(y) - R - 12) * 0.62, y]; }
        function draw(n, at) {
          if (g) { g.remove(); }
          g = bauble(svg, climbLayer, { id: 'me', name: name, tier: Math.max(1, n), you: true, r: R, i: 0 });
          g.setAttribute('transform', 'translate(' + at[0] + ' ' + at[1] + ')');
        }
        draw(tier, pos(tier));
        return {
          up: function (n, done) {
            var from = pos(tier), to = pos(n), node = g; tier = n;
            tween(700, function (k, t) {
              var e = 1 - Math.pow(1 - k, 3), over = Math.sin(Math.PI * t) * 10;
              var y = from[1] + (to[1] - from[1]) * e - over, x = from[0] + (to[0] - from[0]) * e, sq = 1 + Math.sin(Math.PI * Math.min(1, t * 1.6)) * 0.12;
              node.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + (2 - sq).toFixed(3) + ' ' + sq.toFixed(3) + ')');
            }, function () { draw(n, to); sparkle(fx, to[0], to[1]); if (done) { done(); } });
          },
          sway: function () {
            var at = pos(tier), node = g;
            tween(900, function (k, t) {
              var a = Math.sin(t * Math.PI * 5) * 16 * (1 - t);
              node.setAttribute('transform', 'translate(' + at[0] + ' ' + at[1] + ') rotate(' + a.toFixed(1) + ' 0 ' + (-R - 9) + ')');
            });
          },
          tier: function () { return tier; }
        };
      },
      punch: function () { bump(svg, 'xpunch'); },
      shake: function () { bump(svg, 'xshake'); },
      sparkle: function (x, y) { sparkle(fx, x, y); },
      /** 0 green, 1 Kumush, 2 Oltin, 3 Olmos: recolours the branches; Oltin and Olmos also glint. */
      level: function (n) { lvl = Math.max(0, Math.min(3, n | 0)); paint(); },
      /** The owner's style (0 classic, 1-5 archa turlari): its own colours and layer, the level's glow stays. */
      skin: function (n) {
        n = n | 0; if (!SKINS[n]) { n = 0; }
        if (n === sk) { return; }
        sk = n;
        var old = scene.querySelector('.xskin'); if (old) { old.remove(); }
        if (n) { var g = el('g', { class: 'xskin' }, scene); scene.insertBefore(g, scene.querySelector('.xtier')); skinLayer(g, SKINS[n]); }
        paint();
      }
    };
    var lvl = 0, sk = 0;
    function paint() {
      var n = lvl, L = SKINS[sk] || LEVELS[n], stops = svg.querySelectorAll('#leaf stop');
      for (var i = 0; i < stops.length; i++) { stops[i].setAttribute('stop-color', L.leaf[i]); }
      [].forEach.call(svg.querySelectorAll('.xleaf-sh'), function (p) { p.setAttribute('fill', L.sh); });
      [].forEach.call(svg.querySelectorAll('.xrim'), function (p) { p.setAttribute('stroke', L.rim); p.setAttribute('opacity', n || sk ? '.6' : '.35'); });
      [].forEach.call(svg.querySelectorAll('.xbranch'), function (p) { p.setAttribute('stroke', L.sh); p.style.display = n === 3 && !sk ? 'none' : ''; });
      [].forEach.call(svg.querySelectorAll('.xneedle'), function (p) { p.setAttribute('stroke', L.rim); p.setAttribute('opacity', n ? '.26' : '.32'); p.style.display = n === 3 && !sk ? 'none' : ''; });
      svg.setAttribute('class', 'xtree lv' + n + (sk ? ' sk' + sk : ''));
      // a soft light behind the tree in the level's colour (cheaper than a filter over the whole picture)
      var au = svg.querySelector('.xaura');
      if (n && !au) {
        var gr = el('radialGradient', { id: 'auraG' }, svg.querySelector('defs'));
        el('stop', { offset: '0', 'stop-color': '#fff', 'stop-opacity': '.55' }, gr); el('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' }, gr);
        au = el('ellipse', { class: 'xaura', cx: CX, cy: 290, rx: 205, ry: 270, fill: 'url(#auraG)' }, scene); scene.insertBefore(au, scene.firstChild);
      }
      if (au) { au.style.display = n ? '' : 'none'; if (n) { [].forEach.call(svg.querySelectorAll('#auraG stop'), function (st) { st.setAttribute('stop-color', AURA[n]); }); } }
      material(svg, scene, { leaves: leaves, tier: tiers[0][0].parentNode, balls: ballLayer }, n, sk);
    }
    /** Pinch, drag, double-tap and wheel zoom on the whole tree (viewBox, so names stay sharp). */
    api.zoom = (function () {
      var vb = { x: 0, y: 0, w: W, h: H }, on = false, ptrs = {}, moved = false, lastTap = 0, listeners = [];
      function clamp(v) {
        v.w = Math.max(W / 6, Math.min(W, v.w)); v.h = v.w * H / W;
        v.x = Math.max(0, Math.min(W - v.w, v.x)); v.y = Math.max(0, Math.min(H - v.h, v.y));
        return v;
      }
      function set(v) { vb = clamp(v); svg.setAttribute('viewBox', vb.x.toFixed(2) + ' ' + vb.y.toFixed(2) + ' ' + vb.w.toFixed(2) + ' ' + vb.h.toFixed(2)); listeners.forEach(function (f) { f(vb.w < W - 0.5); }); }
      function toSvg(cx, cy) { var p = svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(svg.getScreenCTM().inverse()); }
      function at(p, factor) { var nw = vb.w / factor; return { x: p.x - (p.x - vb.x) * (nw / vb.w), y: p.y - (p.y - vb.y) * (nw / vb.w), w: nw }; }
      function glide(to) {
        var from = { x: vb.x, y: vb.y, w: vb.w }; to = clamp({ x: to.x, y: to.y, w: to.w });
        tween(260, function (k) { var e = 1 - Math.pow(1 - k, 3); set({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e }); });
      }
      function centre() { return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }; }
      function pts() { return Object.keys(ptrs).map(function (k) { return ptrs[k]; }); }
      function down(e) { if (!on) { return; } ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }; moved = false; try { svg.setPointerCapture(e.pointerId); } catch (x) {} }
      function move(e) {
        if (!on || !ptrs[e.pointerId]) { return; }
        var before = pts(), prev = ptrs[e.pointerId];
        ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y) > 1) { moved = true; }
        var now = pts();
        if (now.length >= 2) {
          var d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y);
          if (d0 > 0) { var mid = toSvg((now[0].x + now[1].x) / 2, (now[0].y + now[1].y) / 2); set(at(mid, d1 / d0)); }
        } else if (vb.w < W) {
          var k = vb.w / svg.getBoundingClientRect().width;
          set({ x: vb.x - (e.clientX - prev.x) * k, y: vb.y - (e.clientY - prev.y) * k, w: vb.w });
        }
      }
      function up(e) {
        if (!ptrs[e.pointerId]) { return; }
        delete ptrs[e.pointerId];
        if (!moved && !pts().length) {
          var now = Date.now();
          if (now - lastTap < 320) { lastTap = 0; if (vb.w < W - 1) { glide({ x: 0, y: 0, w: W }); } else { glide(at(toSvg(e.clientX, e.clientY), 2.6)); } }
          else { lastTap = now; }
        }
      }
      svg.addEventListener('pointerdown', down); svg.addEventListener('pointermove', move);
      svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
      svg.addEventListener('click', function (e) { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
      svg.addEventListener('wheel', function (e) { if (!on) { return; } e.preventDefault(); set(at(toSvg(e.clientX, e.clientY), Math.exp(-e.deltaY * 0.002))); }, { passive: false });
      return {
        enable: function () { on = true; svg.classList.add('xzoomable'); },
        zoomIn: function () { glide(at(centre(), 1.8)); },
        zoomOut: function () { glide(at(centre(), 1 / 1.8)); },
        reset: function () { glide({ x: 0, y: 0, w: W }); },
        onChange: function (f) { listeners.push(f); }
      };
    })();
    if (opts.lit) { api.lightAll(0); api.star(true); }
    if (opts.decorated) { api.decorateAll(); }
    return api;
  }

  function bump(node, cls) {
    node.classList.remove(cls); void node.getBoundingClientRect(); node.classList.add(cls);
    setTimeout(function () { node.classList.remove(cls); }, 700);
  }

  function tween(ms, step, done) {
    var t0 = null, reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { step(1, 1); if (done) { done(); } return; }
    requestAnimationFrame(function f(ts) {
      if (t0 === null) { t0 = ts; }
      var t = Math.min(1, (ts - t0) / ms); step(t, t);
      if (t < 1) { requestAnimationFrame(f); } else if (done) { done(); }
    });
  }

  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function bounce(t) { var n = 7.5625, d = 2.75; if (t < 1 / d) { return n * t * t; } if (t < 2 / d) { return n * (t -= 1.5 / d) * t + .75; } if (t < 2.5 / d) { return n * (t -= 2.25 / d) * t + .9375; } return n * (t -= 2.625 / d) * t + .984375; }

  function fly(g, from, to, ms, kind, done) {
    var t0 = null, reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { g.setAttribute('transform', 'translate(' + to[0] + ' ' + to[1] + ')'); if (done) { done(); } return; }
    function step(ts) {
      if (t0 === null) { t0 = ts; }
      var t = Math.min(1, (ts - t0) / ms), x, y, s = 1, rot = 0;
      if (kind === 'drop') {
        var e = bounce(t); x = from[0] + (to[0] - from[0]) * ease(t); y = from[1] + (to[1] - from[1]) * e;
        rot = Math.sin(t * 12) * 18 * (1 - t);
      } else {
        var k = ease(t); x = from[0] + (to[0] - from[0]) * k;
        y = from[1] + (to[1] - from[1]) * k - Math.sin(Math.PI * k) * 120; s = 1.9 - 0.9 * k;
        rot = Math.sin(t * 9) * 10 * (1 - t);
      }
      g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + rot.toFixed(1) + ') scale(' + s.toFixed(3) + ')');
      if (t < 1) { requestAnimationFrame(step); } else if (done) { done(); }
    }
    requestAnimationFrame(step);
  }

  function sparkle(fx, x, y) {
    var colors = ['#fff3b0', '#ffd23f', '#ffffff', '#4dd4ac', '#ff6fae'];
    for (var i = 0; i < 14; i++) {
      (function (i) {
        var a = (i / 14) * Math.PI * 2 + Math.random() * .4, d = 22 + Math.random() * 26;
        var c = el('circle', { cx: x, cy: y, r: 2 + Math.random() * 2, fill: colors[i % colors.length] }, fx);
        var t0 = null;
        function step(ts) {
          if (t0 === null) { t0 = ts; }
          var t = Math.min(1, (ts - t0) / 700), k = 1 - Math.pow(1 - t, 3);
          c.setAttribute('cx', x + Math.cos(a) * d * k); c.setAttribute('cy', y + Math.sin(a) * d * k + t * t * 10);
          c.setAttribute('opacity', 1 - t);
          if (t < 1) { requestAnimationFrame(step); } else { c.remove(); }
        }
        requestAnimationFrame(step);
      })(i);
    }
  }

  root.ArchaTree = { create: create, DECOS: DECOS, tierY: tierY, W: W, H: H, SKINS: SKINS };
})(window);
