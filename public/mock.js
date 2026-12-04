// Demo backend (no server, no Telegram): lets anyone try both sides of the game in a browser.
(function (root) {
  var Q = root.QUESTIONS;
  var trees = {}, uid = 1, pid = 100;
  var ME = { id: 1, name: 'Nurbek', lang: 'uz', langSet: false, canNotify: true, region: null };
  var myTree = null;
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(ids) { return ids.map(function (id) { return { q: id, a: rnd(Q.optionCount(id)) }; }); }
  function ids10() { return Q.list.map(function (q) { return q.id; }).sort(function () { return Math.random() - .5; }).slice(0, 10); }
  var FRIENDS = [['Aziz', 10, 'Yangi yilda hamma orzularing ushalsin! 🎆'], ['Malika', 8, 'Eng zo\'r do\'stimsan, shunday qol ❤️'], ['Jasur', 7, null], ['Dilnoza', 6, 'Ko\'proq sayohat qil ✈️'], ['Sardor', 5, null], ['Kamola', 3, 'Keyingi safar 10/10 qilaman 😅'], ['Bekzod', 2, null]];
  function seed(code, n) {
    trees[code].plays = FRIENDS.slice(0, n).map(function (f, i) { return { id: pid++, user: 1000 + i, name: f[0], score: f[1], wish: f[2], answers: [], finished: Date.now() - (n - i) * 60000 }; });
  }
  // a friend's tree to play on
  var friendCode = 'demoMalika';
  trees[friendCode] = { code: friendCode, owner: 2, ownerName: 'Malika', lang: 'uz', questions: pick(ids10()), plays: [] };
  seed(friendCode, 5); trees[friendCode].plays = trees[friendCode].plays.filter(function (p) { return p.name !== 'Malika'; });
  function board(t) {
    return t.plays.filter(function (p) { return p.finished; }).sort(function (a, b) { return b.score - a.score || a.finished - b.finished; })
      .map(function (p, i) { return { p: p, rank: i + 1 }; });
  }
  function view(t) {
    var isOwner = t.owner === ME.id, rows = board(t);
    var mine = t.plays.filter(function (p) { return p.user === ME.id; })[0];
    var meRow = rows.filter(function (r) { return r.p.user === ME.id; })[0];
    return {
      tree: { code: t.code, short: 48213, ownerName: t.ownerName, lang: t.lang, questions: t.questions.map(function (x) { return x.q; }), mine: isOwner ? t.questions.map(function (x) { return x.a; }) : undefined },
      isOwner: isOwner, link: 'https://t.me/archa_bot/archa?startapp=' + t.code,
      you: mine ? { progress: mine.answers.length, answers: mine.answers, score: mine.score, finished: !!mine.finished, wish: mine.wish, reply: mine.reply, rank: meRow && meRow.rank } : null,
      board: rows.map(function (r) { return { id: r.p.id, name: r.p.name, score: r.p.score, rank: r.rank, you: r.p.user === ME.id, hasWish: !!r.p.wish, wish: isOwner || r.p.user === ME.id ? r.p.wish : undefined, reply: r.p.reply }; })
    };
  }
  function ok(v) { return new Promise(function (r) { setTimeout(function () { r(JSON.parse(JSON.stringify(v))); }, 120); }); }
  function err(s) { var e = new Error('x'); e.status = s; return Promise.reject(e); }
  root.ArchaMock = {
    friendCode: friendCode,
    me: function () { return ok({ user: ME, tree: myTree, bot: 'archa_bot', link: 'https://t.me/archa_bot/archa' }); },
    notifyOk: function () { return ok({ ok: true }); },
    event: function () { return ok({ ok: true }); },
    lang: function (l) { ME.lang = l; ME.langSet = true; return ok({ ok: true }); },
    create: function (b) {
      var code = 'demo' + (uid++);
      trees[code] = { code: code, owner: ME.id, ownerName: b.name, lang: b.lang, questions: b.answers, plays: [] };
      seed(code, 7); myTree = code; return ok({ code: code });
    },
    tree: function (c) { return trees[c] ? ok(view(trees[c])) : err(404); },
    start: function (c) {
      var t = trees[c]; if (!t) { return err(404); } if (t.owner === ME.id) { return err(403); }
      var p = t.plays.filter(function (x) { return x.user === ME.id; })[0];
      if (!p) { p = { id: pid++, user: ME.id, name: ME.name, score: 0, answers: [], wish: null, finished: 0 }; t.plays.push(p); }
      return ok({ questions: t.questions.map(function (x) { return x.q; }), progress: p.answers.length, score: p.score, finished: !!p.finished });
    },
    answer: function (c, i, o) {
      var t = trees[c], p = t.plays.filter(function (x) { return x.user === ME.id; })[0];
      if (!p || p.finished || p.answers.length !== i) { return err(409); }
      var right = t.questions[i].a, correct = o === right;
      p.answers.push(o); if (correct) { p.score++; }
      var out = { correct: correct };
      if (p.answers.length === 10) { p.finished = Date.now(); var v = view(t); out.result = { score: v.you.score, rank: v.you.rank, total: v.board.length }; }
      return ok(out);
    },
    wish: function (c, text) { var p = trees[c].plays.filter(function (x) { return x.user === ME.id; })[0]; if (p && !p.wish && text) { p.wish = text; } return ok({ ok: true }); },
    reply: function (c, id, text) { trees[c].plays.forEach(function (p) { if (p.id === id) { p.reply = text; } }); return ok({ ok: true, delivered: true }); },
    setAnswers: function (c, a) {
      var t = trees[c]; t.questions.forEach(function (x, i) { x.a = a[i]; });
      t.plays.forEach(function (p) { if (p.answers.length) { p.score = p.answers.filter(function (o, k) { return o === t.questions[k].a; }).length; } });
      return ok({ ok: true });
    },
    del: function (c) { delete trees[c]; myTree = null; return ok({ ok: true }); },
    image: function () { return ok({ id: 'demo', url: '' }); },
    share: function () { return err(501); },
    // the regions' race, with made-up numbers that tick up while the demo is open
    regions: function () {
      RL.forEach(function (r) { if (Math.random() < .5) { r.n += 1 + rnd(Math.max(2, Math.round(r.n / 400))); } });
      var list = RL.filter(function (r) { return r.id !== 15; }).map(function (r) { return { id: r.id, n: r.n }; }).sort(function (a, b) { return b.n - a.n || a.id - b.id; });
      list.forEach(function (r, i) { r.rank = i + 1; });
      var ab = RL.filter(function (r) { return r.id === 15; })[0].n;
      return ok({ list: list, abroad: ab, total: list.reduce(function (s, r) { return s + r.n; }, ab), at: Date.now() });
    },
    setRegion: function (id) {
      var first = !ME.region; ME.region = id;
      var add = first ? 12 : 0; RL.forEach(function (r) { if (r.id === id) { r.n += add; } });
      return ArchaMock.regions().then(function (b) { return { ok: true, first: first, added: add, board: b }; });
    }
  };
  var RL = [[1, 48210], [2, 21980], [3, 30415], [4, 12840], [5, 33870], [6, 9120], [7, 15460], [8, 24310], [9, 7980], [10, 26750], [11, 8840], [12, 29660], [13, 6110], [14, 19230], [15, 5340]].map(function (x) { return { id: x[0], n: x[1] }; });
})(window);
