// The picture at the top of a tree posted in a channel: a big glowing tree and "how well do you know me?" with the
// owner's name. Drawn in the card worker (src/cardworker.js), 1280×960, so it fills a channel post edge to edge.
'use strict';

const W = 1280, H = 960;

const TEXT = {
  uz: { title: 'Meni qanchalik yaxshi bilasiz?', pill: "10 ta savol · 1 daqiqa", tap: "O'ynash uchun pastdagi tugmani bosing" },
  ru: { title: 'Насколько хорошо вы меня знаете?', pill: '10 вопросов · 1 минута', tap: 'Чтобы сыграть, нажмите кнопку ниже' },
  en: { title: 'How well do you know me?', pill: '10 questions · 1 minute', tap: 'Tap the button below to play' }
};

/** Names come in every style Telegram allows (𝑽𝒂𝒇𝒐, emoji, decorations). Keep what the fonts can draw. */
function drawable(s) {
  const t = String(s || '').normalize('NFKC')
    .replace(/[^\p{Script=Latin}\p{Script=Cyrillic}0-9 .,'ʻʼ‘’`\-_!?&()]/gu, '')
    .replace(/\s+/g, ' ').trim();
  return [...t].slice(0, 24).join('');
}

function seeded(s) { return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

function wrap(x, text, max) {
  const words = text.split(' '), lines = [];
  let line = '';
  for (const w of words) {
    const tryLine = line ? line + ' ' + w : w;
    if (x.measureText(tryLine).width > max && line) { lines.push(line); line = w; } else { line = tryLine; }
  }
  if (line) { lines.push(line); }
  return lines;
}

function star5(x, cx, cy, r1, r2) {
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / 5;
    x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  x.closePath();
}

function glowDot(x, cx, cy, r, rgb, a) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r * 4);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.25, `rgba(${rgb},${a * 0.55})`); g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r * 4, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.arc(cx, cy, r * 0.55, 0, Math.PI * 2); x.fill();
}

function bauble(x, cx, cy, r, c1, c2) {
  x.save();
  x.shadowColor = c1; x.shadowBlur = r * 1.4;
  const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, c1); g.addColorStop(1, c2);
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.restore();
  x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.ellipse(cx - r * 0.35, cy - r * 0.42, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); x.fill();
}

