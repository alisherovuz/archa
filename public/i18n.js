// UI texts in Nurbek's voice: plain, short, peer to peer, one emoji at most, a ;) now and then. Uzbek is written, not translated.
(function (root) {
  var S = {
    uz: {
      'home.title': 'Yangi yil archangda<br><b>kim eng tepada?</b>',
      'home.sub': 'Archangni bezaysan, do\'stlaringga tashlaysan. Kim seni yaxshiroq bilsa, o\'sha tepaga chiqadi.',
      'home.qb': '🎅 Guruhda o\'ynash', 'home.cta': 'Archamni bezash 🎄', 'home.time': '1 daqiqa · o\'zing haqingda 10 tadan savol', 'home.tg': 'Telegramda o\'ynash', 'home.card': '🎁 Tabriknoma yasash', 'card.title': 'Tabriknoma', 'card.to': 'Kimga?', 'card.toPh': 'Ism', 'card.design': 'Dizayn', 'card.wish': 'Tilak', 'card.own': 'O\'zim yozaman', 'card.ownPh': 'Tilagingizni yozing...', 'card.font': 'Yozuv', 'card.f.nunito': 'Oddiy', 'card.f.classic': 'Klassik', 'card.f.hand': 'Qo\'lyozma', 'card.from': 'Kimdan? (ixtiyoriy)', 'card.fromPh': 'Ismingiz', 'card.make': 'Tabriknoma tayyorlash 🎁', 'card.needTo': 'Kimga ekanini yozing', 'card.needWish': 'Tilagingizni yozing', 'card.d.night': 'Tungi qishloq', 'card.d.red': 'Qizil bayram', 'card.d.snow': 'Oq qor', 'card.d.gold': 'Oltin', 'card.d.atlas': 'Atlas', 'card.d.archa': 'Archa', 'card.lockTitle': 'Premium dizayn', 'card.lockSub': 'Oltin, Atlas va Archa dizaynlari Telegram botimizda. {n} ta do\'stingizni taklif qiling va ular sizniki.', 'card.lockTg': 'Telegramda ochish', 'card.lockNow': 'Hozir: {n}/{m}', 'card.lockShare': 'Archamni do\'stlarga yuborish', 'card.lockMake': 'Archa yasash', 'card.hello': 'Yangi yil muborak,', 'card.sign': 'Hurmat bilan, {n}', 'card.ready': '{n} uchun tabriknoma tayyor ✨', 'card.send': '📤 Yuborish', 'card.story': '📸 Storyga joylash', 'card.save': 'Rasmni saqlash', 'card.again': 'Yana tabrik', 'card.shareText': 'Yangi yil muborak! 🎄 Sen ham tabriknoma yasa: archa.site/tabrik', 'card.storyText': 'Tabriknomani shu yerda yasadim 🎄', 'tgc.owner': 'Do\'stlaring archangga chiqqanda Telegramda xabar ol', 'tgc.ownerN': '{n} do\'sting archangga chiqdi. Har yangisi haqida Telegramda xabar ol', 'tgc.friend': 'Natijang va archang Telegramda ham saqlansin', 'tgc.btn': 'Ulash', 'tgp.title': 'Natijangni yo\'qotma', 'tgp.sub': 'Telegramga ulang: natijang va archang saqlanadi, do\'stlaring o\'ynasa darhol xabar keladi.', 'tgp.btn': 'Telegramda saqlash', 'web.sendShort': 'Yuborish', 'igf.title': 'Archangni yaratish uchun 🎄', 'igf.sub': '{u} sahifasini Instagramda kuzatib qo\'ying ;)', 'igf.btn': 'Instagramda kuzatish', 'igf.go': 'Davom etish ✓', 'igf.back': 'Orqaga', 'web.copyShort': 'Havola', 'fstory.btn': '📸 Natijamni Storyga', 'fstory.title': 'Men {n}ni bilaman', 'fstory.sub': 'Sen-chi? Uning archasida o\'zingni sina', 'home.count': '{n} kishi allaqachon o\'ynadi', 'home.by': 'Nurbek Alisherov yasadi', 'home.ads': 'Reklama va hamkorlik', 'group.all': 'Hammasi · {k} kishi',
      's1': 'Archangni bezat', 's1d': '10 ta savol. Har bir javob bitta bezak bo\'lib osiladi.',
      's2': 'Do\'stlarga tashla', 's2d': 'Guruh, kanal, story. Qayerga xohlasang.',
      's3': 'Kim tepada?', 's3d': 'Nechta to\'g\'ri topsa, o\'yinchog\'i shuncha balandda. 10/10 yulduzning tagida turadi.',
      'tgl.title': 'Telegram', 'tgl.sub': 'Telegramda archang bo\'lsa, kir: o\'sha archa shu yerda ochiladi. Bu yerda qilganlaring ham saqlanadi.', 'tgl.login': 'Telegram bilan kirish', 'tgl.open': 'Telegramda ochish', 'tgl.have': 'Telegramda archang bormi? Kirish →', 'tgl.done': '✅ Kirdingiz', 'insta.shotHint': '📸 Skrinshot qiling', 'insta.shotDone': 'Skrinshot qildim ✓', 'insta.shot1': 'Pastdagi tugma → skrinshotni tanla', 'web.share': 'Boshqa joylarga yuborish', 'story.linkHere': '🔗 Havola shu yerda', 'insta.shareBtn': '📤 Instagram\'ga yuborish', 'insta.saveBtn': '💾 Rasmni saqlash', 'insta.close': 'Yopish', 'insta.holdHint': '👆 Rasmni bosib turing → «Saqlash»', 'insta.savedBtn': 'Saqladim ✓', 'insta.savedToast': '✅ Rasm saqlandi', 'web.hi': 'Salom! 🎄', 'web.name': 'Ismingiz', 'name.label': 'Archangda qanday ism tursin?', 'name.next': 'Davom',
      'create.badge': 'BEZAK {i}/{n}', 'create.hint': 'Rostini ayt. Do\'stlaring topishi kerak ;)', 'create.swap': 'Boshqa savol',
      'sec.ny': '🎄 Yangi yil', 'sec.ovqat': '🍽 Ovqat', 'sec.odat': '⏰ Odatlar', 'sec.xarakter': '🧠 Xarakter', 'sec.dost': '👯 Do\'stlik', 'sec.qiziqish': '🎧 Qiziqishlar', 'sec.agar': '🤔 Agar…',
      'fin.btn': 'Shu yerda tugatish 🏁', 'fin.title': 'Tugatasanmi?', 'fin.sub': 'Qolgan {k} ta savol noto\'g\'ri hisoblanadi. Keyin davom ettirib bo\'lmaydi.', 'fin.no': 'Davom etaman', 'fin.yes': 'Ha, tugatish',
      'count.title': 'Nechta savol bo\'lsin?', 'count.sub': 'Ko\'p savol, natija aniqroq. Kam savol, do\'stlar tezroq o\'ynaydi.', 'count.n10': 'Tez, 1 daqiqa', 'count.n15': 'O\'rtacha', 'count.n20': 'Kim seni rostdan biladi', 'count.own': 'Boshqa son: {a}–{b}', 'count.range': '{a} dan {b} gacha son yoz',
      'round.title': '{r}-raund 🎄', 'round.sub': 'Yangi savollar, o\'sha archa. Oldingi raund natijalari joyida qoladi.', 'round.btn': '🎄 {r}-raund: yangi savollar', 'round.chip': '{r}-raund', 'round.prev': '← {r}-raund natijalari', 'round.old': 'Bu {r}-raund natijalari. Hozir {n}-raund ketyapti.', 'round.toNew': '{n}-raundga o\'tish →', 'round.friend': '{n} yangi raund boshladi: savollar yangi 🎄', 'round.play': 'Yangi raundni o\'ynash',
      'swap.btn': '🔄 Savollarni almashtirish', 'swap.title': 'Yangi savollar', 'swap.sub': 'Hali hech kim o\'ynamadi, shuning uchun savollarni bemalol almashtirsa bo\'ladi. Havola o\'sha-o\'sha.', 'swap.done': 'Savollar yangilandi ✨', 'swap.late': 'Kimdir o\'ynab bo\'ldi, endi almashtirib bo\'lmaydi. 2-raund qil ;)',
      'create.done': 'Archa tayyor.', 'create.done2': 'Faqat do\'stlar yetishmayapti ;)',
      'owner.title': '{n}ning archasi', 'owner.empty': 'Hozircha bo\'sh. Havolani tashla, archang to\'lsin.',
      'owner.share': 'Do\'stlar va guruhlarga', 'owner.story': 'Telegram story', 'owner.copy': 'Havolani nusxalash', 'owner.web': 'Saytda ochish', 'copied': 'Nusxalandi',
      'owner.board': 'Kim tepada?', 'owner.down': 'Archani olib tashlash', 'owner.edit': 'Javoblarimni o\'zgartirish',
      'edit.title': 'Javoblaringni o\'zgartir', 'edit.note': 'Savollar o\'sha. Do\'stlaring archada qoladi, faqat ballari qaytadan sanaladi.', 'edit.save': 'Saqlash', 'edit.saved': 'Saqlandi. Hammaning bali yangilandi.',
      'down.confirm': 'Archani olib tashlaysanmi? Undagi hamma ketadi, qaytarib bo\'lmaydi.', 'down.keep': 'Qolsin', 'down.yes': 'Olib tashlash',
      'friend.invite': '<b>{n}</b> seni archasiga chaqirdi', 'friend.sub': '{q} ta savol. {n}ni qanchalik bilasan? Ko\'ramiz ;)',
      'friend.top': 'Hozir tepada: <b>{p}</b>', 'friend.nobody': 'Hali hech kim yo\'q. Birinchi bo\'l.', 'friend.start': 'Boshladik',
      'q.badge': 'SAVOL {i}/{n}', 'right': 'Topding ✨', 'wrong': 'Yo\'q-e 😅',
      'r.star': 'Eng tepadasan ⭐', 'r.starSub': '{n}ni hammadan yaxshi bilasan. Gap yo\'q.',
      'r.upper': 'Archaning yuqorisidasan', 'r.upperSub': 'Yaqin do\'st ekansan ;)',
      'r.mid': 'Archaning o\'rtasidasan', 'r.midSub': 'Yomon emas. Lekin {n} bilan ko\'proq choy ichish kerak.',
      'r.low': 'Pastki shoxdasan', 'r.lowSub': '{n}ni hali unchalik tanimas ekansan. Ko\'proq gaplashinglar.',
      'r.box': 'Qutida qolding 📦', 'r.boxSub': 'Bitta ham to\'g\'ri javob yo\'q. {n} bilmay qo\'ya qolsin ;)',
      'r.score': '{s}/{of} to\'g\'ri · {b}-shox · {r}-o\'rin', 'r.scoreBox': '0/{of} · qutida · {r}-o\'rin', 'lang.title': 'Tilni tanla',
      'wish.title': '{n}ga Yangi yil tilagi qoldir', 'wish.ph': 'Masalan: yangi yilda hamma rejalaring amalga oshsin', 'wish.send': 'Archaga ilish', 'wish.skip': 'Keyinroq', 'wish.sent': 'Tilaging archaga ilindi 💌',
      'cta.own': 'Endi o\'zingnikini bezat. Ko\'ramiz, seni kim yaxshiroq biladi ;)', 'cta.make': 'Archamni bezash', 'cta.mine': 'Mening archam',
      'you': 'sen', 'noWish': 'Tilak qoldirmagan', 'played': 'Sen bu archada allaqachon borsan',
      'notfound': 'Bu archa topilmadi. Egasi olib tashlagan bo\'lsa kerak.', 'error': 'Nimadir ishlamadi. Yana bir bor urinib ko\'r.', 'reconnect': 'Bir soniya, ulanmoqda…',
      'own': 'Bu sening archang', 'loading': 'Archa yuklanyapti…', 'storyText': 'Mening archamda sening joying qayerda?',
      'story.badge': 'Yangi yil · 2027', 'story.count': '{c} ta do\'stim archamda. Sen-chi?', 'story.empty': 'Archam hali bo\'sh. Birinchi bo\'l ;)', 'story.cta': 'Sen ham chiq 👇', 'story.caption': 'Archamda sening joying qayerda? ;)', 'story.captionCode': 'Archamda sening joying qayerda? ;)\n{bot} ga {c} deb yoz', 'story.codeHow': '{bot} ga shu kodni yoz:', 'story.codeShort': 'kod {c}',
      'zoom.hint': 'Ismlarni ko\'rish uchun ikki barmoq bilan kattalashtir yoki ikki marta bos',
      'group.star': 'Yulduz tagida · {of}/{of}', 'group.title': '{n}-shoxda', 'rescored': '{n} javoblarini o\'zgartirdi, shuning uchun ballar qaytadan sanaldi.',
      'insta.btn': '📸 Instagram Story', 'insta.title': 'Instagram Story 📸', 'insta.s1': 'Rasm telefoningga saqlandi (so\'rasa, "Saqlash"ni bos)', 'insta.s2': 'Pastdagi tugma → Story → rasmni tanla', 'insta.s3': '<b>Link</b> stikeri → havolani qo\'y ✅', 'insta.copy': '📋 Havolani nusxalash', 'insta.copied': '✅ Havola nusxalandi', 'insta.open': 'Instagram Story ochish', 'insta.ios1': '<b>Save Image</b> ni bos', 'insta.ios2': 'Pastdagi tugma → rasmni tanla', 'insta.sheet': '<b>Instagram → Stories</b> ni tanla', 'insta.done': 'Tayyor',
      'join.title': 'Bir qadam qoldi 🎄', 'join.subReq': 'Archangni bezashdan oldin {ch} kanaliga so\'rov yubor', 'join.doneReq': '✅ So\'rov yubordim', 'join.notyetReq': 'Hali so\'rovingni ko\'rmayapman. Kanalga so\'rov yubor, keyin qayta bos', 'join.sub': 'Archangni bezashdan oldin {ch} kanaliga obuna bo\'l', 'join.open': '📢 Kanalga o\'tish', 'join.done': '✅ Obuna bo\'ldim', 'join.notyet': 'Hali obunangni ko\'rmayapman. Kanalga qo\'shil, keyin qayta bos',
      'fresh.title': 'Archang tayyor 🎄', 'fresh.sub': 'Endi do\'stlaringga, guruhlaringga, kanalingga tashla. Kim seni yaxshiroq bilarkan, ko\'ramiz ;)', 'fresh.later': 'Keyinroq',
      'r.avg': 'Bu archada o\'rtacha ball: {a}/{of} ({c} kishi)',
      'cta.hi': '{n}ni zo\'r bilarkansan. Do\'stlaring seni shunchalik biladimi? ;)', 'cta.lo': '{n}ni hali yaxshi bilmas ekansan 😅 Seni-chi? O\'z archangni bezat, kim seni biladi, ko\'ramiz ;)',
      'reveal.title': '{n}ning javoblari', 'reveal.you': 'sen', 'reveal.see': '👀 {n}ning javoblarini ko\'rish', 'reveal.lock': 'Javoblarni ko\'rsang, qayta urinib bo\'lmaydi ;)',
      'retry.btn': '🔁 Yana bir urinish', 'retry.sub': 'Bitta imkoniyat: 3 ta do\'stingni taklif qilsang ochiladi. Yangi natija 🔁 belgisi bilan chiqadi.',
      'retry.mark': 'ikkinchi urinish', 'retry.lockT': '🔁 Yana bir urinish', 'retry.lockS': 'Ikkinchi urinish bepul emas: {n} ta do\'stingni Archaga taklif qil, ochiladi. Yangi natijang yonida 🔁 turadi, hammasi halol ;)',
      'retry.lockWeb': 'Ikkinchi urinish faqat Telegramdagi Archada ochiladi.', 'retry.invite': '📨 Do\'stlarni taklif qilish', 'retry.pro': '🔁 Darhol qayta o\'ynash', 'retry.later': 'Keyinroq',
      'challenge.btn': 'Do\'stlarimni sinash', 'challenge.sub': 'Do\'stlaring {n}ni sendan yaxshiroq biladimi? ;)', 'challenge.text': '{n}ning archasida {s}/{of} topdim. Sen uni mendan yaxshiroq bilasanmi? ;)',
      'reply.ph': '{n}ga javob yoz…', 'reply.again': 'Yana yozish mumkin, eskisi almashadi', 'reply.send': 'Javob yuborish', 'reply.sent': 'Javobing yuborildi', 'reply.stored': 'Saqlandi. Archani ochganda ko\'radi', 'reply.from': '{n} javobi:',
      'trust': '🔒 Bepul. Obuna ham, ro\'yxatdan o\'tish ham shart emas.', 'trust.gate': '🔒 Bepul. Ro\'yxatdan o\'tish shart emas.', 'web.limit': 'Bu archada shu qurilmadan juda ko\'p o\'ynaldi. Telegram orqali kiring ✈️',
      'demo': 'Demo rejim, Telegram\'dan tashqarida', 'shareFallback': 'Havola nusxalandi. Do\'stlaringga tashla.'
    },
    ru: {
      'home.title': 'Кто на верхушке<br><b>твоей новогодней ёлки?</b>',
      'home.sub': 'Наряжаешь ёлку, кидаешь друзьям. Кто знает тебя лучше всех, тот и наверху.',
      'home.qb': '🎅 Играть в группе', 'home.cta': 'Нарядить ёлку 🎄', 'home.time': '1 минута · от 10 вопросов о тебе', 'home.tg': 'Играть в Telegram', 'home.card': '🎁 Сделать открытку', 'card.title': 'Открытка', 'card.to': 'Кому?', 'card.toPh': 'Имя', 'card.design': 'Дизайн', 'card.wish': 'Пожелание', 'card.own': 'Напишу сам', 'card.ownPh': 'Твоё пожелание...', 'card.font': 'Шрифт', 'card.f.nunito': 'Простой', 'card.f.classic': 'Классика', 'card.f.hand': 'Рукописный', 'card.from': 'От кого? (необязательно)', 'card.fromPh': 'Твоё имя', 'card.make': 'Создать открытку 🎁', 'card.needTo': 'Напиши, кому', 'card.needWish': 'Напиши пожелание', 'card.d.night': 'Зимняя ночь', 'card.d.red': 'Красный праздник', 'card.d.snow': 'Белый снег', 'card.d.gold': 'Золото', 'card.d.atlas': 'Атлас', 'card.d.archa': 'Ёлка', 'card.lockTitle': 'Премиум-дизайн', 'card.lockSub': 'Золото, Атлас и Ёлка есть в нашем Telegram-боте. Пригласите {n} друзей, и они ваши.', 'card.lockTg': 'Открыть в Telegram', 'card.lockNow': 'Сейчас: {n}/{m}', 'card.lockShare': 'Отправить ёлку друзьям', 'card.lockMake': 'Сделать ёлку', 'card.hello': 'С Новым годом,', 'card.sign': 'С теплом, {n}', 'card.ready': 'Открытка для {n} готова ✨', 'card.send': '📤 Отправить', 'card.story': '📸 В сторис', 'card.save': 'Сохранить', 'card.again': 'Ещё открытка', 'card.shareText': 'С Новым годом! 🎄 Сделай свою открытку: archa.site/tabrik', 'card.storyText': 'Сделал открытку тут 🎄', 'tgc.owner': 'Получай в Telegram сообщение, когда друзья приходят на твою ёлку', 'tgc.ownerN': 'На твою ёлку пришло друзей: {n}. Узнавай о каждом новом в Telegram', 'tgc.friend': 'Сохрани результат и ёлку в Telegram', 'tgc.btn': 'Подключить', 'tgp.title': 'Не теряй результат', 'tgp.sub': 'Подключи Telegram: результат и ёлка сохранятся, а когда друзья сыграют, сразу придёт сообщение.', 'tgp.btn': 'Сохранить в Telegram', 'web.sendShort': 'Отправить', 'igf.title': 'Чтобы создать свою ёлку 🎄', 'igf.sub': 'подпишитесь на {u} в Instagram ;)', 'igf.btn': 'Подписаться в Instagram', 'igf.go': 'Продолжить ✓', 'igf.back': 'Назад', 'web.copyShort': 'Ссылка', 'fstory.btn': '📸 Мой результат в сторис', 'fstory.title': 'Я знаю {n} на', 'fstory.sub': 'А ты? Проверь себя на этой ёлке', 'home.count': 'уже сыграли {n} человек', 'home.by': 'сделал Нурбек Алишеров', 'home.ads': 'Реклама и сотрудничество', 'group.all': 'Все · {k}',
      's1': 'Наряди ёлку', 's1d': '10 вопросов. Каждый ответ становится игрушкой.',
      's2': 'Кинь друзьям', 's2d': 'Группа, канал, сторис. Куда хочешь.',
      's3': 'Кто наверху?', 's3d': 'Сколько угадал, на такой ветке и шарик. 10/10 висит под звездой.',
      'tgl.title': 'Telegram', 'tgl.sub': 'Если у тебя есть ёлка в Telegram, войди: она откроется здесь. Всё, что ты сделал здесь, тоже сохранится.', 'tgl.login': 'Войти через Telegram', 'tgl.open': 'Открыть в Telegram', 'tgl.have': 'Есть ёлка в Telegram? Войти →', 'tgl.done': '✅ Готово', 'insta.shotHint': '📸 Сделай скриншот', 'insta.shotDone': 'Скриншот готов ✓', 'insta.shot1': 'Кнопка ниже → выбери скриншот', 'web.share': 'Отправить в другие места', 'story.linkHere': '🔗 Ссылка здесь', 'insta.shareBtn': '📤 Отправить в Instagram', 'insta.saveBtn': '💾 Сохранить картинку', 'insta.close': 'Закрыть', 'insta.holdHint': '👆 Нажми и держи картинку → «Сохранить»', 'insta.savedBtn': 'Сохранил ✓', 'insta.savedToast': '✅ Картинка сохранена', 'web.hi': 'Привет! 🎄', 'web.name': 'Твоё имя', 'name.label': 'Какое имя будет на ёлке?', 'name.next': 'Дальше',
      'create.badge': 'ИГРУШКА {i}/{n}', 'create.hint': 'Отвечай честно. Друзьям же угадывать ;)', 'create.swap': 'Другой вопрос',
      'sec.ny': '🎄 Новый год', 'sec.ovqat': '🍽 Еда', 'sec.odat': '⏰ Привычки', 'sec.xarakter': '🧠 Характер', 'sec.dost': '👯 Дружба', 'sec.qiziqish': '🎧 Увлечения', 'sec.agar': '🤔 А если…',
      'fin.btn': 'Закончить здесь 🏁', 'fin.title': 'Закончить?', 'fin.sub': 'Оставшиеся вопросы ({k}) засчитаются как неверные. Продолжить потом будет нельзя.', 'fin.no': 'Продолжу', 'fin.yes': 'Да, закончить',
      'count.title': 'Сколько вопросов?', 'count.sub': 'Больше вопросов, точнее результат. Меньше, друзья пройдут быстрее.', 'count.n10': 'Быстро, 1 минута', 'count.n15': 'Средне', 'count.n20': 'Кто знает тебя по-настоящему', 'count.own': 'Своё: {a}–{b}', 'count.range': 'Число от {a} до {b}',
      'round.title': 'Раунд {r} 🎄', 'round.sub': 'Новые вопросы, та же ёлка. Результаты прошлого раунда остаются.', 'round.btn': '🎄 Раунд {r}: новые вопросы', 'round.chip': 'Раунд {r}', 'round.prev': '← Итоги раунда {r}', 'round.old': 'Это итоги раунда {r}. Сейчас идёт раунд {n}.', 'round.toNew': 'К раунду {n} →', 'round.friend': '{n} начал(а) новый раунд: вопросы новые 🎄', 'round.play': 'Играть новый раунд',
      'swap.btn': '🔄 Сменить вопросы', 'swap.title': 'Новые вопросы', 'swap.sub': 'Пока никто не играл, так что вопросы можно сменить. Ссылка та же.', 'swap.done': 'Вопросы обновлены ✨', 'swap.late': 'Кто-то уже начал играть, менять нельзя. Сделай раунд 2 ;)',
      'create.done': 'Ёлка готова.', 'create.done2': 'Не хватает только друзей ;)',
      'owner.title': 'Ёлка {n}', 'owner.empty': 'Пока пусто. Кинь ссылку, и ёлка заполнится.',
      'owner.share': 'Друзьям и в группы', 'owner.story': 'Сторис в Telegram', 'owner.copy': 'Скопировать ссылку', 'owner.web': 'Открыть на сайте', 'copied': 'Скопировано',
      'owner.board': 'Кто наверху?', 'owner.down': 'Убрать ёлку', 'owner.edit': 'Изменить мои ответы',
      'edit.title': 'Измени свои ответы', 'edit.note': 'Вопросы те же. Друзья остаются на ёлке, просто баллы пересчитаются.', 'edit.save': 'Сохранить', 'edit.saved': 'Сохранено. Баллы у всех обновились.',
      'down.confirm': 'Убрать ёлку? Все, кто на ней, тоже исчезнут. Вернуть не получится.', 'down.keep': 'Оставить', 'down.yes': 'Убрать',
      'friend.invite': '<b>{n}</b> зовёт тебя на свою ёлку', 'friend.sub': 'Вопросов: {q}. Насколько хорошо ты знаешь {n}? Посмотрим ;)',
      'friend.top': 'Сейчас наверху: <b>{p}</b>', 'friend.nobody': 'Пока никого. Будь первым.', 'friend.start': 'Погнали',
      'q.badge': 'ВОПРОС {i}/{n}', 'right': 'Угадал ✨', 'wrong': 'Мимо 😅',
      'r.star': 'Ты на самой верхушке ⭐', 'r.starSub': 'Ты знаешь {n} лучше всех. Без вопросов.',
      'r.upper': 'Ты наверху ёлки', 'r.upperSub': 'Похоже, вы правда близки ;)',
      'r.mid': 'Ты в середине ёлки', 'r.midSub': 'Неплохо. Но с {n} надо чаще пить чай.',
      'r.low': 'Ты на нижней ветке', 'r.lowSub': 'Похоже, ты пока плохо знаешь {n}. Общайтесь чаще.',
      'r.box': 'Ты остался в коробке 📦', 'r.boxSub': 'Ни одного верного ответа. Пусть {n} лучше не узнает ;)',
      'r.score': '{s}/{of} верно · ветка {b} · {r}-е место', 'r.scoreBox': '0/{of} · в коробке · {r}-е место', 'lang.title': 'Выбери язык',
      'wish.title': 'Оставь {n} пожелание на Новый год', 'wish.ph': 'Например: пусть в новом году всё получится', 'wish.send': 'Повесить на ёлку', 'wish.skip': 'Потом', 'wish.sent': 'Пожелание висит на ёлке 💌',
      'cta.own': 'Теперь наряди свою. Посмотрим, кто знает тебя лучше ;)', 'cta.make': 'Нарядить ёлку', 'cta.mine': 'Моя ёлка',
      'you': 'ты', 'noWish': 'Без пожелания', 'played': 'Ты уже на этой ёлке',
      'notfound': 'Ёлка не найдена. Наверное, её убрали.', 'error': 'Что-то не сработало. Попробуй ещё раз.', 'reconnect': 'Секунду, подключаемся…',
      'own': 'Это твоя ёлка', 'loading': 'Загружаем ёлку…', 'storyText': 'Где твоё место на моей ёлке?',
      'story.badge': 'Новый год · 2027', 'story.count': 'На моей ёлке уже {c} друзей. А ты?', 'story.empty': 'Ёлка пока пустая. Будь первым ;)', 'story.cta': 'Залезай тоже 👇', 'story.caption': 'Где твоё место на моей ёлке? ;)', 'story.captionCode': 'Где твоё место на моей ёлке? ;)\nНапиши {c} в {bot}', 'story.codeHow': 'Напиши этот код в {bot}:', 'story.codeShort': 'код {c}',
      'zoom.hint': 'Чтобы рассмотреть имена, разведи два пальца или нажми дважды',
      'group.star': 'Под звездой · {of}/{of}', 'group.title': 'На {n}-й ветке', 'rescored': '{n} изменил(а) ответы, поэтому баллы пересчитаны.',
      'insta.btn': '📸 Instagram Story', 'insta.title': 'Instagram Story 📸', 'insta.s1': 'Картинка сохранена (если спросит, нажми «Сохранить»)', 'insta.s2': 'Кнопка ниже → История → выбери картинку', 'insta.s3': 'Стикер <b>Ссылка</b> → вставь ссылку ✅', 'insta.copy': '📋 Скопировать ссылку', 'insta.copied': '✅ Ссылка скопирована', 'insta.open': 'Открыть сторис Instagram', 'insta.ios1': 'Нажми <b>Save Image</b>', 'insta.ios2': 'Кнопка ниже → выбери картинку', 'insta.sheet': 'Выбери <b>Instagram → Stories</b>', 'insta.done': 'Готово',
      'join.title': 'Остался один шаг 🎄', 'join.subReq': 'Чтобы нарядить свою ёлку, отправь заявку в {ch}', 'join.doneReq': '✅ Заявку отправил(а)', 'join.notyetReq': 'Пока не вижу заявки. Отправь её и нажми ещё раз', 'join.sub': 'Чтобы нарядить свою ёлку, подпишись на {ch}', 'join.open': '📢 Перейти в канал', 'join.done': '✅ Я подписался(ась)', 'join.notyet': 'Пока не вижу подписки. Подпишись и нажми ещё раз',
      'fresh.title': 'Ёлка готова 🎄', 'fresh.sub': 'Кидай друзьям, в группы и в свой канал. Посмотрим, кто знает тебя лучше ;)', 'fresh.later': 'Потом',
      'r.avg': 'Средний балл на этой ёлке: {a}/{of} ({c} чел.)',
      'cta.hi': 'Ты отлично знаешь {n}. А твои друзья знают тебя так же? ;)', 'cta.lo': 'Похоже, {n} ты пока знаешь не очень 😅 А тебя? Наряди свою ёлку и проверь друзей ;)',
      'reveal.title': 'Ответы {n}', 'reveal.you': 'ты', 'reveal.see': '👀 Посмотреть ответы {n}', 'reveal.lock': 'Посмотришь ответы, и попытку уже не повторить ;)',
      'retry.btn': '🔁 Ещё одна попытка', 'retry.sub': 'Одна попытка: откроется, если пригласишь 3 друзей. Новый результат будет со значком 🔁.',
      'retry.mark': 'вторая попытка', 'retry.lockT': '🔁 Ещё одна попытка', 'retry.lockS': 'Вторая попытка не бесплатная: пригласи в Archa {n} друзей, и она откроется. Рядом с новым результатом будет 🔁, всё честно ;)',
      'retry.lockWeb': 'Вторая попытка открывается только в Archa в Telegram.', 'retry.invite': '📨 Пригласить друзей', 'retry.pro': '🔁 Сыграть заново сразу', 'retry.later': 'Позже',
      'challenge.btn': 'Проверить друзей', 'challenge.sub': 'А твои друзья знают {n} лучше тебя? ;)', 'challenge.text': 'Я угадал(а) {s}/{of} на ёлке {n}. А ты знаешь {n} лучше меня? ;)',
      'reply.ph': 'Ответь {n}…', 'reply.again': 'Можно написать заново, старый ответ заменится', 'reply.send': 'Ответить', 'reply.sent': 'Ответ отправлен', 'reply.stored': 'Сохранено. Увидит, когда откроет ёлку', 'reply.from': 'Ответ {n}:',
      'trust': '🔒 Бесплатно. Без подписок и регистрации.', 'trust.gate': '🔒 Бесплатно. Без регистрации.', 'web.limit': 'С этого устройства на этой ёлке играли слишком много раз. Войди через Telegram ✈️',
      'demo': 'Демо-режим, вне Telegram', 'shareFallback': 'Ссылка скопирована. Кинь друзьям.'
    },
    en: {
      'home.title': 'who\'s at the top of<br><b>your New Year tree?</b>',
      'home.sub': 'you decorate your tree and send it to friends. whoever knows you best ends up on top.',
      'home.qb': '🎅 Play in a group', 'home.cta': 'Decorate my tree 🎄', 'home.time': '1 minute · 10+ questions about you', 'home.tg': 'Play in Telegram', 'home.card': '🎁 Make a greeting card', 'card.title': 'Greeting card', 'card.to': 'For who?', 'card.toPh': 'Name', 'card.design': 'Design', 'card.wish': 'Wish', 'card.own': 'I\'ll write my own', 'card.ownPh': 'your wish...', 'card.font': 'Font', 'card.f.nunito': 'Simple', 'card.f.classic': 'Classic', 'card.f.hand': 'Handwritten', 'card.from': 'From (optional)', 'card.fromPh': 'your name', 'card.make': 'Make the card 🎁', 'card.needTo': 'type who it\'s for', 'card.needWish': 'write your wish', 'card.d.night': 'Winter night', 'card.d.red': 'Festive red', 'card.d.snow': 'White snow', 'card.d.gold': 'Gold', 'card.d.atlas': 'Atlas', 'card.d.archa': 'Archa', 'card.lockTitle': 'Premium design', 'card.lockSub': 'Gold, Atlas and Archa are in our Telegram bot. Invite {n} friends and they\'re yours.', 'card.lockTg': 'Open in Telegram', 'card.lockNow': 'now: {n}/{m}', 'card.lockShare': 'Send my tree to friends', 'card.lockMake': 'Make my tree', 'card.hello': 'Happy New Year,', 'card.sign': 'Warmly, {n}', 'card.ready': 'the card for {n} is ready ✨', 'card.send': '📤 Send', 'card.story': '📸 Post to story', 'card.save': 'Save picture', 'card.again': 'Make another', 'card.shareText': 'Happy New Year! 🎄 Make your own card: archa.site/tabrik', 'card.storyText': 'made this card here 🎄', 'tgc.owner': 'get a Telegram message when friends land on your tree', 'tgc.ownerN': '{n} friends are on your tree. get a Telegram message for each new one', 'tgc.friend': 'keep your result and tree in Telegram too', 'tgc.btn': 'Connect', 'tgp.title': 'Don\'t lose your result', 'tgp.sub': 'Connect Telegram: your result and tree are saved, and you get a message the moment friends play.', 'tgp.btn': 'Save in Telegram', 'web.sendShort': 'Send', 'igf.title': 'To build your tree 🎄', 'igf.sub': 'follow {u} on Instagram ;)', 'igf.btn': 'Follow on Instagram', 'igf.go': 'Continue ✓', 'igf.back': 'Back', 'web.copyShort': 'Copy link', 'fstory.btn': '📸 My result to Story', 'fstory.title': 'I know {n}', 'fstory.sub': 'and you? try yourself on this tree', 'home.count': '{n} people played already', 'home.by': 'made by Nurbek Alisherov', 'home.ads': 'Ads & partnerships', 'group.all': 'Everyone · {k}',
      's1': 'decorate your tree', 's1d': '10 questions. each answer hangs a decoration.',
      's2': 'send it to friends', 's2d': 'a group, a channel, your story. wherever.',
      's3': 'who\'s on top?', 's3d': 'each right answer is one branch higher. 10/10 hangs under the star.',
      'tgl.title': 'Telegram', 'tgl.sub': 'have a tree in Telegram? log in and it opens right here. what you did here is kept too.', 'tgl.login': 'Log in with Telegram', 'tgl.open': 'Open in Telegram', 'tgl.have': 'have a tree in Telegram? log in →', 'tgl.done': '✅ logged in', 'insta.shotHint': '📸 take a screenshot', 'insta.shotDone': 'screenshot taken ✓', 'insta.shot1': 'button below → pick the screenshot', 'web.share': 'send it somewhere else', 'story.linkHere': '🔗 link goes here', 'insta.shareBtn': '📤 send to Instagram', 'insta.saveBtn': '💾 save the picture', 'insta.close': 'close', 'insta.holdHint': '👆 press and hold the picture → «Save»', 'insta.savedBtn': 'saved it ✓', 'insta.savedToast': '✅ picture saved', 'web.hi': 'hi! 🎄', 'web.name': 'your name', 'name.label': 'what name goes on your tree?', 'name.next': 'Next',
      'create.badge': 'DECORATION {i}/{n}', 'create.hint': 'be honest. your friends have to guess ;)', 'create.swap': 'Another question',
      'sec.ny': '🎄 New Year', 'sec.ovqat': '🍽 Food', 'sec.odat': '⏰ Habits', 'sec.xarakter': '🧠 Character', 'sec.dost': '👯 Friends', 'sec.qiziqish': '🎧 Interests', 'sec.agar': '🤔 What if…',
      'fin.btn': 'finish here 🏁', 'fin.title': 'finish now?', 'fin.sub': 'the {k} questions left count as wrong. you can\'t come back to them later.', 'fin.no': 'keep going', 'fin.yes': 'yes, finish',
      'count.title': 'how many questions?', 'count.sub': 'more questions, fairer score. fewer, quicker for your friends.', 'count.n10': 'quick, 1 minute', 'count.n15': 'in between', 'count.n20': 'who really knows you', 'count.own': 'your own: {a}–{b}', 'count.range': 'pick a number from {a} to {b}',
      'round.title': 'round {r} 🎄', 'round.sub': 'new questions, same tree. last round\'s results stay.', 'round.btn': '🎄 round {r}: new questions', 'round.chip': 'round {r}', 'round.prev': '← round {r} results', 'round.old': 'these are round {r} results. round {n} is on now.', 'round.toNew': 'go to round {n} →', 'round.friend': '{n} started a new round: new questions 🎄', 'round.play': 'play the new round',
      'swap.btn': '🔄 Change the questions', 'swap.title': 'new questions', 'swap.sub': 'nobody\'s played yet, so you can swap the questions. same link.', 'swap.done': 'questions updated ✨', 'swap.late': 'someone already started playing, so no more swapping. make round 2 ;)',
      'create.done': 'tree\'s ready.', 'create.done2': 'it just needs friends ;)',
      'owner.title': '{n}\'s tree', 'owner.empty': 'empty for now. send the link and watch it fill up.',
      'owner.share': 'Friends & groups', 'owner.story': 'Telegram story', 'owner.copy': 'Copy link', 'owner.web': 'Open on the web', 'copied': 'copied',
      'owner.board': 'who\'s on top?', 'owner.down': 'Take my tree down', 'owner.edit': 'Change my answers',
      'edit.title': 'change your answers', 'edit.note': 'same questions. friends stay on the tree, their scores just get recounted.', 'edit.save': 'Save', 'edit.saved': 'saved. everyone\'s score is updated.',
      'down.confirm': 'take your tree down? everyone on it goes too. can\'t undo this.', 'down.keep': 'Keep it', 'down.yes': 'Take it down',
      'friend.invite': '<b>{n}</b> invited you to their tree', 'friend.sub': '{q} questions. how well do you know {n}? let\'s see ;)',
      'friend.top': 'on top right now: <b>{p}</b>', 'friend.nobody': 'nobody yet. be the first.', 'friend.start': 'Let\'s go',
      'q.badge': 'QUESTION {i}/{n}', 'right': 'got it ✨', 'wrong': 'nope 😅',
      'r.star': 'you\'re at the very top ⭐', 'r.starSub': 'you know {n} better than anyone. no question.',
      'r.upper': 'you\'re high up the tree', 'r.upperSub': 'looks like you two are actually close ;)',
      'r.mid': 'you\'re in the middle', 'r.midSub': 'not bad. but you and {n} need more tea together.',
      'r.low': 'you\'re on a low branch', 'r.lowSub': 'you don\'t know {n} that well yet. talk more.',
      'r.box': 'stuck in the box 📦', 'r.boxSub': 'not a single right answer. better {n} doesn\'t find out ;)',
      'r.score': '{s}/{of} right · branch {b} · #{r}', 'r.scoreBox': '0/{of} · in the box · #{r}', 'lang.title': 'Choose a language',
      'wish.title': 'leave {n} a New Year wish', 'wish.ph': 'e.g. hope everything works out for you this year', 'wish.send': 'Hang it on the tree', 'wish.skip': 'Later', 'wish.sent': 'your wish is on the tree 💌',
      'cta.own': 'now decorate your own. let\'s see who knows you best ;)', 'cta.make': 'Decorate my tree', 'cta.mine': 'My tree',
      'you': 'you', 'noWish': 'no wish left', 'played': 'you\'re already on this tree',
      'notfound': 'couldn\'t find this tree. probably taken down.', 'error': 'something didn\'t work. try again.', 'reconnect': 'one sec, connecting…',
      'own': 'this is your tree', 'loading': 'loading the tree…', 'storyText': 'where\'s your spot on my tree?',
      'story.badge': 'New Year · 2027', 'story.count': '{c} friends are on my tree. you?', 'story.empty': 'my tree is still empty. be the first ;)', 'story.cta': 'get on it 👇', 'story.caption': 'where\'s your spot on my tree? ;)', 'story.captionCode': 'where\'s your spot on my tree? ;)\nsend {c} to {bot}', 'story.codeHow': 'send this code to {bot}:', 'story.codeShort': 'code {c}',
      'zoom.hint': 'pinch with two fingers or double-tap to see the names',
      'group.star': 'Under the star · {of}/{of}', 'group.title': 'On branch {n}', 'rescored': '{n} changed their answers, so scores were recounted.',
      'insta.btn': '📸 Instagram Story', 'insta.title': 'Instagram Story 📸', 'insta.s1': 'the picture is saved (if asked, tap "Save")', 'insta.s2': 'button below → Story → pick the picture', 'insta.s3': '<b>Link</b> sticker → paste the link ✅', 'insta.copy': '📋 Copy the link', 'insta.copied': '✅ Link copied', 'insta.open': 'Open Instagram Story', 'insta.ios1': 'tap <b>Save Image</b>', 'insta.ios2': 'button below → pick the picture', 'insta.sheet': 'pick <b>Instagram → Stories</b>', 'insta.done': 'Done',
      'join.title': 'one step left 🎄', 'join.subReq': 'send a join request to {ch} to decorate your tree', 'join.doneReq': '✅ I\'ve sent it', 'join.notyetReq': 'can\'t see your request yet. send it, then tap again', 'join.sub': 'subscribe to {ch} to decorate your tree', 'join.open': '📢 Open the channel', 'join.done': '✅ I\'ve joined', 'join.notyet': 'can\'t see your subscription yet. join, then tap again',
      'fresh.title': 'your tree is ready 🎄', 'fresh.sub': 'send it to friends, your groups and your channel. let\'s see who knows you best ;)', 'fresh.later': 'Later',
      'r.avg': 'average on this tree: {a}/{of} ({c} people)',
      'cta.hi': 'you know {n} really well. do your friends know you this well? ;)', 'cta.lo': 'looks like you don\'t know {n} that well yet 😅 what about you? make your tree and test your friends ;)',
      'reveal.title': '{n}\'s answers', 'reveal.you': 'you', 'reveal.see': '👀 See {n}\'s answers', 'reveal.lock': 'once you see the answers, no more retries ;)',
      'retry.btn': '🔁 One more try', 'retry.sub': 'one more try: opens after you invite 3 friends. the new score shows with 🔁.',
      'retry.mark': 'second try', 'retry.lockT': '🔁 One more try', 'retry.lockS': 'the second try isn\'t free: invite {n} friends to Archa and it opens. your new score gets a 🔁, so it\'s all fair ;)',
      'retry.lockWeb': 'the second try only opens in Archa on Telegram.', 'retry.invite': '📨 Invite friends', 'retry.pro': '🔁 Play again right now', 'retry.later': 'later',
      'challenge.btn': 'Challenge my friends', 'challenge.sub': 'do your friends know {n} better than you? ;)', 'challenge.text': 'i got {s}/{of} on {n}\'s tree. think you know them better? ;)',
      'reply.ph': 'reply to {n}…', 'reply.again': 'write again to replace your reply', 'reply.send': 'Send reply', 'reply.sent': 'reply sent', 'reply.stored': 'saved. they\'ll see it when they open the tree', 'reply.from': '{n} replied:',
      'trust': '🔒 free. no subscription, no sign-up.', 'trust.gate': '🔒 free. no sign-up.', 'web.limit': 'too many games on this tree from this device. log in with Telegram ✈️',
      'demo': 'demo mode, outside Telegram', 'shareFallback': 'link copied. send it to your friends.'
    }
  };
  // the milestone (3,000,000 as of 6 Dec): the countdown chip over the last 10,000 players and the one-time show (app.js)
  var M2T = {
    uz: { 'm2.chip': '3 000 000 gacha <b>{n}</b> qoldi', 'm2.k': 'archa o\'yinchilari', 'm2.l1': 'sen shu 3 millionning birisan 🎄', 'm2.l1who': '👑 aynan sen<br>3\u00a0000\u00a0000-o\'yinchisan!',
      'm2.l2': 'rahmat, sensiz bo\'lmasdi ;)', 'm2.story': '📸 Storyga qo\'yish', 'm2.share': 'Do\'stlarimga tashlash', 'm2.close': 'davom etish', 'm2.lbl': 'har bir o\'yinchoq — bitta o\'yinchi', 'm2.again': 'Yana bir bor', 'm2.crown': '3 000 000-o\'yinchi' },
    ru: { 'm2.chip': 'до 3 000 000 осталось <b>{n}</b>', 'm2.k': 'игроков в archa', 'm2.l1': 'ты один из этих 3 миллионов 🎄', 'm2.l1who': '👑 именно ты<br>3\u00a0000\u00a0000-й игрок!',
      'm2.l2': 'спасибо, без тебя не вышло бы ;)', 'm2.story': '📸 В сторис', 'm2.share': 'Отправить друзьям', 'm2.close': 'продолжить', 'm2.lbl': 'каждый шарик — один игрок', 'm2.again': 'Ещё раз', 'm2.crown': '3 000 000-й игрок' },
    en: { 'm2.chip': '<b>{n}</b> to go until 3 000 000', 'm2.k': 'archa players', 'm2.l1': 'you are one of these 3 million 🎄', 'm2.l1who': '👑 you are player<br>number 3\u00a0000\u00a0000!',
      'm2.l2': 'thank you, it would not have happened without you ;)', 'm2.story': '📸 Post to story', 'm2.share': 'Send to my friends', 'm2.close': 'continue', 'm2.lbl': 'every bauble is a player', 'm2.again': 'Again', 'm2.crown': 'player no. 3 000 000' }
  };
  for (var ml in M2T) { for (var mk in M2T[ml]) { S[ml][mk] = M2T[ml][mk]; } }
  // trees in channels: the "📢 post to my channel" sheet (src/channels.js)
  var CHT = {
    uz: { 'ch.noTree': 'Avval archangni bezab ol, keyin kanalga joylaysan 🎄', 'ch.btn': '📢 Kanalimga joylash', 'ch.short': '📢 Kanalga', 'ch.title': 'Kanalingga joyla', 'ch.sub': 'Archang kanalingda chiqadi. Obunachilaring o\'ynaydi, kim tepada hammaga ko\'rinadi, post o\'zi yangilanib turadi ;)',
      'ch.add': '➕ Kanal tanlash', 'ch.posted': 'joylandi ✅', 'ch.note': 'Bot kanalingga admin bo\'ladi: faqat archangni joylaydi va yangilab turadi', 'ch.done': '«{c}» kanaliga joylandi ✅',
      'ch.notAdmin': 'Bu kanalda admin emassan', 'ch.soon': 'Hozirgina joylandi, biroz kut ;)', 'ch.fail': 'Joylay olmadim. Botda «xabar yuborish» huquqi borligini tekshir' },
    ru: { 'ch.noTree': 'Сначала наряди свою ёлку, потом выложишь в канал 🎄', 'ch.btn': '📢 Разместить в канале', 'ch.short': '📢 В канал', 'ch.title': 'Размести в своём канале', 'ch.sub': 'Ёлка появится в твоём канале. Подписчики играют, кто на верхушке видно всем, пост обновляется сам ;)',
      'ch.add': '➕ Выбрать канал', 'ch.posted': 'размещено ✅', 'ch.note': 'Бот станет админом канала: он только размещает ёлку и обновляет пост', 'ch.done': 'Размещено в «{c}» ✅',
      'ch.notAdmin': 'Ты не админ этого канала', 'ch.soon': 'Только что разместили, подожди немного ;)', 'ch.fail': 'Не получилось. Проверь, что бот может публиковать сообщения' },
    en: { 'ch.noTree': 'decorate your tree first, then post it to your channel 🎄', 'ch.btn': '📢 post to my channel', 'ch.short': '📢 channel', 'ch.title': 'post it in your channel', 'ch.sub': 'your tree shows up in your channel. subscribers play, everyone sees who\'s on top, and the post updates itself ;)',
      'ch.add': '➕ choose a channel', 'ch.posted': 'posted ✅', 'ch.note': 'the bot becomes an admin of your channel: it only posts your tree and keeps it updated', 'ch.done': 'posted in «{c}» ✅',
      'ch.notAdmin': 'you\'re not an admin of this channel', 'ch.soon': 'just posted, give it a moment ;)', 'ch.fail': 'couldn\'t post. check the bot can post messages' }
  };
  for (var cl in CHT) { for (var ck in CHT[cl]) { S[cl][ck] = CHT[cl][ck]; } }
  // Viloyatlar archasi: the regions' race (app.js, "regions"; src/regions.js)
  var RGT = {
    uz: { 'rg.title': 'Viloyatlar archasi', 'rg.total': 'chiroq yondi', 'rg.how': 'Har bir bezalgan archa va o\'ynalgan o\'yin viloyatingga bitta chiroq bo\'lib yonadi.',
      'rg.board': 'Kim tepada?', 'rg.lights': '{n} chiroq', 'rg.rank': '{k}-o\'rin', 'rg.you': 'seniki',
      'rg.gap': '{r}gacha <b>{n}</b> chiroq qoldi', 'rg.gap1': '{r}ga yetishga <b>1</b> ta chiroq qoldi!', 'rg.lead': '{me} eng tepada 👑 {r} <b>{n}</b> chiroq ortda', 'rg.tie': '{r} bilan teng! Bitta chiroq hal qiladi',
      'rg.push': 'Archamni do\'stlarga tashlash', 'rg.make': 'Archa bezab, chiroq yoqish', 'rg.pushSub': 'Do\'stlaring o\'ynasa, ular ham o\'z viloyatiga chiroq yoqadi ;)',
      'rg.abroad': '🌍 Xorijdagilar: <b>{n}</b> chiroq', 'rg.change': 'Viloyatni o\'zgartirish',
      'rg.pick': 'Qaysi viloyatdansan?', 'rg.pickSub': 'Shu paytgacha bezagan va o\'ynagan archalaring ham hisobga o\'tadi.', 'rg.changeNote': 'Yangi chiroqlaring yangi viloyatga yonadi, eskilari joyida qoladi.',
      'rg.picked': '+{n} chiroq {r}ga ✨', 'rg.picked0': 'Endi sen {r} jamoasidasan ;)', 'rg.plus': '+1 chiroq {r}ga ✨',
      'rg.card': 'Viloyatlar archasi', 'rg.cardSub': 'Viloyatingni tanla: har bir archa va o\'yin unga chiroq bo\'ladi', 'rg.cardMine': '{r} · {k}-o\'rin',
      'rg.up': '{r} {k}-o\'ringa chiqdi! 🎉', 'rg.mine': 'Mening viloyatim', 'rg.isMine': 'Shu yerdanman', 'rg.empty': 'Hali chiroq yo\'q. Birinchi bo\'l ;)', 'rg.box': 'qutida' },
    ru: { 'rg.title': 'Ёлка регионов', 'rg.total': 'огоньков зажглось', 'rg.how': 'Каждая наряженная ёлка и каждая сыгранная игра зажигают один огонёк для твоего региона.',
      'rg.board': 'Кто наверху?', 'rg.lights': '{n} огоньков', 'rg.rank': '{k}-е место', 'rg.you': 'твой',
      'rg.gap': 'до региона {r} осталось <b>{n}</b>', 'rg.gap1': 'до региона {r} остался <b>1</b> огонёк!', 'rg.lead': '{me} на верхушке 👑 {r} отстаёт на <b>{n}</b>', 'rg.tie': 'Ничья с регионом {r}! Решит один огонёк',
      'rg.push': 'Отправить ёлку друзьям', 'rg.make': 'Нарядить ёлку и зажечь огонёк', 'rg.pushSub': 'Друзья сыграют и зажгут огоньки своему региону ;)',
      'rg.abroad': '🌍 За рубежом: <b>{n}</b> огоньков', 'rg.change': 'Сменить регион',
      'rg.pick': 'Откуда ты?', 'rg.pickSub': 'Все ёлки и игры, что у тебя уже есть, тоже засчитаются.', 'rg.changeNote': 'Новые огоньки пойдут новому региону, старые останутся где были.',
      'rg.picked': '+{n} огоньков: {r} ✨', 'rg.picked0': 'Теперь ты в команде: {r} ;)', 'rg.plus': '+1 огонёк: {r} ✨',
      'rg.card': 'Ёлка регионов', 'rg.cardSub': 'Выбери свой регион: каждая ёлка и игра зажгут ему огонёк', 'rg.cardMine': '{r} · {k}-е место',
      'rg.up': '{r} поднялся на {k}-е место! 🎉', 'rg.mine': 'Мой регион', 'rg.isMine': 'Я отсюда', 'rg.empty': 'Пока ни одного огонька. Будь первым ;)', 'rg.box': 'в коробке' },
    en: { 'rg.title': 'Regions\' tree', 'rg.total': 'lights on', 'rg.how': 'every tree decorated and every game played lights one light for your region.',
      'rg.board': 'who\'s on top?', 'rg.lights': '{n} lights', 'rg.rank': '#{k}', 'rg.you': 'yours',
      'rg.gap': '<b>{n}</b> lights to catch {r}', 'rg.gap1': '<b>1</b> light to catch {r}!', 'rg.lead': '{me} is on top 👑 {r} is <b>{n}</b> behind', 'rg.tie': 'tied with {r}! one light decides it',
      'rg.push': 'Send my tree to friends', 'rg.make': 'Make a tree, light a light', 'rg.pushSub': 'when friends play, they light their own region too ;)',
      'rg.abroad': '🌍 Abroad: <b>{n}</b> lights', 'rg.change': 'change my region',
      'rg.pick': 'Where are you from?', 'rg.pickSub': 'every tree and game you already have counts too.', 'rg.changeNote': 'new lights go to your new region, old ones stay where they are.',
      'rg.picked': '+{n} lights for {r} ✨', 'rg.picked0': 'you\'re on team {r} now ;)', 'rg.plus': '+1 light for {r} ✨',
      'rg.card': 'Regions\' tree', 'rg.cardSub': 'pick your region: every tree and game lights a light for it', 'rg.cardMine': '{r} · #{k}',
      'rg.up': '{r} climbed to #{k}! 🎉', 'rg.mine': 'my region', 'rg.isMine': 'I\'m from here', 'rg.empty': 'no lights yet. be the first ;)', 'rg.box': 'in the box' }
  };
  for (var rl in RGT) { for (var rk in RGT[rl]) { S[rl][rk] = RGT[rl][rk]; } }
  // tree levels: Kumush (3 friends), Oltin (10), Olmos (25)
  var LVT = {
    uz: { 'lv.0': 'Oddiy archa', 'lv.1': 'Kumush archa', 'lv.2': 'Oltin archa', 'lv.3': 'Olmos archa',
      'lv.next': 'yana {k} ta do\'st → {l}', 'lv.max': 'eng yuqori daraja. zo\'rsan ;)', 'lv.title': 'Archa darajalari',
      'lv.sub': 'Do\'stlaring o\'ynagani sari archang o\'zgaradi. Har biri hammaga ko\'rinadi ;)', 'lv.req': '{n} ta do\'st', 'lv.free': 'boshida',
      'lv.up': '{l}! archang yangi darajaga chiqdi 🎉', 'lv.push': '📤 Do\'stlarga yuborish' },
    ru: { 'lv.0': 'Обычная ёлка', 'lv.1': 'Серебряная ёлка', 'lv.2': 'Золотая ёлка', 'lv.3': 'Алмазная ёлка',
      'lv.next': 'ещё {k} друзей → {l}', 'lv.max': 'максимальный уровень. ты легенда ;)', 'lv.title': 'Уровни ёлки',
      'lv.sub': 'Чем больше друзей сыграло, тем круче твоя ёлка. И это видят все ;)', 'lv.req': '{n} друзей', 'lv.free': 'с самого начала',
      'lv.up': '{l}! твоя ёлка на новом уровне 🎉', 'lv.push': '📤 Отправить друзьям' },
    en: { 'lv.0': 'Classic tree', 'lv.1': 'Silver tree', 'lv.2': 'Gold tree', 'lv.3': 'Diamond tree',
      'lv.next': '{k} more friends → {l}', 'lv.max': 'top level. legend ;)', 'lv.title': 'Tree levels',
      'lv.sub': 'The more friends play, the fancier your tree gets. And everyone sees it ;)', 'lv.req': '{n} friends', 'lv.free': 'from the start',
      'lv.up': '{l}! your tree just levelled up 🎉', 'lv.push': '📤 Send to friends' }
  };
  for (var vl in LVT) { for (var vk in LVT[vl]) { S[vl][vk] = LVT[vl][vk]; } }
  // paying by card (public/pay.js, src/pay.js) and the tree styles
  var PYT = {
    uz: { 'pay.card': 'Barcha tabriknomalar', 'pay.tree': 'Barcha archa turlari', 'pay.pro': 'Hammasi birga',
      'pay.cardSub': '{c} ta dizayn + yangilari', 'pay.oneCardSub': 'shu dizayn, xohlagancha tabriknoma', 'pay.friends1': '<b>{k} ta do\'stingni</b> chaqir: {n}lik uslub va dizaynlar bepul ochiladi', 'pay.treeSub': '{t} ta uslub + yangilari', 'pay.oneTreeSub': 'faqat shu uslub', 'pay.proSub': 'barcha archa turlari + barcha tabriknomalar',
      'pay.best': 'eng foydali', 'pay.save': '{n} tejaysan', 'pay.go': 'Karta orqali to\'lash · {n}', 'pay.clickWait': '{p}\'da to\'lang', 'pay.choose': 'Qanday to\'laysiz?', 'pay.clickHint': 'To\'lov o\'tishi bilan shu yerda o\'zi ochiladi. Chek kerak emas.', 'pay.clickAgain': '{p}\'ni qayta ochish', 'pay.clickCard': 'Karta raqamiga o\'tkazish (chek bilan)', 'pay.clickDone': 'To\'lov qabul qilindi!', 'pay.stars': '⭐ {n} Stars bilan to\'lash', 'pay.clickOk': 'Zo\'r 🎄', 'pay.or': 'yoki bepul',
      'pay.friends': '<b>{k} ta do\'stingni</b> chaqir: hammasi bepul ochiladi', 'pay.invite': '📤 Do\'stlarni chaqirish', 'pay.inviteText': 'Yangi yil tabriknomasini yasab, yaqinlaringga yubor 🎁',
      'pay.send': 'shu kartaga o\'tkaz', 'pay.how': 'Payme, Click yoki bank ilovasi orqali — karta raqamiga, telefon raqamiga emas', 'pay.paid': 'To\'ladim', 'pay.copied': 'Nusxa olindi ✓',
      'pay.rcTitle': 'Chek skrinshoti', 'pay.rcSub': 'to\'lov tasdig\'i', 'pay.pick': 'Rasm tanla', 'pay.pickSub': 'to\'lov chekining skrinshoti', 'pay.change': 'boshqa rasm', 'pay.upload': 'Yuborish',
      'pay.waitTitle': 'Chek yuborildi! 🎉', 'pay.waitSub': 'Tekshirib, botda xabar beramiz. Odatda 1 soat ichida ;)', 'pay.waitAgain': 'Boshqa chek yuborish', 'pay.waitFor': '{n} uchun',
      'pay.preview': 'Ko\'rib turibsan: archang shunaqa bo\'ladi 👆', 'pay.off': 'Hozircha faqat do\'stlar orqali ochiladi', 'pay.err': 'Yuborib bo\'lmadi. Qayta urinib ko\'r', 'pay.many': 'Juda ko\'p urinish. Birozdan keyin ;)',
      'pay.som': '{n} so\'m', 'pay.open': 'Ochiq ✓',
      'skin.title': 'Archa turi', 'skin.sub': 'archangni hamma shunaqa ko\'radi', 'skin.n0': 'Klassik', 'skin.n1': 'Atlas', 'skin.n2': 'Qorli', 'skin.n3': 'Sakura', 'skin.n4': 'Tungi', 'skin.n5': 'Konfet',
      'skin.set': '{n} archa ✨', 'skin.noTree': 'Avval archangni bezat 🎄' },
    ru: { 'pay.card': 'Все открытки', 'pay.tree': 'Все виды ёлок', 'pay.pro': 'Всё вместе',
      'pay.cardSub': '{c} дизайнов + новые', 'pay.oneCardSub': 'этот дизайн, сколько угодно открыток', 'pay.friends1': 'Позови <b>{k} друзей</b>: стили и дизайны за {n} откроются бесплатно', 'pay.treeSub': '{t} стилей + новые', 'pay.oneTreeSub': 'только этот стиль', 'pay.proSub': 'все виды ёлок + все открытки',
      'pay.best': 'выгоднее всего', 'pay.save': 'экономия {n}', 'pay.go': 'Оплатить картой · {n}', 'pay.clickWait': 'Оплатите в {p}', 'pay.choose': 'Как оплатить?', 'pay.clickHint': 'Как только оплата пройдёт, всё откроется здесь само. Чек не нужен.', 'pay.clickAgain': 'Открыть {p} ещё раз', 'pay.clickCard': 'Перевести на карту (с чеком)', 'pay.clickDone': 'Оплата получена!', 'pay.stars': '⭐ Оплатить {n} Stars', 'pay.clickOk': 'Отлично 🎄', 'pay.or': 'или бесплатно',
      'pay.friends': 'Позови <b>{k} друзей</b>: всё откроется бесплатно', 'pay.invite': '📤 Позвать друзей', 'pay.inviteText': 'Сделай новогоднюю открытку и отправь близким 🎁',
      'pay.send': 'переведи на эту карту', 'pay.how': 'через Payme, Click или банк — на номер карты, не по номеру телефона', 'pay.paid': 'Я оплатил(а)', 'pay.copied': 'Скопировано ✓',
      'pay.rcTitle': 'Скриншот чека', 'pay.rcSub': 'подтверждение оплаты', 'pay.pick': 'Выбери фото', 'pay.pickSub': 'скриншот чека об оплате', 'pay.change': 'другое фото', 'pay.upload': 'Отправить',
      'pay.waitTitle': 'Чек отправлен! 🎉', 'pay.waitSub': 'Проверим и напишем в боте. Обычно в течение часа ;)', 'pay.waitAgain': 'Отправить другой чек', 'pay.waitFor': 'за: {n}',
      'pay.preview': 'Смотри: так будет выглядеть твоя ёлка 👆', 'pay.off': 'Пока открывается только через друзей', 'pay.err': 'Не получилось отправить. Попробуй ещё раз', 'pay.many': 'Слишком много попыток. Чуть позже ;)',
      'pay.som': '{n} сум', 'pay.open': 'Открыто ✓',
      'skin.title': 'Вид ёлки', 'skin.sub': 'все увидят твою ёлку такой', 'skin.n0': 'Классика', 'skin.n1': 'Атлас', 'skin.n2': 'Снежная', 'skin.n3': 'Сакура', 'skin.n4': 'Ночная', 'skin.n5': 'Конфетная',
      'skin.set': '{n}: готово ✨', 'skin.noTree': 'Сначала наряди свою ёлку 🎄' },
    en: { 'pay.card': 'All card designs', 'pay.tree': 'All tree styles', 'pay.pro': 'Everything',
      'pay.cardSub': '{c} designs + every new one', 'pay.oneCardSub': 'this design, as many cards as you like', 'pay.friends1': 'invite <b>{k} friends</b>: the {n} styles and designs open for free', 'pay.treeSub': '{t} styles + every new one', 'pay.oneTreeSub': 'just this style', 'pay.proSub': 'all tree styles + all card designs',
      'pay.best': 'best deal', 'pay.save': 'save {n}', 'pay.go': 'Pay by card · {n}', 'pay.clickWait': 'Pay in {p}', 'pay.choose': 'How would you like to pay?', 'pay.clickHint': 'As soon as the payment goes through, it opens here by itself. No receipt needed.', 'pay.clickAgain': 'Open {p} again', 'pay.clickCard': 'Transfer to the card (with a receipt)', 'pay.clickDone': 'Payment received!', 'pay.stars': '⭐ Pay {n} Stars', 'pay.clickOk': 'Great 🎄', 'pay.or': 'or free',
      'pay.friends': 'invite <b>{k} friends</b>: everything opens for free', 'pay.invite': '📤 Invite friends', 'pay.inviteText': 'Make a New Year card and send it to your people 🎁',
      'pay.send': 'send it to this card', 'pay.how': 'with Payme, Click or your bank app: to the card number, not to a phone number', 'pay.paid': 'I paid', 'pay.copied': 'Copied ✓',
      'pay.rcTitle': 'Receipt screenshot', 'pay.rcSub': 'proof of payment', 'pay.pick': 'Pick a picture', 'pay.pickSub': 'a screenshot of the payment receipt', 'pay.change': 'another picture', 'pay.upload': 'Send',
      'pay.waitTitle': 'Receipt sent! 🎉', 'pay.waitSub': 'we\'ll check it and tell you in the bot, usually within an hour ;)', 'pay.waitAgain': 'Send another receipt', 'pay.waitFor': 'for: {n}',
      'pay.preview': 'take a look: this is your tree 👆', 'pay.off': 'for now it only opens with friends', 'pay.err': 'couldn\'t send it. try again', 'pay.many': 'too many tries. a bit later ;)',
      'pay.som': '{n} so\'m', 'pay.open': 'Open ✓',
      'skin.title': 'Tree style', 'skin.sub': 'everyone sees your tree like this', 'skin.n0': 'Classic', 'skin.n1': 'Atlas', 'skin.n2': 'Snowy', 'skin.n3': 'Sakura', 'skin.n4': 'Night', 'skin.n5': 'Candy',
      'skin.set': '{n} tree ✨', 'skin.noTree': 'decorate your tree first 🎄' }
  };
  for (var pl in PYT) { for (var pk in PYT[pl]) { S[pl][pk] = PYT[pl][pk]; } }
  // the owner's new screen, New Year letters in the app, Archa 2026 (public/moments.js)
  var MOT = {
    uz: { 'q.story': 'Story', 'q.chan': 'Kanal', 'q.card': 'Tabriknoma', 'q.mail': 'Maktublar',
      'cd.top': 'TOP', 'top.title': 'Eng ko\'p do\'stlar', 'top.sub': 'eng ko\'p do\'stlar', 'top.board': 'Top 100', 'top.how': 'Butun Archa bo\'yicha: kimning archasini eng ko\'p do\'st o\'ynagan. Har 3 daqiqada yangilanadi', 'top.none': 'hali yo\'q', 'top.inTop': 'Top 100 dasan! 🔥', 'top.first': 'Sen birinchisan! 👑', 'top.toTop': 'Top 100 gacha {k} ta do\'st', 'top.me': '{n} ta do\'st', 'top.next': 'Yana {k} ta do\'st, va bir pog\'ona yuqorida bo\'lasan', 'top.friends': '{n} do\'st', 'top.noTree': 'Archang hali yo\'q. Yarat, do\'stlaringni chaqir va Top 100 ga chiq', 'top.wait': 'Reyting tayyorlanmoqda, bir necha daqiqa…', 'cd.level': 'DARAJA', 'cd.region': 'VILOYATLAR ARCHASI', 'cd.style': 'ARCHA TURI', 'cd.pick': 'Viloyatingni tanla 📍', 'cd.d': 'kun', 'cd.h': 'soat', 'cd.m': 'daqiqa',
      'skin.live': 'bos, archang darrov o\'zgaradi. hamma shunaqa ko\'radi', 'skin.unlock': 'Ochish · {n}', 'skin.orFriends': 'yoki<br>{k} ta do\'st', 'skin.orAll': 'yoki barcha uslublar<br>{n}', 'skin.ad': '🎬 Reklama ko\'rib, 24 soatga bepul ochish', 'skin.adDone': '🎉 {n}: 24 soatga ochildi', 'skin.adNo': 'Reklama oxirigacha ko\'rilmadi. Yana urinib ko\'ring', 'skin.adMax': 'Bugungi bepul ochishlar tugadi. Ertaga yana bo\'ladi',
      'wr.card': '🎆 ARCHA 2026', 'wr.q': 'Sening yiling qanday o\'tdi?', 'wr.blur': '{n} ta do\'st · {p} 👑', 'wr.chip': '⏳ 28-dekabrda ochiladi · {n} kun',
      'wr.soon': 'TEZ ORADA', 'wr.title': '🎆 Archa 2026', 'wr.sub': 'sening yiling. do\'stlaring. sirlaring.<br>hammasi bitta kichik kinoda',
      'wr.s1': '2026-YILDA ARCHANGGA', 'wr.s1l': 'ta do\'st chiqdi', 'wr.s2': 'SENI ENG YAXSHI BILADI', 'wr.s3': 'SENING TURING', 'wr.s3l': 'Sirli odam',
      'wr.notify': '🔔 Ochilganda xabar ber', 'wr.notified': '✅ Ochilganda xabar beramiz', 'wr.hint': 'do\'sting qancha ko\'p o\'ynasa, kinong shuncha zo\'r chiqadi ;)',
      'nl.title': 'Yangi yil qutisi', 'nl.sub': 'Do\'stlaring senga maktub yozadi. 1-yanvar 00:00 da (Toshkent vaqti) ochiladi, ungacha faqat ishoralar 👀',
      'nl.peekRule': '👀 Har bir maktubdan Yangi yilgacha bittadan so\'z ochilib boradi. Kim yozganini top-chi 😏', 'nl.peekNext': '👀 Ertaga yana bitta so\'z ochiladi', 'nl.peekIn': '👀 Keyingi so\'z {d} kundan keyin', 'nl.peekMax': '🔒 Qolgani 1-yanvar 00:00 da',
      'nl.empty': 'Hali maktub yo\'q. Havolangni yubor, do\'stlaring yozsin 💌', 'nl.emptyOpen': 'Quting hali bo\'sh. Havolangni yubor 💌', 'nl.sealed': 'Muhrlangan maktub', 'nl.self': 'O\'zingdan',
      'nl.share': '📤 Havolamni yuborish', 'nl.shareText': 'Menga Yangi yil maktubi yoz 💌 1-yanvarda ochaman ;)', 'nl.writeSelf': '✍️ O\'zimga maktub yozish',
      'nl.write': '{d} Yangi yil maktubi yoz', 'nl.writeSub': '1-yanvar 00:00 da (Toshkent vaqti) ochadi. ungacha faqat ishoralar 👀', 'nl.to': '{d} 💌', 'nl.toSelf': 'Kelgusi yildagi o\'zimga 💌', 'nl.me': 'men',
      'nl.ph': 'Yangi yilda unga nima tilaysan?', 'nl.phSelf': 'Nimani orzu qilyapsan? Nimani eslab qolmoqchisan?',
      'nl.note': '🔒 {n} 1-yanvarda ochadi · 👀 ungacha bosh harfing va bittadan ochiladigan bir nechta so\'z ko\'rinadi', 'nl.noteSelf': '🔒 1-yanvar 00:00 da ochasan', 'nl.seal': '🔒 Muhrlab yuborish',
      'nl.sent': 'Maktubing qutiga tushdi! 🎄', 'nl.sentSub': '{n} uni 1-yanvar 00:00 da ochadi', 'nl.sentSelf': '✅ Maktubing qutingda. 1-yanvarda ochasan 🎄', 'nl.mine': '📬 Menga ham maktub yozishsin',
      'nl.long': '500 belgigacha yoz 🙂', 'nl.enough': 'Bu qutiga yetarlicha yozding ;)', 'nl.daily': 'Bugunga yetarli. Ertaga yana ;)',
      'nl.opened': '🎆 Quting ochildi!', 'nl.ny': '1-YANVAR · 00:00', 'nl.next': 'Keyingisi ➡️', 'nl.done': '🎄 Hammasi shu!', 'nl.fromSelf': 'o\'zingdan',
      'nl.storyBtn': '📸 Storyda ulashish', 'nl.storyTag': 'YANGI YIL QUTISI', 'nl.storyOwner': '{n}ning qutisi','nl.storyTitle0': 'Maktub yoz, 1-yanvarda ochadi 💌', 'nl.storyTitleN': '{n} ta sirli maktub bor 💌',
      'ago.now': 'hozir', 'ago.h': '{n} soat oldin', 'ago.y': 'kecha', 'ago.d': '{n} kun oldin' },
    ru: { 'q.story': 'Сторис', 'q.chan': 'Канал', 'q.card': 'Открытка', 'q.mail': 'Письма',
      'cd.top': 'ТОП', 'top.title': 'Больше всех друзей', 'top.sub': 'больше всех друзей', 'top.board': 'Топ-100', 'top.how': 'Во всём Archa: ёлку кого сыграло больше всех друзей. Обновляется каждые 3 минуты', 'top.none': 'пока нет', 'top.inTop': 'Ты в топ-100! 🔥', 'top.first': 'Ты первый! 👑', 'top.toTop': 'До топ-100: {k} друзей', 'top.me': 'друзей: {n}', 'top.next': 'Ещё {k} друзей, и ты на ступень выше', 'top.friends': '{n} друзей', 'top.noTree': 'У тебя пока нет ёлки. Создай, позови друзей и попади в топ-100', 'top.wait': 'Рейтинг готовится, пару минут…', 'cd.level': 'УРОВЕНЬ', 'cd.region': 'ЁЛКА РЕГИОНОВ', 'cd.style': 'ВИД ЁЛКИ', 'cd.pick': 'Выбери свой регион 📍', 'cd.d': 'дн.', 'cd.h': 'ч.', 'cd.m': 'мин.',
      'skin.live': 'нажми, и ёлка сразу изменится. все увидят её такой', 'skin.unlock': 'Открыть · {n}', 'skin.orFriends': 'или<br>{k} друзей', 'skin.orAll': 'или все стили<br>{n}', 'skin.ad': '🎬 Посмотреть рекламу и открыть на 24 часа', 'skin.adDone': '🎉 {n}: открыто на 24 часа', 'skin.adNo': 'Реклама не досмотрена. Попробуйте ещё раз', 'skin.adMax': 'Бесплатные открытия на сегодня закончились. Завтра снова можно',
      'wr.card': '🎆 ARCHA 2026', 'wr.q': 'Каким был твой год?', 'wr.blur': '{n} друзей · {p} 👑', 'wr.chip': '⏳ откроется 28 декабря · {n} дн.',
      'wr.soon': 'СКОРО', 'wr.title': '🎆 Archa 2026', 'wr.sub': 'твой год. твои друзья. твои секреты.<br>всё в одном маленьком фильме',
      'wr.s1': 'В 2026 НА ТВОЮ ЁЛКУ', 'wr.s1l': 'друзей пришло', 'wr.s2': 'ЗНАЕТ ТЕБЯ ЛУЧШЕ ВСЕХ', 'wr.s3': 'КТО ТЫ', 'wr.s3l': 'Загадка',
      'wr.notify': '🔔 Сообщить, когда откроется', 'wr.notified': '✅ Сообщим, когда откроется', 'wr.hint': 'чем больше друзей сыграют, тем круче будет твой фильм ;)',
      'nl.title': 'Новогодняя коробка', 'nl.sub': 'Друзья пишут тебе письма. Откроются 1 января в 00:00 по Ташкенту, до этого только подсказки 👀',
      'nl.peekRule': '👀 До Нового года в каждом письме по одному открываются слова. Угадай, кто написал 😏', 'nl.peekNext': '👀 Завтра откроется ещё одно слово', 'nl.peekIn': '👀 Следующее слово через {d} дн.', 'nl.peekMax': '🔒 Остальное 1 января в 00:00',
      'nl.empty': 'Писем пока нет. Отправь свою ссылку, пусть друзья напишут 💌', 'nl.emptyOpen': 'Коробка пока пустая. Отправь свою ссылку 💌', 'nl.sealed': 'Запечатанное письмо', 'nl.self': 'От тебя',
      'nl.share': '📤 Отправить свою ссылку', 'nl.shareText': 'Напиши мне новогоднее письмо 💌 открою 1 января ;)', 'nl.writeSelf': '✍️ Написать письмо себе',
      'nl.write': 'Новогоднее письмо: {n}', 'nl.writeSub': 'откроется 1 января в 00:00 по Ташкенту. до этого только подсказки 👀', 'nl.to': '{n} 💌', 'nl.toSelf': 'Себе в новом году 💌', 'nl.me': 'я',
      'nl.ph': 'Что пожелаешь в новом году?', 'nl.phSelf': 'О чём мечтаешь? Что хочешь запомнить?',
      'nl.note': '🔒 {n} откроет 1 января · 👀 до этого видна первая буква имени и несколько слов, по одному', 'nl.noteSelf': '🔒 откроешь 1 января в 00:00', 'nl.seal': '🔒 Запечатать и отправить',
      'nl.sent': 'Письмо в коробке! 🎄', 'nl.sentSub': '{n} откроет его 1 января в 00:00', 'nl.sentSelf': '✅ Письмо в твоей коробке. Откроешь 1 января 🎄', 'nl.mine': '📬 Хочу тоже получать письма',
      'nl.long': 'до 500 символов 🙂', 'nl.enough': 'В эту коробку ты уже написал(а) достаточно ;)', 'nl.daily': 'На сегодня хватит. Завтра снова ;)',
      'nl.opened': '🎆 Коробка открыта!', 'nl.ny': '1 ЯНВАРЯ · 00:00', 'nl.next': 'Дальше ➡️', 'nl.done': '🎄 Вот и всё!', 'nl.fromSelf': 'от тебя',
      'nl.storyBtn': '📸 Поделиться в Stories', 'nl.storyTag': 'НОВОГОДНЯЯ КОРОБКА', 'nl.storyOwner': 'Коробка {n}','nl.storyTitle0': 'Напиши письмо, открою 1 января 💌', 'nl.storyTitleN': '{n} секретных писем 💌',
      'ago.now': 'сейчас', 'ago.h': '{n} ч. назад', 'ago.y': 'вчера', 'ago.d': '{n} дн. назад' },
    en: { 'q.story': 'Story', 'q.chan': 'Channel', 'q.card': 'Card', 'q.mail': 'Letters',
      'cd.top': 'TOP', 'top.title': 'Most friends', 'top.sub': 'most friends', 'top.board': 'Top 100', 'top.how': 'all of Archa: whose tree the most friends played. updates every 3 minutes', 'top.none': 'not yet', 'top.inTop': 'you\'re in the top 100! 🔥', 'top.first': 'you\'re number one! 👑', 'top.toTop': '{k} friends to the top 100', 'top.me': '{n} friends', 'top.next': '{k} more friends and you move up a place', 'top.friends': '{n} friends', 'top.noTree': 'no tree yet. make one, invite friends and get into the top 100', 'top.wait': 'the board is being built, a few minutes…', 'cd.level': 'LEVEL', 'cd.region': 'REGIONS\' TREE', 'cd.style': 'TREE STYLE', 'cd.pick': 'Pick your region 📍', 'cd.d': 'days', 'cd.h': 'hours', 'cd.m': 'min',
      'skin.live': 'tap and your tree changes right away. everyone sees it like this', 'skin.unlock': 'Unlock · {n}', 'skin.orFriends': 'or<br>{k} friends', 'skin.orAll': 'or all styles<br>{n}', 'skin.ad': '🎬 Watch an ad, unlock free for 24 h', 'skin.adDone': '🎉 {n}: unlocked for 24 hours', 'skin.adNo': 'The ad wasn\'t watched to the end. Try again', 'skin.adMax': 'No more free unlocks today. Come back tomorrow',
      'wr.card': '🎆 ARCHA 2026', 'wr.q': 'How was your year?', 'wr.blur': '{n} friends · {p} 👑', 'wr.chip': '⏳ opens 28 December · {n} days',
      'wr.soon': 'COMING SOON', 'wr.title': '🎆 Archa 2026', 'wr.sub': 'your year. your friends. your secrets.<br>all in one little film',
      'wr.s1': 'IN 2026 YOUR TREE GOT', 'wr.s1l': 'friends', 'wr.s2': 'KNOWS YOU BEST', 'wr.s3': 'WHO YOU ARE', 'wr.s3l': 'The mystery',
      'wr.notify': '🔔 Tell me when it opens', 'wr.notified': '✅ We\'ll tell you', 'wr.hint': 'the more friends play, the better your film ;)',
      'nl.title': 'Your New Year box', 'nl.sub': 'friends write you letters. they open on 1 January 00:00 Tashkent time, until then only clues 👀',
      'nl.peekRule': '👀 words open one by one in each letter until New Year. guess who wrote it 😏', 'nl.peekNext': '👀 one more word opens tomorrow', 'nl.peekIn': '👀 next word in {d} days', 'nl.peekMax': '🔒 the rest on 1 January 00:00',
      'nl.empty': 'no letters yet. send your link so friends can write 💌', 'nl.emptyOpen': 'your box is still empty. send your link 💌', 'nl.sealed': 'Sealed letter', 'nl.self': 'From you',
      'nl.share': '📤 Send my link', 'nl.shareText': 'write me a New Year letter 💌 I open it on 1 January ;)', 'nl.writeSelf': '✍️ Write a letter to myself',
      'nl.write': 'Write {n} a New Year letter', 'nl.writeSub': 'opens on 1 January at 00:00 Tashkent time. until then only clues 👀', 'nl.to': 'To {n} 💌', 'nl.toSelf': 'To me, next year 💌', 'nl.me': 'me',
      'nl.ph': 'what do you wish them for the new year?', 'nl.phSelf': 'what are you dreaming of? what do you want to remember?',
      'nl.note': '🔒 {n} opens it on 1 January · 👀 until then your first letter and a few words show, one by one', 'nl.noteSelf': '🔒 you open it on 1 January at 00:00', 'nl.seal': '🔒 Seal and send',
      'nl.sent': 'your letter is in the box! 🎄', 'nl.sentSub': '{n} opens it on 1 January at 00:00', 'nl.sentSelf': '✅ your letter is in your box. you open it on 1 January 🎄', 'nl.mine': '📬 I want letters too',
      'nl.long': 'up to 500 characters 🙂', 'nl.enough': 'you\'ve written enough into this box ;)', 'nl.daily': 'that\'s enough for today. more tomorrow ;)',
      'nl.opened': '🎆 Your box is open!', 'nl.ny': '1 JANUARY · 00:00', 'nl.next': 'Next ➡️', 'nl.done': '🎄 That\'s all!', 'nl.fromSelf': 'from you',
      'nl.storyBtn': '📸 Share to Story', 'nl.storyTag': 'NEW YEAR BOX', 'nl.storyOwner': '{n}\'s box', 'nl.storyTitle0': 'write a letter, opens 1 January 💌', 'nl.storyTitleN': '{n} secret letters 💌',
      'ago.now': 'now', 'ago.h': '{n}h ago', 'ago.y': 'yesterday', 'ago.d': '{n} days ago' }
  };
  for (var ml in MOT) { for (var mk in MOT[ml]) { S[ml][mk] = MOT[ml][mk]; } }
  // the ready window, the friend's result and the retake's Pro window (Dec 2026)
  var UX = {
    uz: { 'fresh.sub3': '3 ta do\'sting o\'ynasa, archang 🥈 Kumush bo\'ladi. Kim seni yaxshiroq bilarkan? ;)', 'fresh.send3': '📤 3 ta do\'stga yuborish', 'fresh.more': 'Boshqa usullar',
      'owner.sendMore': '📤 Yana {k} ta do\'stga yuborish', 'owner.sendMore1': '📤 Yana 1 ta do\'stga yuborish', 'cta.now': 'Endi sen: archangni bezash 🎄', 'wish.open': '💬 {n}ga tilak qoldirish',
      'pay.retryT': '🔁 Yana bir urinish + hammasi', 'pay.proRetrySub': 'har bir archada qayta urinish + barcha archa turlari va tabriknomalar', 'pay.retry': 'Bitta urinish', 'pay.retrySub': 'bitta archada qaytadan o\'ynash', 'pay.retryFriends': '<b>{k} ta do\'stingni</b> taklif qil: yana bir urinish bepul ochiladi' },
    ru: { 'fresh.sub3': 'Сыграют 3 друга, и ёлка станет 🥈 Серебряной. Посмотрим, кто знает тебя лучше ;)', 'fresh.send3': '📤 Отправить 3 друзьям', 'fresh.more': 'Другие способы',
      'owner.sendMore': '📤 Отправить ещё {k} друзьям', 'owner.sendMore1': '📤 Отправить ещё одному другу', 'cta.now': 'Теперь ты: наряди свою ёлку 🎄', 'wish.open': '💬 Оставить {n} пожелание',
      'pay.retryT': '🔁 Ещё попытка + всё', 'pay.proRetrySub': 'повтор на каждой ёлке + все виды ёлок и все открытки', 'pay.retry': 'Одна попытка', 'pay.retrySub': 'сыграть заново на одной ёлке', 'pay.retryFriends': 'Пригласи <b>{k} друзей</b>: попытка откроется бесплатно' },
    en: { 'fresh.sub3': 'when 3 friends play, your tree turns 🥈 Silver. let\'s see who knows you best ;)', 'fresh.send3': '📤 Send to 3 friends', 'fresh.more': 'other ways',
      'owner.sendMore': '📤 Send to {k} more friends', 'owner.sendMore1': '📤 Send to 1 more friend', 'cta.now': 'your turn: decorate your tree 🎄', 'wish.open': '💬 leave {n} a wish',
      'pay.retryT': '🔁 Another try + everything', 'pay.proRetrySub': 'a retry on every tree + all tree styles and all card designs', 'pay.retry': 'One try', 'pay.retrySub': 'play one tree again', 'pay.retryFriends': 'invite <b>{k} friends</b>: the try opens for free' }
  };
  for (var ul in UX) { for (var uk in UX[ul]) { S[ul][uk] = UX[ul][uk]; } }
  // fixes from the site check (Dec 2026): the page's title, and a locked tree style that is only being tried on
  var FIX = {
    uz: { 'pay.goTg': 'Telegramda to\'lash · {n}', 'pay.goTgSub': 'To\'lov Archa botida: chekni tekshirgach, bot o\'zi xabar beradi. Archang va o\'yinlaring ham o\'tadi', 'pay.webFree': 'Bepul yo\'li: Telegramdagi Archada {k} ta do\'stingni taklif qil', 'pay.waitSubWeb': 'Tekshirib, shu saytda ochib qo\'yamiz. Odatda 1 soat ichida. Keyin archa.site\'ni qayta och ;)', 'pay.okWeb': '✅ To\'lov tasdiqlandi! Hammasi ochildi 🎉', 'pay.noWeb': 'Chek tasdiqlanmadi 😕 To\'lovni tekshirib, qayta yubor', 'retry.lockWebPro': 'Ikkinchi urinish pullik: bitta urinish yoki Pro.', 'acc.title': 'Ismingni yoz', 'acc.sub': 'Xarid shu ismga yoziladi. Keyin Telegramni ulasang ham o\'zingda qoladi', 'acc.go': 'Davom etish', 'acc.need': 'Ismingni yoz 🙂', 'rg.ask': 'Qayerdansan? 🏆', 'nl.rude': 'Maktubda qo\'pol so\'z bor 🙅 Boshqacha yozib ko\'r', 'nl.blocked': 'Maktublaringdan shikoyat tushgan, endi maktub yoza olmaysan', 'nl.actions': 'Maktub', 'nl.actSub': 'Yoqmasa, qutingdan olib tashla. Haqoratli bo\'lsa, shikoyat qil: biz ko\'rib chiqamiz', 'nl.hide': 'Qutimdan olib tashlash', 'nl.report': 'Shikoyat qilish', 'nl.hidden': 'Maktub olib tashlandi', 'nl.reported': 'Rahmat. Maktub olib tashlandi, biz ko\'rib chiqamiz',
      'a11y.sound': 'Ovoz', 'a11y.back': 'Orqaga', 'page.title': 'Archa 🎄 — Mening archamda sening joying qayerda?', 'skin.preview': 'shunday ko\'rinadi 👀 ochsang, hamma shunaqa ko\'radi' },
    ru: { 'pay.goTg': 'Оплатить в Telegram · {n}', 'pay.goTgSub': 'Оплата в боте Archa: проверим чек, и бот сам напишет. Твоя ёлка и игры тоже перейдут', 'pay.webFree': 'Бесплатно: пригласи {k} друзей в Archa в Telegram', 'pay.waitSubWeb': 'Проверим и откроем здесь, на сайте. Обычно в течение часа. Потом открой archa.site ещё раз ;)', 'pay.okWeb': '✅ Оплата подтверждена! Всё открыто 🎉', 'pay.noWeb': 'Чек не подтвердили 😕 Проверь оплату и отправь ещё раз', 'retry.lockWebPro': 'Вторая попытка платная: одна попытка или Pro.', 'acc.title': 'Как тебя зовут?', 'acc.sub': 'Покупка запишется на это имя и останется твоей, даже если потом подключишь Telegram', 'acc.go': 'Дальше', 'acc.need': 'Напиши имя 🙂', 'rg.ask': 'Ты откуда? 🏆', 'nl.rude': 'В письме грубое слово 🙅 Попробуй написать по-другому', 'nl.blocked': 'На твои письма пожаловались, писать письма больше нельзя', 'nl.actions': 'Письмо', 'nl.actSub': 'Не нравится? Убери его из коробки. Если оно оскорбительное, пожалуйся: мы посмотрим', 'nl.hide': 'Убрать из коробки', 'nl.report': 'Пожаловаться', 'nl.hidden': 'Письмо убрано', 'nl.reported': 'Спасибо. Письмо убрано, мы посмотрим',
      'a11y.sound': 'Звук', 'a11y.back': 'Назад', 'page.title': 'Archa 🎄 — Где твоё место на моей ёлке?', 'skin.preview': 'вот так она будет выглядеть 👀 откроешь, и все увидят её такой' },
    en: { 'pay.goTg': 'Pay in Telegram · {n}', 'pay.goTgSub': 'Payment happens in the Archa bot: once we check the receipt, the bot tells you. Your tree and games come along', 'pay.webFree': 'Free: invite {k} friends to Archa on Telegram', 'pay.waitSubWeb': 'We\'ll check it and open it right here on the site, usually within an hour. Then open archa.site again ;)', 'pay.okWeb': '✅ Payment confirmed! Everything is open 🎉', 'pay.noWeb': 'The receipt wasn\'t confirmed 😕 Check the payment and send it again', 'retry.lockWebPro': 'The second try is paid: one try or Pro.', 'acc.title': 'What\'s your name?', 'acc.sub': 'The purchase is saved under this name, and stays yours if you connect Telegram later', 'acc.go': 'Continue', 'acc.need': 'Type your name 🙂', 'rg.ask': 'Where are you from? 🏆', 'nl.rude': 'This letter has a rude word 🙅 Try writing it another way', 'nl.blocked': 'Your letters were reported, so you can\'t write letters any more', 'nl.actions': 'Letter', 'nl.actSub': 'Don\'t like it? Take it out of your box. If it\'s offensive, report it and we\'ll look at it', 'nl.hide': 'Take it out of my box', 'nl.report': 'Report', 'nl.hidden': 'Letter removed', 'nl.reported': 'Thanks. The letter is removed, and we\'ll look at it',
      'a11y.sound': 'Sound', 'a11y.back': 'Back', 'page.title': 'Archa 🎄 — Where\'s your spot on my tree?', 'skin.preview': 'this is how it will look 👀 unlock it and everyone sees it' }
  };
  for (var fl in FIX) { for (var fk in FIX[fl]) { S[fl][fk] = FIX[fl][fk]; } }

  // The strings were written partly with small first letters ("change your answers") and partly with capitals:
  // every text and every sentence in it starts with a capital, in all three languages.
  var CAP_START, CAP_SENT;
  try {
    CAP_START = new RegExp('^((?:<[^>]+>|[^\\p{L}\\p{N}@#/{<])*)(\\p{Ll})', 'u');
    CAP_SENT = new RegExp('([.!?]\\s+(?:<[^>]+>|[^\\p{L}\\p{N}@#/{<])*)(\\p{Ll})', 'gu');
  } catch (e) { CAP_START = null; } // a very old phone: the texts stay as written
  function up(m, pre, ch) { return pre + ch.toUpperCase(); }
  function caps(s) { return CAP_START ? s.replace(CAP_START, up).replace(CAP_SENT, up) : s; }
  // Russian after a number: 1 друг / 2–4 друга / 5+ друзей (the texts say "друзей" for any number);
  // after "позови/пригласи" one friend is "друга"
  function ruFriends(s) {
    return s.replace(/(\d+)((?:<\/?b>)?\s+(?:<\/?b>)?)друзей/g, function (all, n, gap, at, str) {
      var k = Number(n), d = k % 10, h = k % 100;
      if (d === 1 && h !== 11) { return n + gap + (/(позови|пригласи|позвать|пригласить)[^.]{0,30}$/i.test(str.slice(0, at)) ? 'друга' : 'друг'); }
      if (d >= 2 && d <= 4 && (h < 12 || h > 14)) { return n + gap + 'друга'; }
      return all;
    });
  }
  var lang = 'uz';
  root.I18N = {
    set: function (l) {
      lang = S[l] ? l : 'uz'; document.documentElement.lang = lang;
      document.title = S[lang]['page.title'];
    },
    get: function () { return lang; },
    t: function (k, v) {
      var s = (S[lang] && S[lang][k]) || S.uz[k] || k;
      if (v) { for (var x in v) { s = s.split('{' + x + '}').join(v[x]); } }
      if (lang === 'ru') { s = ruFriends(s); }
      return caps(s);
    }
  };
})(window);
