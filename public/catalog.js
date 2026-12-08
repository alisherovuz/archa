// What Archa sells, in one place for the server (src/pay.js, the bot) and the app (public/pay.js, the pickers).
//
// One payment opens a whole kind: all tree styles ("tree"), all premium card designs ("card"), or both ("everything",
// "pro"). Selling each style and design on its own (5 Dec, 17:37-19:xx) cut buyers from 27 to 8 per 1.5 hours, so it
// is back to one payment; asking for one style or design ('tree:olov') sells its whole kind. Bundles always cover what
// is added later. Inviting 5 friends opens all styles and all designs for free.
// The tiers below only order the styles and designs; prices live in the settings table (/pay price), no deploy.
(function (root) {
  // index = the style's number on the tree (public/tree.js SKINS, tree_skins.skin); 0 is the free classic green
  var TREES = [
    { id: 'classic', tier: 0 },
    { id: 'atlas', tier: 2 }, { id: 'qor', tier: 1 }, { id: 'sakura', tier: 2 }, { id: 'tun', tier: 2 }, { id: 'konfet', tier: 1 },
    { id: 'paxta', tier: 1 }, { id: 'shokolad', tier: 1 }, { id: 'anor', tier: 2 }, { id: 'olov', tier: 2 }, { id: 'shimol', tier: 3 }, { id: 'saroy', tier: 3 }
  ];
  // in the order the bot numbers them (1-12); tier 0 is free
  var CARDS = [
    { id: 'night', tier: 0 }, { id: 'red', tier: 0 }, { id: 'snow', tier: 0 },
    { id: 'archa', tier: 1 }, { id: 'salyut', tier: 1 }, { id: 'ayoz', tier: 1 }, { id: 'pryanik', tier: 1 },
    { id: 'gold', tier: 2 }, { id: 'atlas', tier: 2 }, { id: 'samarqand', tier: 2 }, { id: 'zumrad', tier: 2 }, { id: 'olmos', tier: 2 }
  ];
  var PRICES = { tree: 5000, card: 5000, pro: 10000, retry: 4000 }; // retry: one more go on one tree (8 Dec)
  var FRIENDS = 5;        // friends who opened your invite link: all styles and all designs open free
  var FREE_TIER = 3;      // every tier

  var NAMES = {
    uz: { tree: ['Klassik', 'Atlas', 'Qorli', 'Sakura', 'Tungi', 'Konfet', 'Paxta', 'Shokolad', 'Anor', 'Olov', 'Shimol', 'Saroy'],
      card: { night: 'Tungi qishloq', red: 'Qizil bayram', snow: 'Oq qor', archa: 'Archa', salyut: 'Salyut', ayoz: 'Ayoz', pryanik: 'Pryanik', gold: 'Oltin', atlas: 'Atlas', samarqand: 'Samarqand', zumrad: 'Zumrad', olmos: 'Olmos' },
      oneTree: function (n) { return '«' + n + '» archa turi'; }, oneCard: function (n) { return '«' + n + '» tabriknomasi'; }, allTree: 'Barcha archa turlari', allCard: 'Barcha tabriknomalar', pro: 'Hammasi birga', retry: 'Yana bir urinish' },
    ru: { tree: ['Классика', 'Атлас', 'Снежная', 'Сакура', 'Ночная', 'Конфетная', 'Хлопок', 'Шоколад', 'Гранат', 'Огонь', 'Сияние', 'Дворец'],
      card: { night: 'Зимняя ночь', red: 'Красный праздник', snow: 'Белый снег', archa: 'Ёлка', salyut: 'Салют', ayoz: 'Мороз', pryanik: 'Пряник', gold: 'Золото', atlas: 'Атлас', samarqand: 'Самарканд', zumrad: 'Изумруд', olmos: 'Бриллиант' },
      oneTree: function (n) { return 'Ёлка «' + n + '»'; }, oneCard: function (n) { return 'Открытка «' + n + '»'; }, allTree: 'Все виды ёлок', allCard: 'Все открытки', pro: 'Всё вместе', retry: 'Ещё одна попытка' },
    en: { tree: ['Classic', 'Atlas', 'Snowy', 'Sakura', 'Night', 'Candy', 'Cotton', 'Chocolate', 'Pomegranate', 'Fire', 'Aurora', 'Palace'],
      card: { night: 'Winter night', red: 'Festive red', snow: 'White snow', archa: 'Archa', salyut: 'Fireworks', ayoz: 'Frost', pryanik: 'Gingerbread', gold: 'Gold', atlas: 'Atlas', samarqand: 'Samarkand', zumrad: 'Emerald', olmos: 'Diamond' },
      oneTree: function (n) { return n + ' tree style'; }, oneCard: function (n) { return n + ' card design'; }, allTree: 'All tree styles', allCard: 'All card designs', pro: 'Everything', retry: 'One more try' }
  };

  function treeIndex(id) { for (var i = 0; i < TREES.length; i++) { if (TREES[i].id === id) { return i; } } return -1; }
  function cardOf(id) { for (var i = 0; i < CARDS.length; i++) { if (CARDS[i].id === id) { return CARDS[i]; } } return null; }

  /** 'pro' | 'tree' | 'card' (bundles) | 'tree:<style id>' | 'card:<design id>' → what it is, or null. */
  function parse(item) {
    item = String(item || '');
    // 'retry' is one more go on one tree: bought again each time, never "owned" (src/pay.js keeps the count)
    if (item === 'pro' || item === 'tree' || item === 'card' || item === 'retry') { return { kind: 'bundle', item: item }; }
    var m = /^(tree|card):([a-z]+)$/.exec(item);
    if (!m) { return null; }
    if (m[1] === 'tree') { var i = treeIndex(m[2]); return i > 0 ? { kind: 'tree', item: item, id: m[2], idx: i, tier: TREES[i].tier } : null; }
    var c = cardOf(m[2]);
    return c && c.tier > 0 ? { kind: 'card', item: item, id: c.id, tier: c.tier } : null;
  }
  /** What is actually sold for an item: one style or design sells its whole kind. */
  function sellAs(item) { var p = parse(item); return !p ? 'pro' : p.kind === 'bundle' ? p.item : p.kind; }
  /** The price of what an item sells as. */
  function price(item, prices) {
    var P = prices || PRICES, b = sellAs(item);
    return Number(P[b] != null ? P[b] : PRICES[b]);
  }
  function name(item, lang) {
    var L = NAMES[lang] || NAMES.uz, p = parse(item);
    if (!p) { return String(item); }
    if (p.kind === 'tree') { return L.oneTree(L.tree[p.idx]); }
    if (p.kind === 'card') { return L.oneCard(L.card[p.id]); }
    return item === 'pro' ? L.pro : item === 'retry' ? L.retry : item === 'tree' ? L.allTree : L.allCard;
  }
  /** Is this tree style / card design open for someone who bought `owned` (a set or array of items) with `friends` invited? */
  function opens(item, owned, friends) {
    var p = parse(item), has = function (x) { return owned && (owned.has ? owned.has(x) : owned.indexOf(x) >= 0); };
    if (!p) { return false; }
    if (has('pro') || has(item)) { return true; }
    if (p.kind === 'bundle') { return false; }
    if (has(p.kind)) { return true; }
    return p.tier <= FREE_TIER && (friends || 0) >= FRIENDS;
  }

  var api = { TREES: TREES, CARDS: CARDS, PRICES: PRICES, FRIENDS: FRIENDS, FREE_TIER: FREE_TIER, NAMES: NAMES,
    parse: parse, sellAs: sellAs, price: price, name: name, opens: opens, treeIndex: treeIndex, cardOf: cardOf };
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.ArchaShop = api; }
})(typeof window !== 'undefined' ? window : this);
