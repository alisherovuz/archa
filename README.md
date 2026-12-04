# Archa 🎄 — "Mening archamda sening joying qayerda?"

A Telegram Mini App + bot. You decorate your New Year tree by answering 10 questions about yourself,
share the link, and friends guess your answers. The better they know you, the higher their glass bauble
hangs: 9–10 right and #1 → the hook under the star 👑, 7–8 → upper branches, 5–6 → lower branches,
under 5 → stuck in the gift box 📦. Friends leave a New Year wish inside their bauble; the owner gets a
bot message every time someone lands on the tree.

Uzbek (casual, written natively), Russian and English. 30-question bank in `public/questions.js`.

## How it fits together
- `src/server.js` — Node HTTP server: API, static files, bot webhook. Scoring is server-side; a friend can
  answer each question once, in order, and only once per tree.
- `src/telegram.js` — validates Telegram `initData` (HMAC with the bot token) and calls the Bot API.
- `src/db.js` — Postgres schema (created automatically on start).
- `public/` — the Mini App: `tree.js` (SVG tree, lights, decorations, baubles, animations), `app.js`
  (screens), `i18n.js`, `sound.js` (synth sounds, no audio files), `questions.js`.
- Sharing: the app draws a picture card, uploads it, and the bot prepares a message
  (`savePreparedInlineMessage`) that opens Telegram's own share sheet (`WebApp.shareMessage`).
  "Story'ga" posts the card to Telegram Stories (`WebApp.shareToStory`).
- `scripts/build-demo.js` → `dist/demo.html`: the whole app with a fake in-memory backend, for previews.

## Viloyatlar archasi (the regions' race)
One big tree for the whole country: each tree made and each game finished lights one light for the region of the person
who did it, and the 14 regions hang on the tree as baubles by rank, the leader under the star. People pick their region
once (from a card under their tree, their result, or home); everything they already did is counted at that moment.
`src/regions.js` batches the lights every 10 s (two small queries, whatever the traffic); `public/regions.js` holds the
names; `GET /api/regions` is the race, `POST /api/region` picks. Tests: `node test/regions.test.js`.

## Launch checklist
1. **@BotFather**: `/newbot` → get `BOT_TOKEN`. Then `/newapp` → pick the bot, short name `archa`,
   Web App URL = your `APP_URL`. (Optional: `/setinline` is not needed.)
2. **Postgres**: create a database, set `DATABASE_URL`.
3. **Deploy** this folder (Node ≥ 20, `npm install`, `npm start`) with the variables from `.env.example`.
4. **Bot setup** (once, after the URL is live): `npm run setup` — sets the webhook, menu button and commands.
5. Open `https://t.me/<BOT_USERNAME>/archa` in Telegram.

The share link for a tree is `https://t.me/<BOT_USERNAME>/archa?startapp=<code>`.

## Local testing
```
DATABASE_URL=... DEV_AUTH=1 npm start
open http://localhost:3000/?dev=1&name=Nurbek        # owner
open http://localhost:3000/?dev=2&name=Aziz&t=CODE   # a friend
```

## Ideas for v2
- Group trees: add the bot to a class/group chat → one shared tree and leaderboard.
- 31 December midnight: every tree lights up, owners get a final ranking card to post.
- Premium tree themes and decorations for Telegram Stars.
