// The milestone moment on archa.site (3,000,000 as of 6 Dec). The whole screen goes dark, about a hundred thousand lights fly in from every
// side and build one giant tree while the counter runs up; then the star ignites (a flash, a wave of light down the
// tree, the number in gold) and fireworks go off across the page. The tree turns with the mouse.
// Plain WebGL, points only, no library. If the device can't do it, ArchaBig.ok() says so and the page keeps its usual tree.
(function (root) {
  'use strict';
  var TAU = Math.PI * 2;
  var CAM = 'uniform float uT, uIg, uA, uDist, uF, uAsp, uPx, uY;\n';
  var VS_TREE = 'attribute vec3 aTo; attribute vec3 aFrom; attribute vec3 aCol; attribute vec4 aM;\n' + CAM +
    'varying vec3 vCol; varying float vA;\n' +
    'void main() {\n' +
    '  float kind = aM.w;\n' +
    '  float e = clamp((uT - aM.y) / 1.7, 0.0, 1.0); e = 1.0 - pow(1.0 - e, 3.0);\n' +
    '  float sw = (1.0 - e) * (2.4 + aM.z * 1.6 + uT * 0.45); float cs = cos(sw), sn = sin(sw);\n' + // waits in a slow galaxy, then spirals in around the trunk
    '  vec3 f = vec3(cs * aFrom.x + sn * aFrom.z, aFrom.y, -sn * aFrom.x + cs * aFrom.z);\n' +
    '  vec3 p = mix(f, aTo, e);\n' +
    '  float tw = 0.70 + 0.30 * sin(uT * (2.0 + aM.z * 4.0) + aM.z * 60.0);\n' +
    '  float b = kind < 0.5 ? 0.9 : tw;\n' +
    '  if (kind > 2.5 && kind < 3.5) { b = uIg > 0.0 ? (1.2 + 2.0 * exp(-uIg * 1.3)) * tw : 0.0; }\n' + // the star is dark until it ignites
    '  if (uIg > 0.0 && kind < 4.5) { float wy = 1.1 - uIg * 2.4; b += 2.4 * exp(-pow((aTo.y - wy) / 0.17, 2.0)); b *= 1.0 + 0.4 * min(1.0, uIg); }\n' +
    '  float a = uA; if (kind > 4.5) { p = aTo; e = 1.0; a = uA * 0.3; b = tw; }\n' + // the sky: in place from the start, turning slowly
    '  float c = cos(a), s = sin(a);\n' +
    '  vec3 q = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); q.z += uDist;\n' +
    '  vA = (kind < 0.5 ? mix(2.2, 1.0, e) : mix(0.75, 1.0, e)) * b; vCol = aCol;\n' +
    '  if (q.z < 0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; }\n' +
    '  else { gl_Position = vec4(q.x * uF / uAsp, q.y * uF + uY * q.z, 0.0, q.z); gl_PointSize = max(1.0, aM.x * (1.0 + 0.5 * (1.0 - e)) * uPx / q.z); }\n' +
    '}';
  var VS_FX = 'attribute vec3 aO; attribute vec3 aV; attribute vec3 aCol; attribute vec2 aB;\n' + CAM +
    'varying vec3 vCol; varying float vA;\n' +
    'void main() {\n' +
    '  float age = uT - aB.x; vCol = aCol; vA = 0.0; gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n' +
    '  if (age >= 0.0 && age < aB.y) {\n' +
    '    float k = 1.7; vec3 p = aO + aV * (1.0 - exp(-k * age)) / k + vec3(0.0, -0.32 * age * age, 0.0);\n' +
    '    float l = age / aB.y; vA = pow(1.0 - l, 1.15) * (0.7 + 0.3 * sin(age * 38.0 + aV.x * 90.0)) * 2.6;\n' +
    '    float c = cos(uA * 0.3), s = sin(uA * 0.3);\n' +
    '    vec3 q = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); q.z += uDist;\n' +
    '    if (q.z > 0.3) { gl_Position = vec4(q.x * uF / uAsp, q.y * uF + uY * q.z, 0.0, q.z); gl_PointSize = max(1.0, (aB.y < 0.6 ? 46.0 * (1.0 - l) : 3.6 + 5.4 * (1.0 - l)) * uPx / q.z); }\n' +
    '  }\n' +
    '}';
  var FS = 'precision mediump float; varying vec3 vCol; varying float vA;\n' +
    'void main() { float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vCol * a * a * vA, 1.0); }';

  var BULBS = [[1, .30, .30], [1, .79, .24], [.30, .83, .67], [.30, .70, 1], [1, .54, .24], [1, .44, .68], [1, 1, 1]];
  var Y0 = -0.86, Y1 = 1.0, R = 0.8;
  function rad(y) { var u = Math.min(1, Math.max(0, (y - Y0) / (Y1 - Y0))), f = (u * 6) % 1; return R * (1 - u) * (0.78 + 0.28 * (1 - f)) + 0.012; }

  /** Every point of the picture: where it ends up, where it flies in from, its colour, and [size, delay, seed, kind]. */
  function build(n) {
    var to = new Float32Array(n * 3), from = new Float32Array(n * 3), col = new Float32Array(n * 3), m = new Float32Array(n * 4), i = 0;
    function put(x, y, z, c, k, size, kind, delay) {
      if (i >= n) { return; }
      var a = Math.random() * TAU, h = Math.random() * 2 - 1, rr = 2.3 + Math.random() * 3.4, s = Math.sqrt(1 - h * h);
      to[i * 3] = x; to[i * 3 + 1] = y; to[i * 3 + 2] = z;
      from[i * 3] = Math.cos(a) * s * rr; from[i * 3 + 1] = h * rr * 0.55 + 0.2; from[i * 3 + 2] = Math.sin(a) * s * rr;
      col[i * 3] = c[0] * k; col[i * 3 + 1] = c[1] * k; col[i * 3 + 2] = c[2] * k;
      m[i * 4] = size; m[i * 4 + 1] = delay; m[i * 4 + 2] = Math.random(); m[i * 4 + 3] = kind; i++;
    }
    var late = function (y) { return 0.3 + 3.3 * (y - Y0) / (Y1 - Y0) + Math.random() * 0.5; }; // the tree builds from the ground up
    var j, y, u, r, a, c;
    // the sky
    for (j = 0; j < Math.max(500, n * 0.012); j++) { a = Math.random() * TAU; u = Math.random() * 1.4 - 0.4; r = 9 + Math.random() * 5; var s2 = Math.sqrt(Math.max(0, 1 - u * u * 0.5)); put(Math.cos(a) * s2 * r, u * r * 0.7, Math.sin(a) * s2 * r, [.8, .88, 1], 0.5 + Math.random() * 0.5, 4 + Math.random() * 9, 5, 0); }
    // the star on top: two crossed five-point stars, so it reads as a star from every side
    var nStar = Math.floor(n * 0.03);
    for (j = 0; j < nStar; j++) {
      var seg = Math.floor(Math.random() * 10), t1 = Math.random(), k2 = Math.pow(Math.random(), 0.6);
      var a1 = seg / 10 * TAU + Math.PI / 2, a2 = (seg + 1) / 10 * TAU + Math.PI / 2, r1 = seg % 2 ? 0.062 : 0.15, r2 = seg % 2 ? 0.15 : 0.062;
      var sx = (Math.cos(a1) * r1 * (1 - t1) + Math.cos(a2) * r2 * t1) * k2, sy = (Math.sin(a1) * r1 * (1 - t1) + Math.sin(a2) * r2 * t1) * k2;
      if (j % 2) { put(sx, 1.12 + sy, 0, [1, .88, .45], 0.9, 3.2 + Math.random() * 2.5, 3, 4.2 + Math.random() * 0.5); } else { put(0, 1.12 + sy, sx, [1, .88, .45], 0.9, 3.2 + Math.random() * 2.5, 3, 4.2 + Math.random() * 0.5); }
    }
    for (j = 0; j < 8; j++) { put(0, 1.12, 0, [1, .8, .35], 0.22, 60 + j * 14, 3, 4.6); } // its halo
    // the ground: a trunk and a disc of snow
    var nGr = Math.floor(n * 0.07);
    for (j = 0; j < nGr; j++) {
      if (j % 6 === 0) { a = Math.random() * TAU; r = 0.07 * Math.sqrt(Math.random()); put(Math.cos(a) * r, -1.02 + Math.random() * 0.18, Math.sin(a) * r, [.75, .5, .25], 0.2, 2.6, 4, Math.random() * 0.5); }
      else { a = Math.random() * TAU; r = 1.35 * Math.sqrt(Math.random()); put(Math.cos(a) * r, -1.02 + Math.random() * 0.012, Math.sin(a) * r, [.6, .75, 1], 0.16 + 0.3 * (1 - r / 1.35), 2.2 + Math.random() * 1.5, 4, Math.random() * 0.7); }
    }
    // ornaments: small bright balls sitting on the branches
    var nOrn = Math.floor(n * 0.07), ORN = 80, per = Math.floor(nOrn / ORN);
    for (var o = 0; o < ORN; o++) {
      u = 1 - Math.sqrt(Math.random()) * 0.93; y = Y0 + 0.03 + u * (Y1 - Y0 - 0.12); a = Math.random() * TAU; r = rad(y) * 0.97; c = BULBS[o % 6];
      var ox = Math.cos(a) * r, oz = Math.sin(a) * r, or = 0.028 + Math.random() * 0.02, d0 = late(y);
      for (j = 0; j < per; j++) { var ta = Math.random() * TAU, th = Math.random() * 2 - 1, ts = Math.sqrt(1 - th * th); put(ox + Math.cos(ta) * ts * or, y + th * or, oz + Math.sin(ta) * ts * or, c, 0.55, 2.6, 2, d0 + Math.random() * 0.15); }
    }
    // the garlands: four strings of bulbs wound up the tree
    var nGar = Math.floor(n * 0.24), BULB = 230;
    for (j = 0; j < nGar; j++) {
      var str = j % 4, bi = Math.floor(Math.random() * BULB); u = (bi + 0.5) / BULB; y = Y0 + 0.02 + u * (Y1 - Y0 - 0.07); a = str / 4 * TAU + u * TAU * 6.5; r = rad(y) * 1.03;
      c = BULBS[(bi * 7 + str) % 6];
      put(Math.cos(a) * r + (Math.random() - .5) * 0.014, y - 0.012 * Math.sin(a * 5) + (Math.random() - .5) * 0.014, Math.sin(a) * r + (Math.random() - .5) * 0.014, c, 0.8, 2.8 + Math.random() * 1.6, 1, late(y));
    }
    // the needles: everything that is left, thicker towards the outside of each tier
    var GREEN = [[.10, .62, .30], [.16, .80, .45], [.05, .45, .22], [.30, .85, .55]];
    while (i < n) {
      u = 1 - Math.sqrt(Math.random()); y = Y0 + u * (Y1 - Y0); a = Math.random() * TAU; var edge = Math.pow(Math.random(), 0.3); r = rad(y) * edge;
      put(Math.cos(a) * r, y, Math.sin(a) * r, GREEN[i % 4], 0.10 + 0.22 * edge * edge, 2.2 + Math.random() * 1.4, 0, late(y));
    }
    return { to: to, from: from, col: col, m: m };
  }

  function program(gl, vs, fs) {
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(s) || 'shader'); } return s; }
    var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { throw new Error(gl.getProgramInfoLog(p) || 'link'); }
    return p;
  }

  // ── sound: made on the spot, and only if the visitor has already touched the page (browsers allow nothing before that) ──
  var actx = null;
  function unlock() { try { if (!actx) { var C = root.AudioContext || root.webkitAudioContext; if (C) { actx = new C(); } } if (actx && actx.state === 'suspended') { actx.resume(); } } catch (e) {} }
  function noise(dur) { var b = actx.createBuffer(1, Math.floor(actx.sampleRate * dur), actx.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; } var s = actx.createBufferSource(); s.buffer = b; return s; }
  function snd(kind) {
    try {
      if (!actx || actx.state !== 'running') { return; }
      var t = actx.currentTime, g = actx.createGain(), f, o, s; g.connect(actx.destination);
      if (kind === 'rise') { s = noise(6); f = actx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(2600, t + 5.8); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 5.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 6); s.connect(f); f.connect(g); s.start(t); }
      else if (kind === 'boom') {
        o = actx.createOscillator(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.9); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(g); o.start(t); o.stop(t + 1.2);
        [1047, 1319, 1568, 2093, 2637].forEach(function (hz, i) { var oo = actx.createOscillator(), gg = actx.createGain(); oo.frequency.value = hz; gg.gain.setValueAtTime(0.0001, t + i * 0.07); gg.gain.exponentialRampToValueAtTime(0.09, t + i * 0.07 + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 1.8); oo.connect(gg); gg.connect(actx.destination); oo.start(t + i * 0.07); oo.stop(t + i * 0.07 + 1.9); });
      } else { s = noise(0.5); f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400 + Math.random() * 1600; g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45); s.connect(f); f.connect(g); s.start(t); }
    } catch (e) {}
  }

  var CSS = '.big2{position:fixed;inset:0;z-index:1000;background:#040a17;opacity:0;transition:opacity .7s ease;overflow:hidden;font-family:Nunito,system-ui,sans-serif;color:#fff;touch-action:none}' +
    '.big2.in{opacity:1}.big2.out{opacity:0;pointer-events:none}.big2 canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.big2 .vg{position:absolute;inset:0;background:radial-gradient(90% 75% at 50% 55%,rgba(20,50,110,.28) 0%,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%);pointer-events:none}' +
    '.big2 .top{display:block;position:absolute;left:0;right:0;top:max(4vh,18px);text-align:center;pointer-events:none}' +
    '.big2 .num{font-weight:900;font-size:clamp(52px,min(12vw,15vh),150px);line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:rgba(255,255,255,.82);text-shadow:0 0 30px rgba(120,170,255,.35)}' +
    '.big2 .num.gold{color:#ffc93c;background:linear-gradient(180deg,#fff3b0 0%,#ffd23f 40%,#f08c00 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;text-shadow:none;filter:drop-shadow(0 0 28px rgba(255,190,60,.75)) drop-shadow(0 5px 0 rgba(150,80,0,.6));animation:b2pop .9s cubic-bezier(.2,1.6,.3,1) both}' +
    '.big2 .sub{margin-top:1.4vh;font-weight:800;font-size:clamp(16px,2.3vw,30px);opacity:0;transform:translateY(12px);transition:opacity .7s ease,transform .7s ease}.big2 .sub.on{opacity:1;transform:none}' +
    '.big2 .flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}.big2 .flash.go{animation:b2flash .9s ease-out both}' +
    '.big2.shake .in2{animation:b2shake .55s ease both}.big2 .in2{position:absolute;inset:0}' +
    '.big2 .btns{position:absolute;left:0;right:0;bottom:max(5vh,22px);display:flex;gap:12px;justify-content:center;flex-wrap:wrap;opacity:0;transform:translateY(14px);transition:opacity .6s ease,transform .6s ease;pointer-events:none}.big2 .btns.on{opacity:1;transform:none;pointer-events:auto}' +
    '.big2 button,.big2 a.b{font:inherit;font-weight:900;font-size:17px;border:0;border-radius:999px;padding:13px 24px;cursor:pointer;text-decoration:none;color:#fff;background:rgba(255,255,255,.14);backdrop-filter:blur(8px)}' +
    '.big2 a.b.go{color:#3a2400;background:linear-gradient(180deg,#ffd85a,#f5a623);box-shadow:0 5px 0 #c47f0a}' +
    '.big2 .x{position:absolute;top:max(2vh,12px);right:14px;width:44px;height:44px;padding:0;font-size:22px;line-height:44px;opacity:.75}' +
    '@keyframes b2pop{0%{transform:scale(2.6);opacity:0;filter:blur(14px)}55%{opacity:1}100%{transform:scale(1)}}' +
    '@keyframes b2flash{0%{opacity:.95}100%{opacity:0}}' +
    '@keyframes b2shake{0%,100%{transform:none}15%{transform:translate(-10px,6px)}30%{transform:translate(9px,-7px)}45%{transform:translate(-7px,-4px)}60%{transform:translate(6px,5px)}80%{transform:translate(-3px,2px)}}';

  // asked often (every time the page redraws its number), answered once: each probe is a real WebGL context,
  // and a browser that has handed out too many takes the oldest one back, which was the page's own tree
  var can = null;
  function ok() {
    if (can != null) { return can; }
    try {
      if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) { return (can = false); }
      var c = document.createElement('canvas'), g = c.getContext('webgl') || c.getContext('experimental-webgl');
      can = !!g;
      try { var x = g && g.getExtension('WEBGL_lose_context'); if (x) { x.loseContext(); } } catch (e) {}
    } catch (e) { can = false; }
    return can;
  }

  var playing = null;
  /** o: { n, fmt(n), done, again, play, playHref, points, onClose } */
  function play(o) {
    if (playing) { return playing; }
    o = o || {};
    var N = o.n || 3000000, fmt = o.fmt || function (x) { return String(Math.floor(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
    if (!document.getElementById('big2css')) { var st = document.createElement('style'); st.id = 'big2css'; st.textContent = CSS; document.head.appendChild(st); }
    var el = document.createElement('div'); el.className = 'big2';
    el.innerHTML = '<div class="in2"><canvas></canvas><div class="vg"></div><div class="top"><div class="num">0</div><div class="sub"></div></div></div><div class="flash"></div>' +
      '<div class="btns"><button class="again"></button><a class="b go"></a></div><button class="x" aria-label="close">×</button>';
    var $ = function (s) { return el.querySelector(s); }, cv = $('canvas'), num = $('.num'), sub = $('.sub'), btns = $('.btns');
    sub.textContent = o.done || ''; $('.again').textContent = '▶ ' + (o.again || 'Again'); $('a.go').textContent = o.play || 'Play'; $('a.go').href = o.playHref || '/play';
    var gl = null, alive = true, raf = 0;
    function close(restart) {
      if (!alive) { return; } alive = false; playing = null;
      cancelAnimationFrame(raf); root.removeEventListener('resize', size); root.removeEventListener('pointermove', move);
      el.classList.add('out');
      setTimeout(function () { try { var x = gl && gl.getExtension('WEBGL_lose_context'); if (x) { x.loseContext(); } } catch (e) {} el.remove(); if (restart) { play(o); } else if (o.onClose) { o.onClose(); } }, restart ? 350 : 750);
    }
    try {
      gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' }) || cv.getContext('experimental-webgl', { alpha: false });
      if (!gl) { throw new Error('no webgl'); }
      var small = Math.min(root.innerWidth, root.innerHeight) < 700 || (navigator.hardwareConcurrency || 8) <= 4;
      var NT = o.points || (small ? 42000 : 110000), NF = small ? 9000 : 24000, PER = small ? 300 : 700;
      var data = build(NT), pT = program(gl, VS_TREE, FS), pF = program(gl, VS_FX, FS);
      var buf = function (arr, dyn) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return b; };
      var bTo = buf(data.to), bFrom = buf(data.from), bCol = buf(data.col), bM = buf(data.m);
      var FXW = 11, fx = new Float32Array(NF * FXW), bFx, fxAt = 0;
      for (var z = 0; z < NF; z++) { fx[z * FXW + 9] = -100; fx[z * FXW + 10] = 0; }
      bFx = buf(fx, true);
      var loc = function (p, names) { var m = {}; names.forEach(function (n) { m[n] = n[0] === 'a' ? gl.getAttribLocation(p, n) : gl.getUniformLocation(p, n); }); return m; };
      var UN = ['uT', 'uIg', 'uA', 'uDist', 'uF', 'uAsp', 'uPx', 'uY'];
      var lT = loc(pT, ['aTo', 'aFrom', 'aCol', 'aM'].concat(UN)), lF = loc(pF, ['aO', 'aV', 'aCol', 'aB'].concat(UN));
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0.016, 0.039, 0.09, 1);
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); close(); });
    } catch (e) { el.remove(); playing = null; if (o.onClose) { o.onClose(); } return null; }

    var W = 1, H = 1, dpr = 1, ptr = 0, ptrTo = 0;
    function size() { dpr = Math.min(small ? 1.5 : 2, root.devicePixelRatio || 1); W = Math.max(1, Math.floor(el.clientWidth * dpr)); H = Math.max(1, Math.floor(el.clientHeight * dpr)); cv.width = W; cv.height = H; gl.viewport(0, 0, W, H); }
    function move(e) { ptrTo = ((e.clientX / Math.max(1, root.innerWidth)) - 0.5) * 1.6; }
    /** One firework: a shell of sparks from one point, in one or two colours. ring: a flat ring instead (the star's shock wave). */
    function burst(x, y, zz, speed, ring, t) {
      var c1 = ring ? [1, .95, .8] : BULBS[Math.floor(Math.random() * 6)], c2 = Math.random() < 0.4 ? BULBS[Math.floor(Math.random() * 7)] : c1, n = ring ? PER * 2 : PER, first = fxAt;
      for (var j = 0; j < n; j++) {
        var k = fxAt * FXW, a = Math.random() * TAU, h = Math.random() * 2 - 1, s = Math.sqrt(1 - h * h), v = speed * (Math.random() < 0.8 ? 0.9 + Math.random() * 0.1 : 0.3 + Math.random() * 0.6), c = j % 3 ? c1 : c2;
        fx[k] = x; fx[k + 1] = y; fx[k + 2] = zz;
        if (ring) { fx[k + 3] = Math.cos(a) * v; fx[k + 4] = (Math.random() - .5) * 0.1 + 0.45; fx[k + 5] = Math.sin(a) * v; } else { fx[k + 3] = Math.cos(a) * s * v; fx[k + 4] = h * v + 0.25; fx[k + 5] = Math.sin(a) * s * v; }
        fx[k + 6] = c[0]; fx[k + 7] = c[1]; fx[k + 8] = c[2]; fx[k + 9] = t; fx[k + 10] = ring ? 1.4 : 1.7 + Math.random() * 1.0;
        if (j < 5) { fx[k + 3] = fx[k + 4] = fx[k + 5] = 0; fx[k + 6] = fx[k + 7] = fx[k + 8] = 0.5; fx[k + 10] = 0.45; } // the white heart of the burst
        fxAt = (fxAt + 1) % NF;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, bFx);
      if (fxAt > first) { gl.bufferSubData(gl.ARRAY_BUFFER, first * FXW * 4, fx.subarray(first * FXW, fxAt * FXW)); } else { gl.bufferData(gl.ARRAY_BUFFER, fx, gl.DYNAMIC_DRAW); }
    }

    var IG = 6.3, t0 = 0, ignited = false, nextBurst = 0, shownNum = -1, shownAt = { sub: false, btns: false }, opened = Date.now();
    function frame(ts) {
      if (!alive) { return; }
      raf = requestAnimationFrame(frame);
      if (!t0) { t0 = ts; }
      var t = (ts - t0) / 1000, asp = W / H, F = 1 / Math.tan(20 * Math.PI / 180);
      var dist = Math.max(4.9, 2.75 / asp), push = 1 + 0.32 * Math.pow(Math.max(0, 1 - t / 5.5), 2), ig = ignited ? t - IG : 0;
      dist = dist * push * (ignited ? 1 - 0.05 * Math.exp(-ig * 3) : 1);
      ptr += (ptrTo - ptr) * 0.06;
      var ang = t * 0.2 + ptr;
      // the counter runs up with the lights; the last step is the ignition's
      if (!ignited) { var k = Math.min(1, t / (IG - 0.4)), v = Math.min(N - 1, Math.floor(N * (k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2))); if (v !== shownNum) { shownNum = v; num.textContent = fmt(v); } }
      if (!ignited && t >= IG) {
        ignited = true; num.textContent = fmt(N); num.classList.add('gold'); el.classList.add('shake'); $('.flash').classList.add('go'); snd('boom');
        burst(0, 1.12, 0, 2.6, true, t); nextBurst = t + 0.12;
      }
      if (ignited && t >= nextBurst) {
        var wide = Math.min(2.6, 1.0 * asp + 0.9), far = ig < 7;
        burst((Math.random() * 2 - 1) * wide, 0.25 + Math.random() * 1.2, -0.6 + Math.random() * 1.6, 1.3 + Math.random() * 1.1, false, t); snd('pop');
        nextBurst = t + (ig < 1.2 ? 0.16 : far ? 0.3 + Math.random() * 0.35 : 0.9 + Math.random() * 0.8);
      }
      if (ignited && !shownAt.sub && ig > 1.1) { shownAt.sub = true; sub.classList.add('on'); }
      if (ignited && !shownAt.btns && ig > 3.4) { shownAt.btns = true; btns.classList.add('on'); }
      if (Date.now() - opened > 75000) { return close(); }

      gl.clear(gl.COLOR_BUFFER_BIT);
      var set = function (l) { gl.uniform1f(l.uT, t); gl.uniform1f(l.uIg, ig); gl.uniform1f(l.uA, ang); gl.uniform1f(l.uDist, dist); gl.uniform1f(l.uF, F); gl.uniform1f(l.uAsp, asp); gl.uniform1f(l.uPx, H * 0.0074); gl.uniform1f(l.uY, asp < 1 ? -0.2 : -0.33); };
      var attr = function (b, l, n, stride, off) { if (l < 0) { return; } gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride || 0, off || 0); };
      gl.useProgram(pT); set(lT); attr(bTo, lT.aTo, 3); attr(bFrom, lT.aFrom, 3); attr(bCol, lT.aCol, 3); attr(bM, lT.aM, 4);
      gl.drawArrays(gl.POINTS, 0, NT);
      if (ignited) {
        gl.useProgram(pF); set(lF); attr(bFx, lF.aO, 3, FXW * 4, 0); attr(bFx, lF.aV, 3, FXW * 4, 12); attr(bFx, lF.aCol, 3, FXW * 4, 24); attr(bFx, lF.aB, 2, FXW * 4, 36);
        gl.drawArrays(gl.POINTS, 0, NF);
      }
    }
    document.body.appendChild(el);
    size(); root.addEventListener('resize', size); root.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', unlock);
    $('.x').onclick = function () { close(); }; $('.again').onclick = function () { unlock(); close(true); };
    requestAnimationFrame(function () { el.classList.add('in'); });
    snd('rise');
    raf = requestAnimationFrame(frame);
    playing = { close: close, el: el };
    return playing;
  }

  root.ArchaBig = { ok: ok, play: play, unlock: unlock };
})(window);
