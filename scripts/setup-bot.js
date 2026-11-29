// One-time bot setup: webhook, menu button and commands. Run after deploy: npm run setup
const tg = require('../src/telegram');
const APP_URL = (process.env.APP_URL || '').replace(/\/$/, '');
const SECRET = process.env.WEBHOOK_SECRET;
(async () => {
  if (!APP_URL || !SECRET || !process.env.BOT_TOKEN) { console.error('Set BOT_TOKEN, APP_URL and WEBHOOK_SECRET first'); process.exit(1); }
  console.log(await tg.call('setWebhook', { url: `${APP_URL}/bot/${SECRET}`, secret_token: SECRET, allowed_updates: ['message'] }));
  console.log(await tg.call('setChatMenuButton', { menu_button: { type: 'web_app', text: '🎄 Archa', web_app: { url: `${APP_URL}/` } } }));
  console.log(await tg.call('setMyCommands', { commands: [{ command: 'start', description: '🎄 Archani ochish' }] }));
  console.log(await tg.call('setMyCommands', { language_code: 'ru', commands: [{ command: 'start', description: '🎄 Открыть ёлку' }] }));
  console.log(await tg.call('setMyCommands', { language_code: 'en', commands: [{ command: 'start', description: '🎄 Open the tree' }] }));
})();
