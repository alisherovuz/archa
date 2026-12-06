// The three-million moment ("every bauble is a player"). One gold bauble on a branch; the camera pulls back through the
// powers of ten (1, 10, 100 ... 1 000 000 baubles: a tree, a forest, more forests); the forest spins up into a galaxy;
// the galaxy falls together into the number itself, written in baubles, and goes gold with a boom and fireworks.
// Same calls as public/big.js (ok, unlock, play), so a page can use either. Plain ES5 on purpose: old Android WebViews.
(function (root) {
  'use strict';

  var VS = [
    'precision highp float;',
    'attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec3 aCol;',
    'uniform mat4 uVP; uniform float uT, uAB, uBC, uGold, uScale, uMaxPt, uSwirl, uHero, uDsz;',
    'varying vec3 vCol; varying float vKind; varying float vA; varying float vSz;',
    'void main() {',
    '  float seed = aA.w, size = aB.w, kind = aC.w;',
    '  float k1 = smoothstep(seed * 0.45, seed * 0.45 + 0.55, uAB);',
    '  float k2 = smoothstep(seed * 0.4, seed * 0.4 + 0.6, uBC);',
    '  vec3 b = aB.xyz; float r = length(b.xz); float an = uSwirl * 2.6 / (0.7 + r * 0.16);',
    '  float cs = cos(an), sn = sin(an); b.xz = vec2(cs * b.x - sn * b.z, sn * b.x + cs * b.z);',
    '  vec3 p = mix(aA.xyz, b, k1);',
    '  vec3 c = aC.xyz; c.y += sin(uT * 1.6 + seed * 40.0) * 0.05 * uGold;',
    '  float arc = sin(k2 * 3.14159);', // on the way to the number each bauble swings out of the plane, so it reads as flying
    '  p = mix(p, c, k2) + vec3(0.0, (seed - 0.5) * 7.0, (fract(seed * 7.31) - 0.5) * 10.0) * arc;',
    '  vec4 q = uVP * vec4(p, 1.0); gl_Position = q;',
    '  float sz = kind > 2.5 ? size * (1.0 + 0.22 * sin(uT * 5.0) * uHero) : size;',
    '  sz = mix(sz, uDsz * (0.75 + 0.5 * fract(seed * 5.13)), k2);',
    '  float px = sz * uScale / max(q.w, 0.001);',
    '  vA = clamp(px / 1.6, 0.15, 1.0); vSz = px;',
    '  gl_PointSize = clamp(px, 1.6, uMaxPt);',
    '  vec3 col = aCol;',
    '  vec3 sky = mix(vec3(0.55, 0.72, 1.0), vec3(1.0, 0.72, 0.95), fract(seed * 3.37));',
    '  col = mix(col, sky, k1 * (kind > 0.5 && kind < 1.5 ? 0.85 : 0.25));',
    '  vec3 gold = mix(vec3(1.0, 0.72, 0.2), vec3(1.0, 0.93, 0.62), fract(seed * 13.7));',
    '  col = mix(col, gold, uGold * (kind < 0.5 ? 0.7 : 0.96));',
    '  col *= (0.84 + 0.2 * sin(uT * 3.0 + seed * 61.0)) * (1.0 + 0.35 * uGold) * (kind > 2.5 ? 1.0 + 0.5 * uHero : 1.0);',
    '  vCol = col; vKind = kind;',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying vec3 vCol; varying float vKind; varying float vA; varying float vSz;',
    'void main() {',
    '  vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d); if (r2 > 1.0) { discard; }',
    '  vec3 n = vec3(d.x, -d.y, sqrt(1.0 - r2));',
    '  vec3 L = normalize(vec3(-0.45, 0.55, 0.7));',
    '  float diff = max(dot(n, L), 0.0);',
    '  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 26.0);',
    '  float glossy = (vKind > 0.5 && vKind < 1.5) ? 0.15 : 1.0;', // needles are matte
    '  vec3 shaded = vCol * (0.3 + 0.85 * diff) + vec3(spec) * 0.95 * glossy + vCol * pow(1.0 - n.z, 2.0) * 0.3;',
    '  float s = smoothstep(3.0, 8.0, vSz);', // big: a shiny ball; small: a soft light
    '  vec3 col = mix(vCol * (0.75 + 0.5 * (1.0 - r2)), shaded, s);',
    '  float a = mix(vA * smoothstep(0.0, 0.7, 1.0 - r2), 1.0, s);',
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');

  function program(gl, vs, fs) {
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(s) || 'shader'); } return s; }
    var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { throw new Error(gl.getProgramInfoLog(p) || 'link'); }
    return p;
  }

  // ── a little 3D maths: perspective, a camera looking at a point, and the two multiplied ──
  function persp(fy, asp, nr, fr) { var f = 1 / Math.tan(fy / 2), nf = 1 / (nr - fr); return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (fr + nr) * nf, -1, 0, 0, 2 * fr * nr * nf, 0]; }
  function look(e, t) {
    var zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2], zl = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    var xx = zz, xy = 0, xz = -zx, xl = Math.sqrt(xx * xx + xz * xz) || 1; xx /= xl; xz /= xl; // up is +y
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
  }
  function mul(a, b) { var o = new Array(16); for (var c = 0; c < 4; c++) { for (var r = 0; r < 4; r++) { o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; } } return o; }
  function sstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function mix(a, b, k) { return a + (b - a) * k; }

  var BAUBLE = [[0.92, 0.16, 0.2], [1, 0.76, 0.18], [0.2, 0.55, 1], [1, 0.42, 0.7], [0.95, 0.95, 1], [0.25, 0.85, 0.6], [1, 0.5, 0.15], [0.6, 0.35, 1]];

  // ── every point of the film: in the forest (A), in the galaxy (B), and its place in the number (C) ──
  var TREE_H = 1.6, TREE_R = 0.55, HERO = [0, 0.8, TREE_R * 0.5 + 0.03];
  function build(n, light) {
    var A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4), COL = new Float32Array(n * 3);
    var K = light ? 240 : 380, trees = Math.ceil(n / K), SP = 1.35, G = SP * Math.sqrt(trees) * 0.95, rnd = Math.random;
    for (var i = 0; i < n; i++) {
      var t = Math.floor(i / K), j = i % K, cx = 0, cz = 0, s = 1;
      if (t > 0) { var tr = SP * Math.sqrt(t + 0.6), ta = t * 2.39996; cx = Math.cos(ta) * tr + (rnd() - 0.5) * 0.35; cz = Math.sin(ta) * tr + (rnd() - 0.5) * 0.35; s = 0.8 + rnd() * 0.45; }
      var h = TREE_H * s, R = TREE_R * s, kind, size, col, x, y, z;
      if (j === 0) { kind = 2; size = 0.16 * s; col = [1, 0.85, 0.3]; x = cx; y = h + 0.1 * s; z = cz; }
      else {
        var f = Math.sqrt(rnd()), a = rnd() * 6.2832, needle = j < K * 0.6;
        y = h * (1 - f) + 0.08; var rad = R * f * (needle ? 0.45 + 0.55 * rnd() : 1.0);
        x = cx + Math.cos(a) * rad; z = cz + Math.sin(a) * rad;
        if (needle) { kind = 1; size = 0.03 * s; var g = 0.6 + rnd() * 0.4; col = [0.1 * g, 0.55 * g, 0.28 * g]; }
        else { kind = 0; size = 0.06 * s; col = BAUBLE[Math.floor(rnd() * BAUBLE.length)]; }
      }
      if (t === 0 && j > 0 && z > 0 && Math.abs(x) < 0.34 && Math.abs(y - HERO[1]) < 0.5) { z = -z; } // nothing between the camera and our bauble
      if (i === 1) { kind = 3; size = 0.1; col = [1, 0.82, 0.3]; x = HERO[0]; y = HERO[1]; z = HERO[2]; } // the one we start on
      var seed = rnd();
      A[i * 4] = x; A[i * 4 + 1] = y; A[i * 4 + 2] = z; A[i * 4 + 3] = seed;
      // the galaxy: three arms and a bright core, flat, the same size as the forest
      var gx, gy, gz;
      if (rnd() < 0.16) { var cr = G * 0.13 * Math.pow(rnd(), 0.6), ca = rnd() * 6.2832, cb = Math.acos(2 * rnd() - 1); gx = cr * Math.sin(cb) * Math.cos(ca); gy = cr * Math.cos(cb) * 0.5; gz = cr * Math.sin(cb) * Math.sin(ca); }
      else { var arm = Math.floor(rnd() * 3), rr = G * (0.12 + 0.88 * Math.pow(rnd(), 0.8)), sp = (rnd() + rnd() + rnd() - 1.5) * 0.45 * (1.15 - rr / G), aa = arm * 2.0944 + rr / G * 4.2 + sp; gx = Math.cos(aa) * rr; gz = Math.sin(aa) * rr; gy = (rnd() + rnd() - 1) * 0.5 * (1 - rr / G * 0.7); }
      B[i * 4] = gx; B[i * 4 + 1] = gy; B[i * 4 + 2] = gz; B[i * 4 + 3] = size;
      C[i * 4 + 3] = kind;
      COL[i * 3] = col[0]; COL[i * 3 + 1] = col[1]; COL[i * 3 + 2] = col[2];
    }
    return { A: A, B: B, C: C, COL: COL, G: G };
  }

  // the number, drawn once on a hidden canvas and read back as dots; each bauble takes one dot. World width: W.
  var W = 30;
  function digits(C, n, text) {
    var fs = 220, cv = document.createElement('canvas'), x = cv.getContext('2d'), font = '900 ' + fs + 'px Nunito, system-ui, sans-serif';
    x.font = font; var tw = Math.ceil(x.measureText(text).width), w = tw + 24, h = Math.ceil(fs * 1.2);
    cv.width = w; cv.height = h; x.font = font; x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 12, h / 2);
    var d = x.getImageData(0, 0, w, h).data, pts = [], st = 2;
    for (var py = 0; py < h; py += st) { for (var px = 0; px < w; px += st) { if (d[(py * w + px) * 4 + 3] > 140) { pts.push(px, py); } } }
    var sc = W / tw, m = pts.length / 2;
    if (!m) { return 0.1; }
    for (var i = 0; i < n; i++) {
      var k = Math.floor(Math.random() * m) * 2;
      C[i * 4] = (pts[k] + (Math.random() - 0.5) * st - 12 - tw / 2) * sc;
      C[i * 4 + 1] = -(pts[k + 1] + (Math.random() - 0.5) * st - h / 2) * sc;
      C[i * 4 + 2] = (Math.random() - 0.5) * 0.9;
    }
    return Math.sqrt(m * st * st * sc * sc / n) * 2.1; // a bauble big enough that the number reads solid
  }

  // ── sound: made on the spot, and only after the visitor has touched the page (browsers allow nothing before) ──
  var actx = null;
  function unlock() { try { if (!actx) { var Cx = root.AudioContext || root.webkitAudioContext; if (Cx) { actx = new Cx(); } } if (actx && actx.state === 'suspended') { actx.resume(); } } catch (e) {} }
  function noise(dur) { var b = actx.createBuffer(1, Math.floor(actx.sampleRate * dur), actx.sampleRate), dd = b.getChannelData(0); for (var i = 0; i < dd.length; i++) { dd[i] = Math.random() * 2 - 1; } var s = actx.createBufferSource(); s.buffer = b; return s; }
  var NOTES = [523, 659, 784, 1047, 1319, 1568, 2093];
  function snd(kind, arg) {
    try {
      if (!actx || actx.state !== 'running') { return; }
      var t = actx.currentTime, g = actx.createGain(), f, o, s; g.connect(actx.destination);
      if (kind === 'ping') { // one bell per power of ten, each a step higher
        [1, 2.01].forEach(function (m, i) { var oo = actx.createOscillator(), gg = actx.createGain(); oo.frequency.value = NOTES[arg] * m; gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(i ? 0.03 : 0.14, t + 0.01); gg.gain.exponentialRampToValueAtTime(0.0001, t + 1.4); oo.connect(gg); gg.connect(actx.destination); oo.start(t); oo.stop(t + 1.5); });
      } else if (kind === 'whoosh') { // the long pull-back: wind rising
        s = noise(arg); f = actx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(140, t); f.frequency.exponentialRampToValueAtTime(1800, t + arg);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + arg * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + arg); s.connect(f); f.connect(g); s.start(t);
      } else if (kind === 'warp') { // the galaxy spinning up
        o = actx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(45, t); o.frequency.exponentialRampToValueAtTime(220, t + arg);
        f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(1500, t + arg);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + arg * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + arg + 0.2); o.connect(f); f.connect(g); o.start(t); o.stop(t + arg + 0.3);
      } else if (kind === 'boom') {
        o = actx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(32, t + 1.0); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3); o.connect(g); o.start(t); o.stop(t + 1.4);
        [1047, 1319, 1568, 2093, 2637, 3136].forEach(function (hz, i) { var oo = actx.createOscillator(), gg = actx.createGain(); oo.frequency.value = hz; gg.gain.setValueAtTime(0.0001, t + i * 0.06); gg.gain.exponentialRampToValueAtTime(0.08, t + i * 0.06 + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.06 + 1.6); oo.connect(gg); gg.connect(actx.destination); oo.start(t + i * 0.06); oo.stop(t + i * 0.06 + 1.7); });
      } else { s = noise(0.5); f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400 + Math.random() * 1600; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45); s.connect(f); f.connect(g); s.start(t); }
    } catch (e) {}
  }

  var CSS = '.m3{position:fixed;inset:0;z-index:1000;background:#030814;opacity:0;transition:opacity .7s ease;overflow:hidden;font-family:Nunito,system-ui,sans-serif;color:#fff;touch-action:none}' +
    '.m3.in{opacity:1}.m3.out{opacity:0;pointer-events:none}.m3 canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.m3 .m3-vg{position:absolute;inset:0;background:radial-gradient(90% 75% at 50% 52%,rgba(30,60,140,.22) 0%,rgba(0,0,0,0) 55%,rgba(0,0,0,.6) 100%);pointer-events:none}' +
    '.m3 .m3-halo{position:absolute;left:50%;top:50%;width:70vmin;height:70vmin;margin:-35vmin 0 0 -35vmin;border-radius:50%;background:radial-gradient(circle,rgba(255,200,80,.42) 0%,rgba(255,170,40,.12) 35%,rgba(0,0,0,0) 70%);pointer-events:none;transition:opacity 1.2s ease}.m3 .m3-halo.gone{opacity:0}' +
    '.m3 .m3-glow{position:absolute;left:-10%;right:-10%;top:30%;bottom:30%;background:radial-gradient(50% 50% at 50% 50%,rgba(255,190,60,.32) 0%,rgba(255,150,30,.08) 55%,rgba(0,0,0,0) 75%);opacity:0;transition:opacity 1.4s ease;pointer-events:none}.m3 .m3-glow.on{opacity:1}' +
    '.m3 .m3-top{position:absolute;left:0;right:0;top:max(5vh,20px);text-align:center;pointer-events:none}' +
    '.m3 .m3-num{font-weight:900;font-size:clamp(46px,min(11vw,13vh),130px);line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:#fff;text-shadow:0 0 30px rgba(120,170,255,.45);transition:opacity .6s ease,transform .6s ease}' +
    '.m3 .m3-num.pop{animation:m3pop .45s ease-out}.m3 .m3-num.gone{opacity:0;transform:scale(.7)}' +
    '.m3 .m3-lbl{margin-top:1vh;font-weight:800;font-size:clamp(14px,2vw,22px);color:rgba(255,255,255,.7);transition:opacity .6s ease}.m3 .m3-lbl.gone{opacity:0}' +
    '.m3 .m3-sub{position:absolute;left:0;right:0;top:max(7vh,30px);padding:0 16px;text-align:center;font-weight:900;font-size:clamp(20px,3.2vw,38px);opacity:0;transform:translateY(-12px);transition:opacity .8s ease,transform .8s ease;text-shadow:0 2px 20px rgba(0,0,0,.6);pointer-events:none}.m3 .m3-sub.on{opacity:1;transform:none}' +
    '.m3 .m3-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}.m3 .m3-flash.go{animation:m3flash 1s ease-out both}' +
    '.m3 .m3-in2{position:absolute;inset:0}.m3.shake .m3-in2{animation:m3shake .6s ease both}' +
    '.m3 .m3-btns{position:absolute;left:0;right:0;bottom:max(6vh,24px);display:flex;gap:12px;justify-content:center;flex-wrap:wrap;opacity:0;transform:translateY(14px);transition:opacity .6s ease,transform .6s ease;pointer-events:none}.m3 .m3-btns.on{opacity:1;transform:none;pointer-events:auto}' +
    '.m3 button,.m3 a.b{font:inherit;font-weight:900;font-size:17px;border:0;border-radius:999px;padding:13px 24px;cursor:pointer;text-decoration:none;color:#fff;background:rgba(255,255,255,.14);backdrop-filter:blur(8px)}' +
    '.m3 a.b.m3-go{color:#3a2400;background:linear-gradient(180deg,#ffd85a,#f5a623);box-shadow:0 5px 0 #c47f0a}' +
    '.m3 .m3-x{position:absolute;top:max(2vh,12px);right:14px;width:44px;height:44px;padding:0;font-size:22px;line-height:44px;opacity:.75}' +
    '@keyframes m3pop{0%{transform:scale(1.35);color:#ffe27a}100%{transform:scale(1)}}' +
    '@keyframes m3flash{0%{opacity:.92}100%{opacity:0}}' +
    '@keyframes m3shake{0%,100%{transform:none}12%{transform:translate(-12px,7px)}28%{transform:translate(10px,-8px)}44%{transform:translate(-8px,-5px)}60%{transform:translate(7px,6px)}80%{transform:translate(-3px,2px)}}';

  // asked often, answered once: each probe is a real WebGL context, and a browser that has given out too many takes back
  // the oldest one (which could be the page's own 3D tree)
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

  // the film, in seconds
  var Z0 = 0.9, Z1 = 8.8, G1 = 11.9, N1 = 14.8, BT = 17.2;
  var playing = null;
  /** o: { n, fmt(n), done, again, play, playHref, label, light, onClose } */
  function play(o) {
    if (playing) { return playing; }
    o = o || {};
    var N = o.n || 3000000, fmt = o.fmt || function (x) { return String(Math.floor(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
    if (!document.getElementById('m3css')) { var st = document.createElement('style'); st.id = 'm3css'; st.textContent = CSS; document.head.appendChild(st); }
    var el = document.createElement('div'); el.className = 'm3';
    el.innerHTML = '<div class="m3-in2"><canvas class="m3-gl"></canvas><canvas class="m3-fw"></canvas><div class="m3-halo"></div><div class="m3-glow"></div><div class="m3-vg"></div><div class="m3-top"><div class="m3-num">1</div><div class="m3-lbl"></div></div><div class="m3-sub"></div></div><div class="m3-flash"></div>' +
      '<div class="m3-btns"><button class="m3-again"></button><a class="b m3-go"></a></div><button class="m3-x" aria-label="close">×</button>';
    var $ = function (s) { return el.querySelector(s); }, cv = $('canvas.m3-gl'), fw = $('canvas.m3-fw'), num = $('.m3-num'), lbl = $('.m3-lbl'), sub = $('.m3-sub'), btns = $('.m3-btns');
    lbl.textContent = o.label || ''; sub.textContent = o.done || ''; $('.m3-again').textContent = '▶ ' + (o.again || 'Again'); $('a.m3-go').textContent = o.play || 'Play'; $('a.m3-go').href = o.playHref || '#';
    var gl = null, alive = true, raf = 0, fx = fw.getContext('2d');
    function close(restart) {
      if (!alive) { return; } alive = false; playing = null;
      cancelAnimationFrame(raf); root.removeEventListener('resize', size);
      el.classList.add('out');
      setTimeout(function () { try { var x = gl && gl.getExtension('WEBGL_lose_context'); if (x) { x.loseContext(); } } catch (e) {} el.remove(); if (restart) { play(o); } else if (o.onClose) { o.onClose(); } }, restart ? 350 : 750);
    }
    var light = o.light != null ? o.light : (root.innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4);
    var n = light ? 50000 : 110000, data, prog, U = {}, bufs = {}, maxPt = 256, dsz = 0.1, dpr = Math.min(root.devicePixelRatio || 1, light ? 1.75 : 2);
    try {
      gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' }) || cv.getContext('experimental-webgl', { alpha: false });
      if (!gl) { throw new Error('no webgl'); }
      data = build(n, light);
      dsz = digits(data.C, n, fmt(N));
      prog = program(gl, VS, FS); gl.useProgram(prog);
      [['aA', data.A, 4], ['aB', data.B, 4], ['aC', data.C, 4], ['aCol', data.COL, 3]].forEach(function (a) {
        var b = gl.createBuffer(), loc = gl.getAttribLocation(prog, a[0]); bufs[a[0]] = b; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a[1], gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, a[2], gl.FLOAT, false, 0, 0);
      });
      ['uVP', 'uT', 'uAB', 'uBC', 'uGold', 'uScale', 'uMaxPt', 'uSwirl', 'uHero', 'uDsz'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
      maxPt = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) || [1, 256])[1];
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0.012, 0.03, 0.08, 1);
    } catch (e) { if (o.onClose) { o.onClose(); } return null; }
    document.body.appendChild(el); playing = el;
    requestAnimationFrame(function () { el.classList.add('in'); });
    $('.m3-x').onclick = function () { close(false); };
    $('.m3-again').onclick = function () { unlock(); close(true); };
    $('a.m3-go').onclick = function (e) { if (!o.playHref && e && e.preventDefault) { e.preventDefault(); } close(false); };
    el.addEventListener('pointerdown', unlock, { passive: true });

    var Wpx = 0, Hpx = 0;
    function size() {
      Wpx = Math.floor(root.innerWidth * dpr); Hpx = Math.floor(root.innerHeight * dpr);
      cv.width = Wpx; cv.height = Hpx; fw.width = Wpx; fw.height = Hpx; gl.viewport(0, 0, Wpx, Hpx);
    }
    size(); root.addEventListener('resize', size);

    // fireworks: a flat canvas over the 3D, cheap and bright
    var sparks = [], nextFw = 0;
    function burst(x, y, big) {
      var hues = [[255, 205, 80], [255, 120, 190], [110, 200, 255], [255, 255, 255], [140, 255, 170]], c1 = hues[Math.floor(Math.random() * hues.length)], c2 = hues[Math.floor(Math.random() * hues.length)];
      var k = big ? 240 : 140, sp = (big ? 9.5 : 6.5) * dpr;
      for (var i = 0; i < k; i++) { var a = Math.random() * 6.2832, v = sp * (0.4 + Math.random() * 0.6); sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: i % 2 ? c1 : c2, d: 0.008 + Math.random() * 0.01 }); }
      snd('crack');
    }
    function fireworks(dt) {
      fx.globalCompositeOperation = 'source-over'; fx.clearRect(0, 0, Wpx, Hpx); fx.globalCompositeOperation = 'lighter';
      for (var i = sparks.length - 1; i >= 0; i--) {
        var p = sparks[i]; p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.06 * dpr; p.x += p.vx; p.y += p.vy; p.life -= p.d * dt * 60;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        fx.fillStyle = 'rgba(' + p.c[0] + ',' + p.c[1] + ',' + p.c[2] + ',' + p.life.toFixed(3) + ')';
        fx.beginPath(); fx.arc(p.x, p.y, 2.2 * dpr * (0.5 + p.life), 0, 6.2832); fx.fill();
        fx.fillStyle = 'rgba(' + p.c[0] + ',' + p.c[1] + ',' + p.c[2] + ',' + (p.life * 0.18).toFixed(3) + ')'; fx.beginPath(); fx.arc(p.x, p.y, 6 * dpr * p.life, 0, 6.2832); fx.fill();
      }
    }

    var t0 = 0, last = 0, pow = -1, boomed = false, swirl = 0, FOV = 0.87;
    var G = data.G, dFar = G * 2.4, d0 = 0.6;
    function frame(now) {
      if (!alive) { return; }
      raf = requestAnimationFrame(frame);
      if (!t0) { t0 = now; last = now; snd('ping', 0); }
      var t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000); last = now;
      var asp = Wpx / Math.max(1, Hpx);

      // 1) the pull-back: distance grows by powers, so every second the scene is ten times bigger
      var ez = ease((t - Z0) / (Z1 - Z0)), d = d0 * Math.pow(dFar / d0, ez);
      var tgt = [mix(HERO[0], 0, sstep(0, 0.45, ez)), mix(HERO[1], 0.6, sstep(0, 0.45, ez)), mix(HERO[2], 0, sstep(0, 0.45, ez))];
      var pitch = mix(0.06, 0.95, sstep(0.15, 1, ez)), yaw = mix(0, 0.9, ez);
      // 2) the galaxy: higher, spinning
      var kg = ease((t - (Z1 - 0.5)) / (G1 - Z1 + 0.5));
      pitch = mix(pitch, 1.12, kg); d = mix(d, dFar * 0.8, kg); tgt[1] = mix(tgt[1], 0, kg);
      swirl += dt * (0.15 + 1.6 * kg) * (1 - 0.7 * sstep(N1, N1 + 2, t));
      // 3) down to the number, face on
      var kn = ease((t - (G1 - 0.7)) / (N1 - G1 + 0.7));
      var tanh = Math.tan(FOV / 2), dFit = (W * 0.62) / (tanh * asp); dFit = Math.max(dFit, W * 0.36 / tanh);
      pitch = mix(pitch, 0.04 * Math.sin(t * 0.33) * sstep(N1, N1 + 2, t), kn);
      yaw = mix(yaw, 2 * Math.PI + 0.09 * Math.sin(t * 0.4) * sstep(N1, N1 + 2, t), kn);
      d = mix(d, dFit, kn); tgt = [mix(tgt[0], 0, kn), mix(tgt[1], asp < 0.8 ? -W * 0.02 : 0, kn), mix(tgt[2], 0, kn)];
      var eye = [tgt[0] + Math.sin(yaw) * Math.cos(pitch) * d, tgt[1] + Math.sin(pitch) * d, tgt[2] + Math.cos(yaw) * Math.cos(pitch) * d];
      var vp = mul(persp(FOV, asp, Math.max(0.02, d * 0.05), d * 6 + 60), look(eye, tgt));

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U.uVP, false, vp);
      gl.uniform1f(U.uT, t); gl.uniform1f(U.uAB, kg); gl.uniform1f(U.uBC, kn); gl.uniform1f(U.uSwirl, swirl);
      gl.uniform1f(U.uGold, sstep(N1 - 0.6, N1 + 0.5, t)); gl.uniform1f(U.uHero, 1 - sstep(0.15, 0.35, ez));
      gl.uniform1f(U.uScale, Hpx / (2 * tanh)); gl.uniform1f(U.uMaxPt, maxPt); gl.uniform1f(U.uDsz, dsz);
      gl.drawArrays(gl.POINTS, 0, n);

      // the counter: 1, 10, 100 ... while pulling back; rolling on to the number in the galaxy
      if (t < Z1 - 0.3) {
        var p = Math.min(6, Math.floor(ez * 6.999));
        if (p > 0) { $('.m3-halo').classList.add('gone'); }
        if (p !== pow) { pow = p; num.textContent = fmt(Math.pow(10, p)); num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); if (p > 0) { snd('ping', p); } if (p === 1) { snd('whoosh', Z1 - t); } }
      } else if (!boomed) {
        if (pow < 7) { pow = 7; snd('warp', N1 - t - 0.5); }
        var kr = ease((t - (Z1 - 0.3)) / (N1 - Z1)), v = Math.min(N - 1, Math.floor(1000000 + (N - 1000000) * kr));
        num.textContent = fmt(v);
      }
      if (!boomed && t >= N1) {
        boomed = true; snd('boom'); num.classList.add('gone'); lbl.classList.add('gone');
        $('.m3-flash').classList.add('go'); el.classList.add('shake'); $('.m3-glow').classList.add('on');
        burst(Wpx * 0.5, Hpx * 0.3, true); burst(Wpx * 0.2, Hpx * 0.22, false); burst(Wpx * 0.8, Hpx * 0.25, false);
        setTimeout(function () { if (alive) { sub.classList.add('on'); } }, 900);
        setTimeout(function () { if (alive) { btns.classList.add('on'); } }, (BT - N1) * 1000);
        nextFw = t + 0.6;
      }
      if (boomed && t > nextFw) { burst(Wpx * (0.12 + Math.random() * 0.76), Hpx * (0.12 + Math.random() * 0.3), Math.random() < 0.3); nextFw = t + (t - N1 < 8 ? 0.45 + Math.random() * 0.5 : 1.4 + Math.random() * 1.6); }
      fireworks(dt);
    }
    var started = false, go = function () { if (!started && alive) { started = true; raf = requestAnimationFrame(frame); } };
    if (document.fonts && document.fonts.load) { document.fonts.load('900 100px Nunito').then(function () { if (!started) { dsz = digits(data.C, n, fmt(N)); gl.bindBuffer(gl.ARRAY_BUFFER, bufs.aC); gl.bufferData(gl.ARRAY_BUFFER, data.C, gl.STATIC_DRAW); } go(); }, go); setTimeout(go, 900); } else { go(); }
    return el;
  }

  root.ArchaM3 = { ok: ok, unlock: unlock, play: play };
})(window);
