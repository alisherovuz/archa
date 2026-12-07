// MOVING=1: the app is being moved to another server. Nothing of the game runs here (no bot, no jobs, no writes):
// only the database export answers (src/export.js), so the last copy is taken from a database that no longer
// changes. Players get a short "back in a few minutes" page. Telegram keeps the bot's updates while nobody fetches
// them, and the new server picks them up when it starts. Start: set MOVING=1; the new server takes over after.
const http = require('http');
if (!process.env.EXPORT_CONNS) { process.env.EXPORT_CONNS = '4'; } // nothing else uses the database now
const exporter = require('./export');

const PORT = Number(process.env.PORT || 3000);
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Archa</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1a33;color:#fff;
font:600 18px/1.5 system-ui,sans-serif;text-align:center;padding:24px}b{font-size:56px;display:block}p{max-width:340px;margin:8px auto;opacity:.92}</style></head>
<body><div><b>🎄</b><p>Archa yangi serverga ko'chyapti. Bir necha daqiqada qaytamiz!</p><p>Archa переезжает на новый сервер. Вернёмся через несколько минут!</p>
<p>Archa is moving to a new server. Back in a few minutes!</p></div><script>setTimeout(function(){location.reload()},60000)</script></body></html>`;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && await exporter.handle(req, res, url)) { return; }
  } catch (e) { console.warn('[moving]', e.message); }
  // the host checks that a new version answers before it switches traffic over: the health route and the page say 200
  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"moving":true}'); }
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/bot/')) {
    res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '120', 'cache-control': 'no-store' });
    return res.end('{"error":"moving to a new server, back in a few minutes"}');
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGE);
}).listen(PORT, () => console.log(`[moving] MOVING=1: game off, export ${exporter.on ? 'on' : 'OFF (no EXPORT_TOKEN)'}, listening on :${PORT}`));
