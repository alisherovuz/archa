// Builds dist/demo.html: the whole Mini App in one file with an in-memory backend, for previews outside Telegram.
const fs = require('fs'), path = require('path');
const P = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const js = ['questions.js', 'regions.js', 'i18n.js', 'sound.js', 'tree.js', 'cardart.js', 'mock.js', 'app.js'].map(P).join('\n;\n');
const html = `<!DOCTYPE html>
<html lang="uz"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<title>Archa 🎄 demo</title>
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&display=swap" rel="stylesheet">
<style>${P('app.css')}</style></head>
<body><div id="sky"></div><canvas id="snow"></canvas><div id="app"></div>
<script>window.ARCHA_DEMO = true;</script>
<script>{${js.replace(/<\/script/gi, '<\\/script')}}</script>
</body></html>`;
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'dist', 'demo.html'), html);
console.log('dist/demo.html', (html.length / 1024).toFixed(0) + ' KB');
