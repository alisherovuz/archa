// UI texts. Uzbek is written in the casual "sen" voice young people use, not translated.
(function (root) {
  var S = {
    uz: {
      'home.title': 'Yangi yil archangda<br><b>kim eng tepada?</b>',
      'home.sub': 'Archangni bezat, do\'stlaringga yubor. Kim seni yaxshiroq bilsa — o\'sha tepaga chiqadi ⭐',
      'home.cta': 'Archamni bezash 🎄', 'home.time': '1 daqiqa · o\'zing haqingda 10 ta savol',
      's1': 'Archangni bezat', 's1d': '10 ta savolga javob ber — har biri bitta bezak.',
      's2': 'Do\'stlarga yubor', 's2d': 'Guruh, kanal yoki story — qayerga xohlasang.',
      's3': 'Kim tepada?', 's3d': 'Seni qanchalik yaxshi bilsa, o\'yinchog\'i shuncha baland 🎄',
      'name.label': 'Archangdagi isming', 'name.next': 'Davom etish',
      'create.badge': 'BEZAK {i}/10', 'create.hint': 'Rostini ayt — do\'stlaring topishi kerak 😉', 'create.swap': 'Boshqa savol 🔄',
      'create.done': 'Zo\'r! Archa tayyor…', 'create.done2': '…faqat do\'stlar yetishmayapti 🎄',
      'owner.title': '{n}ning archasi', 'owner.empty': 'Hali hech kim yo\'q. Havolani yubor — archang to\'lsin 🎄',
      'owner.share': 'Do\'stlarga yuborish 📨', 'owner.story': 'Story\'ga 📱', 'owner.copy': 'Havola 🔗', 'copied': 'Nusxalandi ✅',
      'owner.board': 'Kim tepada? 🏆', 'owner.down': 'Archani olib tashlash',
      'down.confirm': 'Archani olib tashlaysanmi? Undagi hamma o\'yinchoqlar ham ketadi.', 'down.keep': 'Qolsin', 'down.yes': 'Olib tashlash',
      'friend.invite': '<b>{n}</b> seni archasiga taklif qildi 🎄', 'friend.sub': '10 ta savol. {n}ni qanchalik bilasan? Tepaga chiqa olasanmi? ⭐',
      'friend.top': 'Hozir tepada: <b>{p}</b> 👑', 'friend.nobody': 'Hali hech kim chiqmagan — birinchi bo\'l!', 'friend.start': 'Boshladik! 🚀',
      'q.badge': 'SAVOL {i}/10', 'right': 'To\'g\'ri! ✨', 'wrong': 'Yo\'q-e 😅',
      'r.star': 'Eng tepadasan! ⭐', 'r.starSub': '{n}ni hammadan yaxshi bilasan 👑',
      'r.upper': 'Archaning yuqorisidasan! 🎄', 'r.upperSub': 'Haqiqiy yaqin do\'st ekansan 🤝',
      'r.lower': 'Pastki shoxlardasan 🌲', 'r.lowerSub': 'Yomon emas! Lekin {n} bilan ko\'proq choy ichish kerak ☕',
      'r.box': 'Qutida qolding 📦', 'r.boxSub': '{n} haqida hali ko\'p narsani bilmas ekansan 😅',
      'r.score': '{s}/10 to\'g\'ri · {r}-o\'rin',
      'wish.title': '{n}ga Yangi yil tilagi qoldir 💌', 'wish.ph': 'Masalan: Yangi yilda orzularing ushalsin! ✨', 'wish.send': 'Ilib qo\'yish 💌', 'wish.skip': 'Keyinroq', 'wish.sent': 'Tilaging archaga ilindi 💌',
      'cta.own': 'Endi sen o\'z archangni bezat — ko\'ramiz, seni kim yaxshiroq biladi!', 'cta.make': 'Archamni bezash 🎄', 'cta.mine': 'Mening archam 🎄',
      'you': 'sen', 'noWish': 'Tilak qoldirmagan', 'played': 'Sen bu archada allaqachon borsan 🎄',
      'notfound': 'Bu archa topilmadi 🤷 Balki egasi olib tashlagandir.', 'error': 'Nimadir xato ketdi. Qaytadan urinib ko\'r.',
      'own': 'Bu sening archang 🎄', 'loading': 'Archa yuklanyapti…', 'storyText': 'Mening archamda sening joying qayerda? 🎄',
      'demo': 'Demo rejim — Telegram\'dan tashqarida', 'shareFallback': 'Havola nusxalandi — do\'stlaringga yubor ✅'
    },
    ru: {
      'home.title': 'Кто на верхушке<br><b>твоей новогодней ёлки?</b>',
      'home.sub': 'Наряди ёлку и отправь друзьям. Кто знает тебя лучше всех — окажется на самом верху ⭐',
      'home.cta': 'Нарядить ёлку 🎄', 'home.time': '1 минута · 10 вопросов о тебе',
      's1': 'Наряди ёлку', 's1d': 'Ответь на 10 вопросов — каждый ответ это игрушка.',
      's2': 'Отправь друзьям', 's2d': 'В группу, канал или сторис — куда хочешь.',
      's3': 'Кто наверху?', 's3d': 'Чем лучше тебя знают, тем выше их шарик 🎄',
      'name.label': 'Твоё имя на ёлке', 'name.next': 'Дальше',
      'create.badge': 'ИГРУШКА {i}/10', 'create.hint': 'Отвечай честно — друзьям надо угадать 😉', 'create.swap': 'Другой вопрос 🔄',
      'create.done': 'Отлично! Ёлка готова…', 'create.done2': '…не хватает только друзей 🎄',
      'owner.title': 'Ёлка {n}', 'owner.empty': 'Пока никого. Отправь ссылку — пусть ёлка наполнится 🎄',
      'owner.share': 'Отправить друзьям 📨', 'owner.story': 'В сторис 📱', 'owner.copy': 'Ссылка 🔗', 'copied': 'Скопировано ✅',
      'owner.board': 'Кто наверху? 🏆', 'owner.down': 'Убрать ёлку',
      'down.confirm': 'Убрать ёлку? Все игрушки на ней тоже исчезнут.', 'down.keep': 'Оставить', 'down.yes': 'Убрать',
      'friend.invite': '<b>{n}</b> приглашает тебя на свою ёлку 🎄', 'friend.sub': '10 вопросов. Насколько хорошо ты знаешь {n}? Доберёшься до верхушки? ⭐',
      'friend.top': 'Сейчас наверху: <b>{p}</b> 👑', 'friend.nobody': 'Пока никого — будь первым!', 'friend.start': 'Поехали! 🚀',
      'q.badge': 'ВОПРОС {i}/10', 'right': 'Верно! ✨', 'wrong': 'Мимо 😅',
      'r.star': 'Ты на самой верхушке! ⭐', 'r.starSub': 'Ты знаешь {n} лучше всех 👑',
      'r.upper': 'Ты в верхней части ёлки! 🎄', 'r.upperSub': 'Настоящий близкий друг 🤝',
      'r.lower': 'Ты на нижних ветках 🌲', 'r.lowerSub': 'Неплохо! Но с {n} надо чаще пить чай ☕',
      'r.box': 'Ты остался в коробке 📦', 'r.boxSub': 'Похоже, ты ещё многого не знаешь о {n} 😅',
      'r.score': '{s}/10 верно · {r}-е место',
      'wish.title': 'Оставь {n} новогоднее пожелание 💌', 'wish.ph': 'Например: Пусть в новом году сбудутся все мечты! ✨', 'wish.send': 'Повесить 💌', 'wish.skip': 'Потом', 'wish.sent': 'Пожелание висит на ёлке 💌',
      'cta.own': 'Теперь наряди свою ёлку — посмотрим, кто знает тебя лучше!', 'cta.make': 'Нарядить ёлку 🎄', 'cta.mine': 'Моя ёлка 🎄',
      'you': 'ты', 'noWish': 'Без пожелания', 'played': 'Ты уже на этой ёлке 🎄',
      'notfound': 'Ёлка не найдена 🤷 Возможно, её убрали.', 'error': 'Что-то пошло не так. Попробуй ещё раз.',
      'own': 'Это твоя ёлка 🎄', 'loading': 'Загружаем ёлку…', 'storyText': 'Где твоё место на моей ёлке? 🎄',
      'demo': 'Демо-режим — вне Telegram', 'shareFallback': 'Ссылка скопирована — отправь друзьям ✅'
    },
    en: {
      'home.title': 'Who\'s at the top of<br><b>your New Year tree?</b>',
      'home.sub': 'Decorate your tree and send it to friends. Whoever knows you best makes it to the top ⭐',
      'home.cta': 'Decorate my tree 🎄', 'home.time': '1 minute · 10 questions about you',
      's1': 'Decorate your tree', 's1d': 'Answer 10 questions — each one hangs a decoration.',
      's2': 'Send it to friends', 's2d': 'A group, a channel or your story — anywhere.',
      's3': 'Who\'s on top?', 's3d': 'The better they know you, the higher their bauble 🎄',
      'name.label': 'Your name on the tree', 'name.next': 'Next',
      'create.badge': 'DECORATION {i}/10', 'create.hint': 'Be honest — your friends have to guess 😉', 'create.swap': 'Another question 🔄',
      'create.done': 'Perfect! The tree is ready…', 'create.done2': '…it just needs friends 🎄',
      'owner.title': '{n}\'s tree', 'owner.empty': 'Nobody yet. Send your link and watch your tree fill up 🎄',
      'owner.share': 'Send to friends 📨', 'owner.story': 'To story 📱', 'owner.copy': 'Link 🔗', 'copied': 'Copied ✅',
      'owner.board': 'Who\'s on top? 🏆', 'owner.down': 'Take my tree down',
      'down.confirm': 'Take your tree down? Everyone on it goes too.', 'down.keep': 'Keep it', 'down.yes': 'Take it down',
      'friend.invite': '<b>{n}</b> invited you to their tree 🎄', 'friend.sub': '10 questions. How well do you know {n}? Can you reach the top? ⭐',
      'friend.top': 'On top right now: <b>{p}</b> 👑', 'friend.nobody': 'Nobody yet — be the first!', 'friend.start': 'Let\'s go! 🚀',
      'q.badge': 'QUESTION {i}/10', 'right': 'Right! ✨', 'wrong': 'Nope 😅',
      'r.star': 'You\'re at the very top! ⭐', 'r.starSub': 'You know {n} better than anyone 👑',
      'r.upper': 'You\'re high up the tree! 🎄', 'r.upperSub': 'A true close friend 🤝',
      'r.lower': 'You\'re on the lower branches 🌲', 'r.lowerSub': 'Not bad! But you and {n} need more tea together ☕',
      'r.box': 'You\'re stuck in the box 📦', 'r.boxSub': 'Looks like there\'s a lot you don\'t know about {n} yet 😅',
      'r.score': '{s}/10 right · #{r}',
      'wish.title': 'Leave {n} a New Year wish 💌', 'wish.ph': 'E.g. May all your dreams come true this year! ✨', 'wish.send': 'Hang it 💌', 'wish.skip': 'Later', 'wish.sent': 'Your wish is on the tree 💌',
      'cta.own': 'Now decorate your own tree — let\'s see who knows you best!', 'cta.make': 'Decorate my tree 🎄', 'cta.mine': 'My tree 🎄',
      'you': 'you', 'noWish': 'No wish left', 'played': 'You\'re already on this tree 🎄',
      'notfound': 'This tree wasn\'t found 🤷 Maybe it was taken down.', 'error': 'Something went wrong. Try again.',
      'own': 'This is your tree 🎄', 'loading': 'Loading the tree…', 'storyText': 'Where\'s your spot on my tree? 🎄',
      'demo': 'Demo mode — outside Telegram', 'shareFallback': 'Link copied — send it to your friends ✅'
    }
  };
  var lang = 'uz';
  root.I18N = {
    set: function (l) { lang = S[l] ? l : 'uz'; document.documentElement.lang = lang; },
    get: function () { return lang; },
    t: function (k, v) {
      var s = (S[lang] && S[lang][k]) || S.uz[k] || k;
      if (v) { for (var x in v) { s = s.split('{' + x + '}').join(v[x]); } }
      return s;
    }
  };
})(window);
