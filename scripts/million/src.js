// The million tree: Archa's mascot in 3D for the landing page's "1,000,000 players" celebration.
// Built into public/million.js (three.js included) with:
//   npx esbuild scripts/million/src.js --bundle --minify --format=iife --global-name=ArchaMillion --outfile=public/million.js
// The page loads that file only while the celebration is switched on. Everything here is drawn from simple shapes:
// no model files, no textures to download.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, HemisphereLight, DirectionalLight, PointLight, Color, Vector2, Vector3,
  LatheGeometry, SphereGeometry, CylinderGeometry, TorusGeometry, BoxGeometry, TubeGeometry, ExtrudeGeometry, CircleGeometry, PlaneGeometry, BufferGeometry,
  Shape, QuadraticBezierCurve3, MeshStandardMaterial, MeshPhongMaterial, MeshBasicMaterial, PointsMaterial, SpriteMaterial, Sprite, Points,
  CanvasTexture, InstancedMesh, Object3D, Float32BufferAttribute, AdditiveBlending, DoubleSide, SRGBColorSpace
} from 'three';

const ORNAMENT_COLORS = ['#e53935', '#f2b01e', '#2f80ed', '#f7f7f7', '#ff7eb6'];
const TIERS = [ // base height, base radius, tip height, colour: three soft cones, the mascot's body
  { y0: 0.92, r: 1.72, y1: 2.55, color: '#2f9e5f' },
  { y0: 1.78, r: 1.38, y1: 3.45, color: '#38ad69' },
  { y0: 2.98, r: 0.84, y1: 4.0, color: '#43bd76' }
];
const STAR_Y = 4.36, N_ORNAMENTS = 64;

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const outBack = (t) => { const c = 2.2; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

/** The radius of one tier at a height (0 outside it): a cone with a slightly round belly. */
function tierRadius(k, y) {
  const T = TIERS[k], lip = T.y0 + 0.12;
  if (y < T.y0 || y > T.y1) { return 0; }
  if (y < lip) { return T.r; }
  return T.r * Math.pow(1 - (y - lip) / (T.y1 - lip), 0.88);
}
const outerRadius = (y) => Math.max(tierRadius(0, y), tierRadius(1, y), tierRadius(2, y));

function tierGeometry(k) {
  const T = TIERS[k], pts = [];
  pts.push(new Vector2(T.r * 0.35, T.y0 + 0.05), new Vector2(T.r * 0.8, T.y0 - 0.02), new Vector2(T.r * 0.95, T.y0 - 0.03), new Vector2(T.r * 1.0, T.y0 + 0.03), new Vector2(T.r * 1.0, T.y0 + 0.09));
  for (let i = 0; i <= 14; i++) { const y = T.y0 + 0.12 + (T.y1 - T.y0 - 0.12) * (i / 14); pts.push(new Vector2(Math.max(0.001, tierRadius(k, y)), y)); }
  return new LatheGeometry(pts, 44);
}
function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, inner); g.addColorStop(0.35, outer); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
function raysTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128);
  for (let i = 0; i < 12; i++) { x.rotate(Math.PI / 6); const g = x.createLinearGradient(0, 0, 0, -124); g.addColorStop(0, 'rgba(255,224,130,.9)'); g.addColorStop(1, 'rgba(255,224,130,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(-5, 0); x.lineTo(0, i % 2 ? -124 : -86); x.lineTo(5, 0); x.fill(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

export function mount(el, opts) {
  opts = opts || {};
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  const canvas = renderer.domElement; canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:pan-y;cursor:grab;outline:none';
  el.appendChild(canvas);
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 60);
  const HOME = { pos: new Vector3(0, 2.9, 11.8), look: new Vector3(0, 2.3, 0) }, CLOSE = { pos: new Vector3(0, 4.7, 4.3), look: new Vector3(0, STAR_Y - 0.1, 0) };
  const look = HOME.look.clone(); camera.position.copy(HOME.pos); camera.lookAt(look);
  scene.add(new HemisphereLight(0xfff6e2, 0xa9cdb6, 1.25));
  const key = new DirectionalLight(0xffffff, 1.7); key.position.set(3.5, 6, 6); scene.add(key);
  const rim = new DirectionalLight(0xffe0b0, 0.55); rim.position.set(-5, 3, -4); scene.add(rim);

  const root = new Group(); scene.add(root);          // everything that turns
  const body = new Group(); root.add(body);            // everything that breathes

  // the snowy base and the shadow under the pot
  const snowBase = new Mesh(new SphereGeometry(2.05, 40, 16), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })); snowBase.scale.set(1, 0.13, 1); snowBase.position.y = -0.16; root.add(snowBase);
  const shadow = new Mesh(new CircleGeometry(1.5, 32), new MeshBasicMaterial({ map: glowTexture('rgba(40,60,80,.34)', 'rgba(40,60,80,.16)'), transparent: true, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.105; root.add(shadow);
  // pot and trunk
  const potMat = new MeshStandardMaterial({ color: 0xc8643a, roughness: 0.7 });
  const pot = new Mesh(new CylinderGeometry(0.66, 0.5, 0.72, 36), potMat); pot.position.y = 0.44; body.add(pot);
  const potRim = new Mesh(new CylinderGeometry(0.73, 0.71, 0.16, 36), new MeshStandardMaterial({ color: 0xe0824f, roughness: 0.65 })); potRim.position.y = 0.82; body.add(potRim);
  const trunk = new Mesh(new CylinderGeometry(0.2, 0.25, 0.4, 20), new MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.8 })); trunk.position.y = 1.0; body.add(trunk);
  // the tree
  TIERS.forEach((T, k) => body.add(new Mesh(tierGeometry(k), new MeshStandardMaterial({ color: new Color(T.color), roughness: 0.78 }))));

  // the face, on the front of the middle tier
  const face = new Group(); body.add(face);
  const onMid = (x, y, out) => { const r = tierRadius(1, y) + (out || 0); return new Vector3(x, y, Math.sqrt(Math.max(0.01, r * r - x * x))); };
  const dark = new MeshStandardMaterial({ color: 0x17302a, roughness: 0.35 });
  const eyes = [-0.29, 0.29].map((x) => { const e = new Mesh(new SphereGeometry(0.135, 20, 16), dark); e.position.copy(onMid(x, 2.62, -0.03)); e.scale.set(1, 1.18, 0.7); face.add(e);
    const hl = new Mesh(new SphereGeometry(0.044, 10, 8), new MeshBasicMaterial({ color: 0xffffff })); hl.position.copy(onMid(x + 0.045, 2.675, 0.07)); face.add(hl); return e; });
  const smilePts = (w, d) => new QuadraticBezierCurve3(onMid(-w, 2.36, 0.012), onMid(0, 2.36 - d, 0.04), onMid(w, 2.36, 0.012));
  const smile = new Mesh(new TubeGeometry(smilePts(0.22, 0.2), 20, 0.034, 8, false), dark); face.add(smile);
  const bigSmile = new Mesh(new TubeGeometry(smilePts(0.33, 0.4), 24, 0.04, 8, false), dark); bigSmile.visible = false; face.add(bigSmile);
  [-0.6, 0.6].forEach((x) => { const c = new Mesh(new SphereGeometry(0.14, 16, 12), new MeshStandardMaterial({ color: 0xff8fa3, roughness: 0.8, transparent: true, opacity: 0.9 })); c.position.copy(onMid(x, 2.42, -0.07)); c.scale.set(1, 0.72, 0.4); c.lookAt(0, 2.9, 0); face.add(c); });

  // the red scarf: a ring round the body under the face, a knot, and two ends that flutter
  const red = new MeshStandardMaterial({ color: 0xe53935, roughness: 0.6 }), red2 = new MeshStandardMaterial({ color: 0xc62828, roughness: 0.6 });
  const sy = 1.98, sr = tierRadius(1, sy) + 0.03;
  const ring = new Mesh(new TorusGeometry(sr, 0.115, 14, 60), red); ring.rotation.x = Math.PI / 2; ring.position.y = sy; ring.scale.z = 1.35; body.add(ring);
  const ka = 0.62, knot = new Group(); knot.position.set(Math.sin(ka) * (sr + 0.1), sy, Math.cos(ka) * (sr + 0.1)); knot.rotation.y = ka; body.add(knot);
  const kn = new Mesh(new SphereGeometry(0.17, 16, 12), red2); kn.scale.set(1.15, 0.95, 0.8); knot.add(kn);
  const tails = [-1, 1].map((s) => { const p = new Group(); p.position.set(0.05 * s, -0.05, 0.05); const m = new Mesh(new BoxGeometry(0.3, 0.72, 0.1), s < 0 ? red : red2); m.position.y = -0.36; p.add(m);
    const fr = new Mesh(new BoxGeometry(0.3, 0.07, 0.105), new MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.7 })); fr.position.y = -0.7; p.add(fr); p.rotation.z = 0.2 * s; knot.add(p); return p; });

  // the star: grey and dark until the million
  const sh = new Shape(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.22 : 0.5; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, -Math.sin(a) * r); } sh.closePath();
  const starGeo = new ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045, bevelSegments: 3 }); starGeo.translate(0, 0, -0.06);
  const starMat = new MeshStandardMaterial({ color: 0x8f98a3, roughness: 0.6, metalness: 0.05, emissive: 0x000000 });
  const star = new Mesh(starGeo, starMat); star.position.y = STAR_Y; star.rotation.z = Math.PI; body.add(star);
  const stem = new Mesh(new CylinderGeometry(0.035, 0.05, 0.3, 8), new MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.6 })); stem.position.y = 4.04; body.add(stem);
  const halo = new Sprite(new SpriteMaterial({ map: glowTexture('rgba(255,240,180,1)', 'rgba(255,196,60,.55)'), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 })); halo.position.y = STAR_Y; body.add(halo);
  const rays = new Sprite(new SpriteMaterial({ map: raysTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 })); rays.position.y = STAR_Y; body.add(rays);
  const starLight = new PointLight(0xffc24a, 0, 9, 1.6); starLight.position.set(0, STAR_Y, 0.6); body.add(starLight);

  // the ornaments: every visitor gets the same ones in the same places, filled from the bottom up
  const rnd = rng(20261130), spots = [];
  const STEPS = 104;
  for (let j = 0; j < STEPS && spots.length < N_ORNAMENTS; j++) {
    const y = 1.1 + (3.82 - 1.1) * ((j + rnd() * 0.8) / STEPS), r = outerRadius(y);
    if (r < 0.2 || (y > 1.82 && y < 2.16)) { continue; }                                   // keep the scarf clear
    for (let k = 0; k < 8; k++) {
      const a = (j * 2.39996 + k * 0.9 + rnd() * 0.4) % 6.2832;
      const front = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.8;                   // the side the face is on
      if (front && y > 2.1 && y < 2.92) { continue; }
      if (spots.some((s) => Math.abs(s.y - y) < 0.24 && Math.abs(Math.atan2(Math.sin(a - s.a), Math.cos(a - s.a))) * r < 0.36)) { continue; }
      spots.push({ y, a, r: r + 0.1, size: 0.125 + rnd() * 0.05, color: ORNAMENT_COLORS[Math.floor(rnd() * ORNAMENT_COLORS.length)] }); break;
    }
  }
  const ballGeo = new SphereGeometry(1, 20, 14), capGeo = new CylinderGeometry(0.34, 0.4, 0.34, 10), capMat = new MeshStandardMaterial({ color: 0xe9b949, roughness: 0.35, metalness: 0.6 });
  const mats = {}; ORNAMENT_COLORS.forEach((c) => { mats[c] = new MeshPhongMaterial({ color: new Color(c), shininess: 120, specular: 0xffffff, emissive: new Color(c), emissiveIntensity: 0.06 }); });
  const balls = spots.map((s) => {
    const g = new Group(); g.position.set(Math.sin(s.a) * s.r, s.y, Math.cos(s.a) * s.r); g.rotation.y = s.a; g.visible = false;
    const hang = new Group(); g.add(hang);
    const b = new Mesh(ballGeo, mats[s.color]); b.scale.setScalar(s.size); b.position.y = -s.size; hang.add(b);
    const c = new Mesh(capGeo, capMat); c.scale.setScalar(s.size); c.position.y = 0.02; hang.add(c);
    body.add(g); return { g, hang, y: s.y, t0: -1, shown: false };
  });
  const sparkTex = glowTexture('rgba(255,255,255,1)', 'rgba(255,236,170,.7)');
  const sparks = Array.from({ length: 8 }, () => { const s = new Sprite(new SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 })); s.visible = false; body.add(s); return { s, t0: -1 }; });

  // snow all around, and the confetti kept ready for the big moment
  const SN = opts.light ? 70 : 130, snowPos = new Float32Array(SN * 3), snowV = new Float32Array(SN);
  for (let i = 0; i < SN; i++) { const a = rnd() * 6.283, r = 1.2 + rnd() * 4.2; snowPos[i * 3] = Math.cos(a) * r; snowPos[i * 3 + 1] = rnd() * 7.5; snowPos[i * 3 + 2] = Math.sin(a) * r * 0.7; snowV[i] = 0.35 + rnd() * 0.5; }
  const snowGeo = new BufferGeometry(); snowGeo.setAttribute('position', new Float32BufferAttribute(snowPos, 3));
  const snow = new Points(snowGeo, new PointsMaterial({ map: glowTexture('rgba(255,255,255,1)', 'rgba(232,240,250,.9)'), size: 0.13, transparent: true, depthWrite: false, opacity: 0.95, color: 0xffffff })); scene.add(snow);
  const CN = opts.light ? 150 : 260, conf = new InstancedMesh(new PlaneGeometry(0.075, 0.13), new MeshBasicMaterial({ side: DoubleSide }), CN), cp = [], dummy = new Object3D();
  const confColors = ['#ffd54a', '#ffc21a', '#fff3c4', '#ffffff', '#f2b01e', '#e53935', '#43bd76'];
  for (let i = 0; i < CN; i++) { cp.push({ p: new Vector3(), v: new Vector3(), r: new Vector3(), w: new Vector3() }); conf.setColorAt(i, new Color(confColors[i % confColors.length])); }
  conf.visible = false; conf.frustumCulled = false; scene.add(conf);
  let confT0 = -1;
  function burst(t) {
    confT0 = t; conf.visible = true;
    for (const c of cp) { const a = rnd() * 6.283, up = 1.4 + rnd() * 3.4, out = 0.5 + rnd() * 2.3; c.p.set(0, STAR_Y, 0); c.v.set(Math.cos(a) * out, up, Math.sin(a) * out); c.r.set(rnd() * 6, rnd() * 6, rnd() * 6); c.w.set(rnd() * 8 - 4, rnd() * 8 - 4, rnd() * 8 - 4); }
  }

  // ── state ──
  let shownCount = 0, lit = false, fill = 0, celebrating = -1, popped = false, onPop = null, onDone = null, dead = false, running = true;
  let spin = -0.35, vel = 0.24, drag = null, lastT = performance.now() / 1000, blinkAt = 2, last = lastT;
  function setLit(v) {
    lit = v;
    starMat.color.set(v ? 0xffc93c : 0x8f98a3); starMat.emissive.set(v ? 0xffa000 : 0x000000); starMat.emissiveIntensity = v ? 0.85 : 0; starMat.roughness = v ? 0.3 : 0.6;
    halo.material.opacity = v ? 0.62 : 0; rays.material.opacity = v ? 0.5 : 0; starLight.intensity = v ? 3.2 : 0;
    Object.values(mats).forEach((m) => { m.emissiveIntensity = v ? 0.34 : 0.06; });
    smile.visible = !v; bigSmile.visible = v;
  }
  /** n ornaments on the tree. New ones fall in one after another; with instant, they are simply there. */
  function setOrnaments(n, instant) {
    n = clamp(Math.round(n), 0, balls.length); const t = performance.now() / 1000; let k = 0;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (i < n && !b.shown) { b.shown = true; b.g.visible = true; b.t0 = instant ? -100 : t + (k++) * 0.09; if (instant) { b.hang.position.y = 0; b.hang.rotation.z = 0; } }
      else if (i >= n && b.shown) { b.shown = false; b.g.visible = false; }
    }
    shownCount = n; fill = n / balls.length;
  }
  function spark(pos, t) { const s = sparks.find((x) => x.t0 < 0) || sparks[0]; s.t0 = t; s.s.position.copy(pos); s.s.visible = true; }
  function celebrate(cbPop, cbDone) { if (celebrating >= 0) { return; } setOrnaments(balls.length, shownCount > balls.length - 6 ? false : true); setLit(false); popped = false; onPop = cbPop; onDone = cbDone; celebrating = performance.now() / 1000 + 0.9; }

  function frame() {
    if (dead) { return; }
    requestAnimationFrame(frame);
    if (!running) { return; }
    const t = performance.now() / 1000, dt = Math.min(0.05, t - last); last = t;
    // turning: by itself, or with the finger
    if (!drag) { vel += (0.24 - vel) * Math.min(1, dt * 1.2); spin += vel * dt; }
    root.rotation.y = spin;
    // alive: breathing, a little sway, blinking; livelier as the tree fills
    const amp = 0.008 + fill * 0.012 + (lit ? 0.008 : 0);
    body.scale.y = 1 + Math.sin(t * (2 + fill * 1.6)) * amp; body.scale.x = body.scale.z = 1 - Math.sin(t * (2 + fill * 1.6)) * amp * 0.5;
    body.rotation.z = Math.sin(t * 1.1) * (0.014 + fill * 0.012);
    if (t > blinkAt) { const k = t - blinkAt; const s = k < 0.07 ? 1 - k / 0.07 : k < 0.14 ? (k - 0.07) / 0.07 : 1; eyes.forEach((e) => { e.scale.y = 1.18 * Math.max(0.12, s); }); if (k > 0.16) { blinkAt = t + 2.2 + Math.random() * 2.6; } }
    tails.forEach((p, i) => { p.rotation.x = 0.18 + Math.sin(t * 2.6 + i * 1.3) * 0.16; p.rotation.z = (i ? 0.2 : -0.2) + Math.sin(t * 2.1 + i * 2) * 0.1; });
    // ornaments: fall, land with a small bounce, swing on the string, a tiny sparkle
    for (const b of balls) {
      if (!b.shown || b.t0 < -50) { continue; }
      const k = t - b.t0;
      if (k < 0) { b.g.visible = false; continue; }
      b.g.visible = true;
      if (k < 0.5) { const f = k / 0.5; b.hang.position.y = (1 - f * f) * (5.4 - b.y + 1.2); b.hang.rotation.z = 0; }
      else if (k < 2.6) { const u = k - 0.5; b.hang.position.y = Math.abs(Math.sin(u * 9)) * 0.16 * Math.exp(-u * 4.5); b.hang.rotation.z = Math.sin(u * 7) * 0.4 * Math.exp(-u * 2.2); if (!b.sp) { b.sp = true; spark(b.g.position, t); } }
      else { b.hang.position.y = 0; b.hang.rotation.z = 0; b.t0 = -100; b.sp = false; }
    }
    for (const s of sparks) { if (s.t0 < 0) { continue; } const k = (t - s.t0) / 0.45; if (k >= 1) { s.t0 = -1; s.s.visible = false; continue; } s.s.material.opacity = 1 - k; s.s.scale.setScalar(0.25 + k * 0.7); }
    // snow
    const pos = snowGeo.attributes.position.array;
    for (let i = 0; i < SN; i++) { pos[i * 3 + 1] -= snowV[i] * dt; pos[i * 3] += Math.sin(t * 0.7 + i) * 0.0025; if (pos[i * 3 + 1] < 0) { pos[i * 3 + 1] = 7.5; } }
    snowGeo.attributes.position.needsUpdate = true;
    // the big moment: fly up to the star, it lights with a pop, confetti, and back
    let camK = 0;
    if (celebrating >= 0) {
      const k = t - celebrating;
      if (k >= 0) {
        camK = k < 1.5 ? ease(k / 1.5) : k < 3.4 ? 1 : k < 5.2 ? 1 - ease((k - 3.4) / 1.8) : 0;
        if (k >= 1.7 && !popped) { popped = true; setLit(true); burst(t); if (onPop) { onPop(); } }
        if (popped) { const u = k - 1.7; star.scale.setScalar(u < 0.6 ? 0.55 + 0.45 * outBack(u / 0.6) + Math.sin(u / 0.6 * Math.PI) * 0.45 : 1); star.rotation.y = u < 1.1 ? ease(u / 1.1) * Math.PI * 2 : 0; }
        if (k > 9.5) { celebrating = -1; if (onDone) { onDone(); } }
      }
    }
    camera.position.lerpVectors(HOME.pos, CLOSE.pos, camK); look.lerpVectors(HOME.look, CLOSE.look, camK); camera.lookAt(look);
    if (lit) { // after the burst the star keeps twinkling softly
      const tw = 0.5 + 0.5 * Math.sin(t * 2.3) * Math.sin(t * 1.3 + 1);
      starMat.emissiveIntensity = 0.7 + tw * 0.35; halo.scale.setScalar(1.55 + tw * 0.35); rays.scale.setScalar(2.5 + tw * 0.3); rays.material.rotation = t * 0.25; starLight.intensity = 2.8 + tw * 1.1;
      if (celebrating < 0) { star.rotation.y = Math.sin(t * 0.9) * 0.25; }
    } else { star.rotation.y = Math.sin(t * 0.8) * 0.12; }
    if (confT0 >= 0) {
      const k = t - confT0;
      if (k > 7) { confT0 = -1; conf.visible = false; }
      else { for (let i = 0; i < CN; i++) { const c = cp[i]; c.v.y -= 2.6 * dt; c.v.multiplyScalar(1 - 0.9 * dt); c.p.addScaledVector(c.v, dt); c.p.x += Math.sin(t * 3 + i) * 0.004; c.r.addScaledVector(c.w, dt);
        dummy.position.copy(c.p); dummy.rotation.set(c.r.x, c.r.y, c.r.z); dummy.scale.setScalar(c.p.y < 0.05 ? 0 : 1); dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix); } conf.instanceMatrix.needsUpdate = true; }
    }
    renderer.render(scene, camera);
  }
  function size() { const w = el.clientWidth || 300, h = el.clientHeight || 400; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.72 ? 34 : 30; camera.updateProjectionMatrix(); }
  size();
  const ro = 'ResizeObserver' in window ? new ResizeObserver(size) : null; if (ro) { ro.observe(el); } else { window.addEventListener('resize', size); }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { running = es[0].isIntersecting && !document.hidden; last = performance.now() / 1000; }) : null; if (io) { io.observe(el); }
  const vis = () => { running = !document.hidden; last = performance.now() / 1000; }; document.addEventListener('visibilitychange', vis);
  // a finger or the mouse turns the tree; let go and it keeps turning by itself
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, t: performance.now() }; canvas.style.cursor = 'grabbing'; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } });
  canvas.addEventListener('pointermove', (e) => { if (!drag) { return; } const dx = e.clientX - drag.x, now = performance.now(), d = Math.max(1, now - drag.t) / 1000; spin += dx * 0.011; vel = clamp(dx * 0.011 / d, -6, 6); drag.x = e.clientX; drag.t = now; });
  const up = () => { drag = null; canvas.style.cursor = 'grab'; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; if (opts.onLost) { opts.onLost(); } });
  setLit(false); frame();
  return {
    total: balls.length, setOrnaments, setLit, celebrate,
    /** The full tree with the star already lit: what later visits see. */
    done() { setOrnaments(balls.length, true); setLit(true); star.scale.setScalar(1); },
    destroy() { dead = true; if (ro) { ro.disconnect(); } if (io) { io.disconnect(); } document.removeEventListener('visibilitychange', vis); renderer.dispose(); if (canvas.parentNode) { canvas.parentNode.removeChild(canvas); } }
  };
}
