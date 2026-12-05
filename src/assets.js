// Front-end assets built once at startup, kept in memory, pre-compressed.
// One JS bundle and one CSS file (fonts included, served from here, not Google), named by content hash
// so phones can cache them for a year; index.html itself is tiny and always revalidated.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const SCRIPTS = ['questions.js', 'regions.js', 'i18n.js', 'sound.js', 'tree.js', 'catalog.js', 'cardart.js', 'pay.js', 'moments.js', 'webads.js', 'app.js'];
const ADMIN_SCRIPTS = ['questions.js', 'admin.js', 'admin-web.js']; // the admin page is separate: players never download it
const YEAR = 'public, max-age=31536000, immutable';

function entry(buf, type, cache, brQuality) {
  const etag = '"' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '"';
  const compressible = /text|javascript|json|svg/.test(type);
  return {
    buf, type, cache, etag,
    gz: compressible ? zlib.gzipSync(buf, { level: 9 }) : null,
    br: compressible ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: brQuality || 11 } }) : null
  };
}

function build(publicDir) {
  const files = new Map(); // url path → entry
  const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 10);

  const js = Buffer.from(SCRIPTS.map((f) => fs.readFileSync(path.join(publicDir, f), 'utf8')).join('\n;\n'));
  const jsPath = `/b/${hash(js)}.js`;
  files.set(jsPath, entry(js, 'text/javascript; charset=utf-8', YEAR));

  // Nunito for the app: one variable file per alphabet that holds every weight (600–900 look exactly as before),
  // so a phone downloads one file instead of four and the page can ask for it before the text needs it.
  // It keeps the name 'Nunito', so app.css, the canvas drawings and the cards need no change.
  const varDir = path.dirname(require.resolve('@fontsource-variable/nunito/package.json'));
  const fontCss = fs.readFileSync(path.join(varDir, 'wght.css'), 'utf8')
    .replace(/'Nunito Variable'/g, "'Nunito'")
    .replace(/format\('woff2-variations'\)/g, "format('woff2')")
    .replace(/url\(\.\/files\//g, 'url(/fonts/');
  for (const f of fs.readdirSync(path.join(varDir, 'files'))) {
    if (/-wght-normal\.woff2$/.test(f)) { files.set('/fonts/' + f, entry(fs.readFileSync(path.join(varDir, 'files', f)), 'font/woff2', YEAR)); }
  }
  // the four fixed weights stay available: the landing page uses two, and a page saved on a phone before this asks for them
  const fontDir = path.dirname(require.resolve('@fontsource/nunito/package.json'));
  for (const f of fs.readdirSync(path.join(fontDir, 'files'))) {
    if (/-(600|700|800|900)-normal\.woff2$/.test(f)) {
      files.set('/fonts/' + f, entry(fs.readFileSync(path.join(fontDir, 'files', f)), 'font/woff2', YEAR));
    }
  }
  // greeting-card fonts: a classic serif and a handwritten one (Latin + Cyrillic), only fetched when a card is drawn
  const extra = [['playfair-display', 'Playfair Display', 800, ['latin', 'cyrillic']], ['lobster', 'Lobster', 400, ['latin', 'latin-ext', 'cyrillic']]];
  let extraCss = '';
  for (const [pkg, family, w, subsets] of extra) {
    const dir = path.join(path.dirname(require.resolve(`@fontsource/${pkg}/package.json`)), 'files');
    for (const sub of subsets) {
      const f = `${pkg}-${sub}-${w}-normal.woff2`;
      files.set('/fonts/' + f, entry(fs.readFileSync(path.join(dir, f)), 'font/woff2', YEAR));
      extraCss += `@font-face{font-family:'${family}';font-style:normal;font-weight:${w};font-display:swap;src:url(/fonts/${f}) format('woff2');unicode-range:${sub === 'cyrillic' ? 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' : sub === 'latin-ext' ? 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1EFF,U+20A0-20AB,U+20AD-20C0,U+2C60-2C7F,U+A720-A7FF' : 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'}}\n`;
    }
  }
  const css = Buffer.from(fontCss + '\n' + extraCss + fs.readFileSync(path.join(publicDir, 'app.css'), 'utf8'));
  const cssPath = `/b/${hash(css)}.css`;
  files.set(cssPath, entry(css, 'text/css; charset=utf-8', YEAR));

  let html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  html = html
    .replace(/[ \t]*<link rel="preconnect"[^\n]*\n/g, '')
    .replace(/[ \t]*<link href="https:\/\/fonts\.googleapis\.com[^\n]*\n/g, '')
    .replace('<link rel="stylesheet" href="app.css">',
      `<link rel="preload" href="/fonts/nunito-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="${cssPath}">`);
  for (const f of SCRIPTS) { html = html.replace(new RegExp(`[ \\t]*<script src="${f.replace('.', '\\.')}"><\\/script>\\n?`), ''); }
  html = html.replace('</body>', `  <script src="${jsPath}"></script>\n</body>`);
  const page = entry(Buffer.from(html), 'text/html; charset=utf-8', 'no-cache');
  files.set('/', page);
  files.set('/index.html', page);
  files.set('/play', page);
  files.set('/tabrik', page); // the greeting-card maker on the website // the game's own address on archa.site (the root there is the landing page)
  // the service worker: shows the last good page when the network or the hosting's front door is briefly down
  files.set('/sw.js', entry(fs.readFileSync(path.join(publicDir, 'sw.js')), 'text/javascript; charset=utf-8', 'no-cache'));
  // archa.site's front page: a plain product page; the game itself lives at /play
  const landing = entry(fs.readFileSync(path.join(publicDir, 'landing.html')), 'text/html; charset=utf-8', 'no-cache');

  const ajs = Buffer.from(ADMIN_SCRIPTS.map((f) => fs.readFileSync(path.join(publicDir, f), 'utf8')).join('\n;\n'));
  const ajsPath = `/b/${hash(ajs)}.js`;
  files.set(ajsPath, entry(ajs, 'text/javascript; charset=utf-8', YEAR));
  const adminHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>Archa admin</title><link rel="icon" href="/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="${cssPath}"></head><body class="mode-admin web-admin"><div id="app"></div>
<script src="${ajsPath}"></script></body></html>`;
  const adminPage = entry(Buffer.from(adminHtml), 'text/html; charset=utf-8', 'no-store');
  files.set('/admin', adminPage);
  files.set('/admin/', adminPage);
  // pictures and icons (logo, mark, og image, landing screenshots): read once, kept in memory, cached by phones for
  // a day and revalidated with an ETag (a 304 has no body). Before, each one was read from disk on every request
  // and phones asked for it again every 5 minutes.
  const STATIC = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };
  const walk = (dir, base) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) { walk(path.join(dir, d.name), base + d.name + '/'); continue; }
      const type = STATIC[path.extname(d.name).toLowerCase()];
      if (type && !files.has(base + d.name)) { files.set(base + d.name, entry(fs.readFileSync(path.join(dir, d.name)), type, 'public, max-age=86400')); }
    }
  };
  walk(publicDir, '/');
  return { files, jsPath, cssPath, landing };
}

/** Sends a built asset, compressed if the phone accepts it, or 304 when it already has it. */
function serve(req, res, e) {
  if (req.headers['if-none-match'] === e.etag) { res.writeHead(304, { etag: e.etag, 'cache-control': e.cache }); return res.end(); }
  const acc = String(req.headers['accept-encoding'] || '');
  const [body, enc] = e.br && /\bbr\b/.test(acc) ? [e.br, 'br'] : e.gz && /\bgzip\b/.test(acc) ? [e.gz, 'gzip'] : [e.buf, null];
  const h = { 'content-type': e.type, 'content-length': body.length, 'cache-control': e.cache, etag: e.etag, vary: 'accept-encoding' };
  if (enc) { h['content-encoding'] = enc; }
  res.writeHead(200, h);
  res.end(body);
}

module.exports = { build, serve, entry };
