// The picture that goes with a shared New Year letter box: "Nurbekning Yangi yil qutisi", a big red 2027 letter box
// with envelopes flying into it, how many letters are waiting and how long until they open. Drawn in the card worker
// (src/cardworker.js), 1080×1350 (4:5, the biggest a photo shows in a Telegram chat).
'use strict';

const W = 1080, H = 1350;

const TEXT = {
  uz: { pre: (n) => n + 'ning', title: 'Yangi yil qutisi', waiting: (k) => k + ' ta maktub kutyapti', first: 'Birinchi maktubni sen yoz!',
    sealed: "1-yanvar 00:00 gacha muhrlangan", d: 'KUN', h: 'SOAT', m: 'DAQIQA', cta: 'Senikini ham tashla', open: 'Quti ochildi!' },
  ru: { pre: (n) => n, title: 'Новогодняя коробка', waiting: (k) => 'Писем внутри: ' + k, first: 'Напиши первое письмо!',
    sealed: 'Запечатано до 1 января 00:00', d: 'ДН.', h: 'Ч.', m: 'МИН.', cta: 'Брось и своё письмо', open: 'Коробка открыта!' },
  en: { pre: (n) => n + "'s", title: 'New Year box', waiting: (k) => k + (k === 1 ? ' letter waiting' : ' letters waiting'), first: 'Write the first letter!',
    sealed: 'Sealed until 1 January 00:00', d: 'DAYS', h: 'HOURS', m: 'MIN', cta: 'Drop yours in', open: 'The box is open!' }
};

