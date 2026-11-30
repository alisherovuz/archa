// Front-end assets built once at startup, kept in memory, pre-compressed.
// One JS bundle and one CSS file (fonts included, served from here, not Google), named by content hash
// so phones can cache them for a year; index.html itself is tiny and always revalidated.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const SCRIPTS = ['questions.js', 'i18n.js', 'sound.js', 'tree.js', 'app.js'];
const ADMIN_SCRIPTS = ['questions.js', 'admin.js', 'admin-web.js']; // the admin page is separate: players never download it
const WEIGHTS = [600, 700, 800, 900];
const YEAR = 'public, max-age=31536000, immutable';

function entry(buf, type, cache) {
  const etag = '"' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '"';
  const compressible = /text|javascript|json|svg/.test(type);
  return {
    buf, type, cache, etag,
    gz: compressible ? zlib.gzipSync(buf, { level: 9 }) : null,
    br: compressible ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }) : null
  };
}

function build(publicDir) {
  const files = new Map(); // url path → entry
  const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 10);

  const js = Buffer.from(SCRIPTS.map((f) => fs.readFileSync(path.join(publicDir, f), 'utf8')).join('\n;\n'));
  const jsPath = `/b/${hash(js)}.js`;
  files.set(jsPath, entry(js, 'text/javascript; charset=utf-8', YEAR));

  const fontDir = path.dirname(require.resolve('@fontsource/nunito/package.json'));
  const fontCss = WEIGHTS.map((w) => fs.readFileSync(path.join(fontDir, `${w}.css`), 'utf8')).join('\n')
    .replace(/url\(\.\/files\//g, 'url(/fonts/');
  for (const f of fs.readdirSync(path.join(fontDir, 'files'))) {
    if (/-(600|700|800|900)-normal\.woff2$/.test(f)) {
      files.set('/fonts/' + f, entry(fs.readFileSync(path.join(fontDir, 'files', f)), 'font/woff2', YEAR));
    }
  }
  const css = Buffer.from(fontCss + '\n' + fs.readFileSync(path.join(publicDir, 'app.css'), 'utf8'));
  const cssPath = `/b/${hash(css)}.css`;
  files.set(cssPath, entry(css, 'text/css; charset=utf-8', YEAR));

  let html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  html = html
    .replace(/[ \t]*<link rel="preconnect"[^\n]*\n/g, '')
    .replace(/[ \t]*<link href="https:\/\/fonts\.googleapis\.com[^\n]*\n/g, '')
    .replace('<link rel="stylesheet" href="app.css">',
      `<link rel="preload" href="/fonts/nunito-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="${cssPath}">`);
  for (const f of SCRIPTS) { html = html.replace(new RegExp(`[ \\t]*<script src="${f.replace('.', '\\.')}"><\\/script>\\n?`), ''); }
  html = html.replace('</body>', `  <script src="${jsPath}"></script>\n</body>`);
  const page = entry(Buffer.from(html), 'text/html; charset=utf-8', 'no-cache');
  files.set('/', page);
  files.set('/index.html', page);
  files.set('/play', page); // the game's own address on archa.site (the root there is the landing page)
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

module.exports = { build, serve };