/** st: { name, lang } */
function draw(x, st, mark) {
  const L = TEXT[st.lang] ? st.lang : 'uz', tx = TEXT[L], rnd = seeded(11);

  // night sky
  let g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#040b1d'); g.addColorStop(0.55, '#0b1f47'); g.addColorStop(1, '#10305f');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // a soft light behind the tree
  g = x.createRadialGradient(390, 470, 30, 390, 470, 620);
  g.addColorStop(0, 'rgba(255,214,120,.30)'); g.addColorStop(0.35, 'rgba(90,150,255,.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // aurora ribbon across the top right
  x.save(); x.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 3; k++) {
    g = x.createLinearGradient(560, 0, W, 300);
    g.addColorStop(0, 'rgba(60,255,190,0)'); g.addColorStop(0.5, `rgba(${k ? '120,140,255' : '60,255,190'},.10)`); g.addColorStop(1, 'rgba(60,255,190,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(520, 120 + k * 40);
    x.bezierCurveTo(760, 10 + k * 30, 980, 210 + k * 30, W, 60 + k * 50); x.lineTo(W, 150 + k * 50);
    x.bezierCurveTo(980, 300 + k * 30, 760, 100 + k * 30, 520, 200 + k * 40); x.closePath(); x.fill();
  }
  x.restore();
  // stars
  for (let i = 0; i < 170; i++) {
    const sx = rnd() * W, sy = rnd() * H * 0.8, r = rnd() < 0.08 ? 2.2 : 0.6 + rnd() * 1.2;
    x.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.65})`; x.beginPath(); x.arc(sx, sy, r, 0, Math.PI * 2); x.fill();
  }
  // snow on the ground
  g = x.createLinearGradient(0, 820, 0, H);
  g.addColorStop(0, '#dbe9ff'); g.addColorStop(1, '#9fbbe6');
  x.fillStyle = g; x.beginPath(); x.moveTo(0, 860); x.bezierCurveTo(300, 800, 560, 830, 760, 870); x.bezierCurveTo(1000, 905, 1150, 860, W, 880); x.lineTo(W, H); x.lineTo(0, H); x.closePath(); x.fill();
  x.fillStyle = 'rgba(16,48,95,.18)'; x.beginPath(); x.ellipse(390, 872, 230, 26, 0, 0, Math.PI * 2); x.fill();

  // the tree: five tiers, each a little wider and darker at the edges
  const cx = 390, top = 150, base = 820;
  // trunk and pot
  x.fillStyle = '#5b3417'; x.fillRect(cx - 26, base - 30, 52, 50);
  g = x.createLinearGradient(cx - 80, 0, cx + 80, 0); g.addColorStop(0, '#9c1d2a'); g.addColorStop(0.5, '#e0384a'); g.addColorStop(1, '#9c1d2a');
  x.fillStyle = g; x.beginPath(); x.moveTo(cx - 84, base + 4); x.lineTo(cx + 84, base + 4); x.lineTo(cx + 66, base + 66); x.lineTo(cx - 66, base + 66); x.closePath(); x.fill();
  x.fillStyle = '#ffc93c'; x.fillRect(cx - 88, base, 176, 12);
  const tiers = 5;
  x.save(); x.shadowColor = 'rgba(120,255,170,.35)'; x.shadowBlur = 40;
  for (let k = 0; k < tiers; k++) {
    const t0 = top + 40 + k * (base - top - 70) / tiers * 0.86, t1 = top + 40 + (k + 1) * (base - top - 70) / tiers + 26;
    const half = 70 + k * 58, y0 = k === 0 ? top + 20 : t0 - 30;
    g = x.createLinearGradient(cx - half, 0, cx + half, 0);
    g.addColorStop(0, '#0b4a2a'); g.addColorStop(0.45, '#22a35a'); g.addColorStop(0.55, '#1f9552'); g.addColorStop(1, '#0a4326');
    x.fillStyle = g; x.beginPath(); x.moveTo(cx, y0);
    x.quadraticCurveTo(cx + half * 0.55, (y0 + t1) / 2, cx + half, t1);
    for (let s = 6; s >= 0; s--) { const px = cx - half + (2 * half) * s / 6; x.quadraticCurveTo(px + half / 6, t1 + 16, px, t1); }
    x.quadraticCurveTo(cx - half * 0.55, (y0 + t1) / 2, cx, y0); x.closePath(); x.fill();
  }
  x.restore();
  // garlands: swooping strings of warm lights
  x.save(); x.globalCompositeOperation = 'lighter';
  const cols = ['255,214,90', '255,120,160', '120,220,255', '255,255,200', '180,140,255'];
  for (let k = 0; k < 4; k++) {
    const y = 300 + k * 128, half = 92 + k * 62;
    for (let i = 0; i <= 14; i++) {
      const u = i / 14, px = cx - half + 2 * half * u, py = y + Math.sin(u * Math.PI) * 34 + u * 26;
      glowDot(x, px, py, 4.2, cols[(i + k) % cols.length], 0.8);
    }
  }
  x.restore();
  // baubles
  const B = [['#ff4d5e', '#8a0f1d'], ['#ffd23f', '#a86d00'], ['#4da3ff', '#0d3d8a'], ['#c77dff', '#5a1a8a'], ['#ffffff', '#8aa3c9']];
  const spots = [[cx - 40, 270], [cx + 46, 330], [cx - 92, 400], [cx + 20, 430], [cx + 120, 470], [cx - 150, 520], [cx - 40, 545],
    [cx + 70, 580], [cx + 190, 610], [cx - 200, 650], [cx - 90, 680], [cx + 30, 700], [cx + 150, 730], [cx - 240, 760], [cx + 250, 770]];
  spots.forEach((p, i) => { const c = B[i % B.length]; bauble(x, p[0], p[1], 15 + (i % 3) * 3, c[0], c[1]); });
  // the star
  x.save(); x.globalCompositeOperation = 'lighter';
  g = x.createRadialGradient(cx, top + 10, 0, cx, top + 10, 150);
  g.addColorStop(0, 'rgba(255,230,140,.85)'); g.addColorStop(0.3, 'rgba(255,200,80,.25)'); g.addColorStop(1, 'rgba(255,200,80,0)');
  x.fillStyle = g; x.beginPath(); x.arc(cx, top + 10, 150, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(255,230,150,.35)'; x.lineWidth = 2;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.beginPath(); x.moveTo(cx + Math.cos(a) * 46, top + 10 + Math.sin(a) * 46); x.lineTo(cx + Math.cos(a) * (i % 2 ? 90 : 130), top + 10 + Math.sin(a) * (i % 2 ? 90 : 130)); x.stroke(); }
  x.restore();
  g = x.createLinearGradient(0, top - 40, 0, top + 50); g.addColorStop(0, '#fff6c2'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#f08c00');
  x.save(); x.shadowColor = 'rgba(255,200,60,.9)'; x.shadowBlur = 30; x.fillStyle = g; star5(x, cx, top + 10, 48, 20); x.fill(); x.restore();
  // a little falling snow over everything
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.5})`; x.beginPath(); x.arc(rnd() * W, rnd() * H, 1.2 + rnd() * 2.6, 0, Math.PI * 2); x.fill(); }

  // the words, on the right
  const tx0 = 730, tw = 500;
  let y = 196;
  if (mark) { x.drawImage(mark, tx0, y - 46, 58, 58); }
  x.fillStyle = 'rgba(255,255,255,.92)'; x.font = '900 40px Nunito'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  x.fillText('Archa', tx0 + (mark ? 72 : 0), y);
  y += 58;
  x.font = '900 72px Nunito';
  const lines = wrap(x, tx.title, tw);
  const lh = lines.length > 3 ? 74 : 84;
  if (lines.length > 3) { x.font = '900 62px Nunito'; }
  x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 18; x.fillStyle = '#ffffff';
  for (const ln of wrap(x, tx.title, tw)) { y += lh; x.fillText(ln, tx0, y); }
  x.restore();
  const name = drawable(st.name);
  if (name) {
    y += 86;
    let size = 68; x.font = `400 ${size}px Lobster`;
    while (x.measureText(name).width > tw && size > 36) { size -= 4; x.font = `400 ${size}px Lobster`; }
    g = x.createLinearGradient(0, y - size, 0, y + 6); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.45, '#ffd23f'); g.addColorStop(1, '#f08c00');
    x.save(); x.shadowColor = 'rgba(255,190,60,.55)'; x.shadowBlur = 24; x.fillStyle = g; x.fillText(name, tx0, y); x.restore();
  }
  // "10 questions · 1 minute"
  y += 62;
  x.font = '800 30px Nunito';
  const pw = x.measureText(tx.pill).width + 48;
  x.fillStyle = 'rgba(255,255,255,.13)'; x.beginPath(); x.roundRect(tx0, y, pw, 58, 29); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 2; x.stroke();
  x.fillStyle = '#ffffff'; x.fillText(tx.pill, tx0 + 24, y + 39);
  // "tap the button below"
  x.font = '800 28px Nunito'; x.fillStyle = '#ffd23f';
  const ty = 862, tl = wrap(x, tx.tap, tw - 50);
  tl.forEach((ln, i) => x.fillText(ln, tx0, ty - (tl.length - 1 - i) * 36));
  // a small arrow pointing down at the button
  const ax = tx0 + Math.min(tw - 30, x.measureText(tl[tl.length - 1]).width + 30), ay = ty - 12;
  x.strokeStyle = '#ffd23f'; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(ax, ay - 16); x.lineTo(ax, ay + 12); x.moveTo(ax - 11, ay + 1); x.lineTo(ax, ay + 12); x.lineTo(ax + 11, ay + 1); x.stroke();
}

module.exports = { W, H, draw, drawable, TEXT };