/** Names come in every style Telegram allows (𝑽𝒂𝒇𝒐, emoji, decorations). Keep what the fonts can draw. */
function drawable(s) {
  const t = String(s || '').normalize('NFKC').replace(/[^\p{Script=Latin}\p{Script=Cyrillic}0-9 .'ʻʼ‘’`\-]/gu, '').replace(/\s+/g, ' ').trim();
  return [...t].slice(0, 18).join('') || 'Do\'st';
}
function seeded(s) { s = Math.abs(Number(s) || 7) % 233280 || 7; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function fit(x, text, max, size, weight) {
  let s = size;
  do { x.font = `${weight || 900} ${s}px Nunito`; s -= 4; } while (x.measureText(text).width > max && s > 30);
}
function heart(x, cx, cy, r, color) {
  x.save(); x.translate(cx, cy); x.fillStyle = color; x.beginPath();
  x.moveTo(0, r * .35); x.bezierCurveTo(-r * 1.1, -r * .45, -r * .45, -r * 1.15, 0, -r * .45); x.bezierCurveTo(r * .45, -r * 1.15, r * 1.1, -r * .45, 0, r * .35);
  x.fill(); x.restore();
}
function envelope(x, cx, cy, w, rot, alpha) {
  const h = w * .65;
  x.save(); x.translate(cx, cy); x.rotate(rot); x.globalAlpha = alpha == null ? 1 : alpha;
  x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = w * .25; x.shadowOffsetY = w * .08;
  rr(x, -w / 2, -h / 2, w, h, w * .07); x.fillStyle = '#fff6e5'; x.fill();
  x.shadowColor = 'transparent';
  x.strokeStyle = '#d9b98a'; x.lineWidth = Math.max(2, w * .03); x.stroke();
  x.beginPath(); x.moveTo(-w / 2 + 2, -h / 2 + 2); x.lineTo(0, h * .12); x.lineTo(w / 2 - 2, -h / 2 + 2); x.stroke();
  x.beginPath(); x.arc(0, h * .12, w * .13, 0, Math.PI * 2); x.fillStyle = '#e0313b'; x.fill();
  heart(x, 0, h * .14, w * .07, '#ffd9a0');
  x.restore();
}

function mailbox(x, cx, top, s, n) {
  // the post
  x.fillStyle = '#6b3f1f'; rr(x, cx - 38 * s / 10, top + 490 * s / 10, 76 * s / 10, 110 * s / 10, 8); x.fill();
  // the box: arched top, red, a soft shine
  const w = 520 * s / 10, h = 500 * s / 10, l = cx - w / 2, b = top + h;
  const g = x.createLinearGradient(l, top, l + w, b); g.addColorStop(0, '#ff5a64'); g.addColorStop(.55, '#e0313b'); g.addColorStop(1, '#a61e28');
  x.beginPath(); x.moveTo(l, b); x.lineTo(l, top + w / 2); x.arc(cx, top + w / 2, w / 2, Math.PI, 0); x.lineTo(l + w, b); x.closePath();
  x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 40; x.shadowOffsetY = 18; x.fillStyle = g; x.fill(); x.shadowColor = 'transparent';
  x.lineWidth = 10; x.strokeStyle = '#7d1714'; x.stroke();
  x.beginPath(); x.arc(cx, top + w / 2, w / 2 - 26, Math.PI * 1.08, Math.PI * 1.55); x.strokeStyle = 'rgba(255,170,175,.55)'; x.lineWidth = 16; x.lineCap = 'round'; x.stroke();
  // snow on top
  x.fillStyle = '#ffffff';
  x.beginPath(); x.moveTo(cx - w * .42, top + w * .2);
  for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.12 + i * .095); x.lineTo(cx + Math.cos(a) * (w / 2 + 6), top + w / 2 + Math.sin(a) * (w / 2 + 6) + (i % 2 ? 22 : 4)); }
  x.arc(cx, top + w / 2, w / 2 + 8, Math.PI * 1.9, Math.PI * 1.1, true); x.fill();
  // the slot, with a letter going in
  x.fillStyle = '#4a0b10'; rr(x, cx - w * .3, top + w * .36, w * .6, 34, 17); x.fill();
  envelope(x, cx + 10, top + w * .27, 190, -0.14);
  // 2027
  x.font = '900 118px Nunito'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const gg = x.createLinearGradient(0, top + h * .6, 0, top + h * .85); gg.addColorStop(0, '#fff3b0'); gg.addColorStop(1, '#ffc93c');
  x.fillStyle = gg; x.fillText('2027', cx, top + h * .72);
  // the count
  if (n) {
    const bx = l + w - 24, by = top + 70, r = 78;
    x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 20; x.beginPath(); x.arc(bx, by, r, 0, Math.PI * 2);
    const bg = x.createRadialGradient(bx - 20, by - 25, 10, bx, by, r); bg.addColorStop(0, '#ffe58a'); bg.addColorStop(1, '#f5a623'); x.fillStyle = bg; x.fill(); x.shadowColor = 'transparent';
    x.lineWidth = 8; x.strokeStyle = '#fff6e5'; x.stroke();
    x.fillStyle = '#3a2400'; fit(x, String(n), r * 1.5, 92); x.fillText(String(n), bx, by + 4);
  }
}

function draw(x, st) {
  const tx = TEXT[st.lang] || TEXT.uz, rnd = seeded(st.seed || 7), name = drawable(st.name), n = Math.max(0, st.n | 0);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  // night sky, a warm glow where the box stands
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#3a2196'); bg.addColorStop(.45, '#1d1659'); bg.addColorStop(1, '#0b1a33');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const cx = W / 2, cy = 690;
  x.save(); x.translate(cx, cy);
  for (let i = 0; i < 24; i++) {
    x.rotate(Math.PI * 2 / 24); x.beginPath(); x.moveTo(0, 0); x.lineTo(-38, -900); x.lineTo(38, -900); x.closePath();
    x.fillStyle = i % 2 ? 'rgba(255,215,106,.06)' : 'rgba(255,111,174,.05)'; x.fill();
  }
  x.restore();
  const glow = x.createRadialGradient(cx, cy, 40, cx, cy, 520); glow.addColorStop(0, 'rgba(255,190,90,.55)'); glow.addColorStop(.5, 'rgba(255,111,174,.18)'); glow.addColorStop(1, 'rgba(255,111,174,0)');
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    const sx = rnd() * W, sy = rnd() * H, r = rnd() * 3.2 + .6;
    x.globalAlpha = .25 + rnd() * .7; x.fillStyle = rnd() < .2 ? '#ffd76a' : '#ffffff'; x.beginPath(); x.arc(sx, sy, r, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;
  // confetti
  const cols = ['#ffc93c', '#ff6fae', '#4dd4ac', '#4db3ff', '#ff8a3d'];
  for (let i = 0; i < 46; i++) {
    x.save(); x.translate(rnd() * W, 300 + rnd() * 760); x.rotate(rnd() * Math.PI); x.fillStyle = cols[i % 5]; x.globalAlpha = .85;
    x.fillRect(-9, -4, 18, 8); x.restore();
  }
  // the title
  x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 18;
  x.fillStyle = '#ffd76a'; fit(x, tx.pre(name), 900, 84); x.fillText(tx.pre(name), cx, 128);
  x.fillStyle = '#ffffff'; fit(x, tx.title, 960, 112); x.fillText(tx.title, cx, 232);
  x.shadowColor = 'transparent';
  // envelopes flying in along an arc, with dotted trails and hearts
  const flight = [[150, 470, 120, -.5], [210, 640, 96, .35], [880, 430, 128, .45], [930, 650, 100, -.3], [300, 360, 84, .2], [780, 330, 90, -.25], [120, 820, 76, .6], [960, 860, 80, -.5]];
  for (const [ex, ey, ew, rot] of flight) {
    x.save(); x.setLineDash([2, 22]); x.lineCap = 'round'; x.lineWidth = 7; x.strokeStyle = 'rgba(255,255,255,.35)';
    x.beginPath(); x.moveTo(ex, ey); x.quadraticCurveTo((ex + cx) / 2, Math.min(ey, 420) - 120, cx + (ex < cx ? -60 : 60), 520); x.stroke(); x.restore();
  }
  for (const [ex, ey, ew, rot] of flight) { envelope(x, ex, ey, ew, rot); }
  heart(x, 250, 560, 22, '#ff6fae'); heart(x, 840, 540, 26, '#ff6fae'); heart(x, 380, 300, 16, '#ffd76a'); heart(x, 700, 270, 18, '#ffd76a'); heart(x, 95, 640, 14, '#ff6fae');
  // the box
  mailbox(x, cx, 440, 10, n);
  // how many, sealed until when
  const py = 1078;
  x.fillStyle = '#2b2170'; rr(x, 110, py - 52, W - 220, 104, 52); x.fill();
  x.strokeStyle = 'rgba(255,215,106,.55)'; x.lineWidth = 3; x.stroke();
  const line = n ? tx.waiting(n) : tx.first;
  x.fillStyle = '#ffffff'; fit(x, line, W - 300, 52); x.fillText(line, cx, py);
  // countdown or "open"
  const ms = Math.max(0, (st.at || 0) - (st.now || 0)), mins = Math.floor(ms / 60000);
  if (ms > 0) {
    const parts = [[Math.floor(mins / 1440), tx.d], [Math.floor(mins / 60) % 24, tx.h], [mins % 60, tx.m]];
    const tw = 168, gap = 22, x0 = cx - (tw * 3 + gap * 2) / 2;
    parts.forEach(([v, u], i) => {
      const X = x0 + i * (tw + gap);
      x.fillStyle = '#13294d'; rr(x, X, 1150, tw, 112, 26); x.fill(); x.strokeStyle = 'rgba(255,215,106,.4)'; x.lineWidth = 3; x.stroke();
      x.fillStyle = '#ffffff'; x.font = '900 58px Nunito'; x.fillText(String(v).padStart(2, '0'), X + tw / 2, 1190);
      x.fillStyle = '#ffd76a'; x.font = '900 22px Nunito'; x.fillText(u, X + tw / 2, 1240);
    });
    x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '800 30px Nunito'; x.fillText(tx.sealed, cx, 1304);
  } else {
    x.fillStyle = '#ffd76a'; x.font = '900 64px Nunito'; x.fillText(tx.open, cx, 1210);
  }
}

module.exports = { W, H, draw, TEXT, drawable };
