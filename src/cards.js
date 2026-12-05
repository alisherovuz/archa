// Draws greeting cards on the server (the bot sends them as photos). Same drawing code as the website.
const path = require('path');
const fs = require('fs');
const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const Art = require('../public/cardart.js');

const FONT_DIR = path.join(__dirname, '..', 'fonts');
for (const f of fs.readdirSync(FONT_DIR)) {
  if (!f.endsWith('.ttf')) { continue; }
  const family = f.startsWith('nunito') ? 'Nunito' : f.startsWith('playfair') ? 'Playfair Display' : 'Lobster';
  GlobalFonts.registerFromPath(path.join(FONT_DIR, f), family);
}
let markP = null;
const mark = () => (markP || (markP = loadImage(fs.readFileSync(path.join(__dirname, '..', 'public', 'mark.svg'))).catch(() => null)));

/** The finished card, 1080×1920 JPEG. */
async function cardJpeg(st) {
  const c = createCanvas(Art.W, Art.H);
  Art.draw(c.getContext('2d'), Art.W, Art.H, st, st.design === 'archa' ? await mark() : null);
  return c.encode('jpeg', 88);
}
/** All designs side by side with numbers, premium ones with their price (tags: { 1: '5 000', 2: '7 000' }). */
async function pickerJpeg(tags) {
  const cols = Art.PICK_COLS, rows = Math.ceil(Art.DESIGNS.length / cols), w = 1080, tw = (w - 16 * (cols + 1)) / cols;
  const h = Math.round(16 * (rows + 1) + tw * 16 / 9 * rows);
  const c = createCanvas(w, h);
  Art.drawPicker(c.getContext('2d'), w, h, tags, await mark());
  return c.encode('jpeg', 85);
}
/** The same card in the 3 fonts, side by side, for choosing the lettering. */
async function fontsJpeg(st, labels) {
  const one = 360, h = 640, c = createCanvas(one * 3 + 32, h + 76);
  const x = c.getContext('2d');
  x.fillStyle = '#0b1a33'; x.fillRect(0, 0, c.width, c.height);
  const m = st.design === 'archa' ? await mark() : null;
  Art.FONTS.forEach((f, i) => {
    const sub = createCanvas(one, h);
    Art.draw(sub.getContext('2d'), one, h, Object.assign({}, st, { font: f }), m);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.drawImage(sub, 8 + i * (one + 8), 8);
    x.fillStyle = '#ffc93c'; x.font = '900 30px Nunito'; x.textAlign = 'center';
    x.fillText((labels || ['1', '2', '3'])[i], 8 + i * (one + 8) + one / 2, h + 52);
  });
  return c.encode('jpeg', 85);
}

/** The picture of a tree posted in a channel (src/chancard.js), 1280×960 JPEG. */
async function chanJpeg(st) {
  const C = require('./chancard');
  const c = createCanvas(C.W, C.H);
  C.draw(c.getContext('2d'), st, await mark());
  return c.encode('jpeg', 88);
}

/** The picture of a shared New Year letter box (src/boxcard.js), 1080×1350 JPEG. */
async function boxJpeg(st) {
  const B = require('./boxcard');
  const c = createCanvas(B.W, B.H);
  B.draw(c.getContext('2d'), st);
  return c.encode('jpeg', 88);
}

module.exports = { cardJpeg, pickerJpeg, fontsJpeg, chanJpeg, boxJpeg, Art };
