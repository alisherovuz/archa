// Uzbekistan's 14 regions, and people abroad, for "Viloyatlar bellashuvi": shared by the server and the Mini App.
// Ids never change (they are stored in users.region). Each name is [full, short]: the short one fits on a bauble.
(function (root) {
  var R = [
    { id: 1, uz: ['Toshkent shahri', 'Toshkent'], ru: ['Ташкент', 'Ташкент'], en: ['Tashkent city', 'Tashkent'] },
    { id: 2, uz: ['Toshkent viloyati', 'T.viloyat'], ru: ['Ташкентская обл.', 'Ташк.обл'], en: ['Tashkent region', 'Tash.reg'] },
    { id: 3, uz: ['Andijon', 'Andijon'], ru: ['Андижан', 'Андижан'], en: ['Andijan', 'Andijan'] },
    { id: 4, uz: ['Buxoro', 'Buxoro'], ru: ['Бухара', 'Бухара'], en: ['Bukhara', 'Bukhara'] },
    { id: 5, uz: ['Farg\'ona', 'Farg\'ona'], ru: ['Фергана', 'Фергана'], en: ['Fergana', 'Fergana'] },
    { id: 6, uz: ['Jizzax', 'Jizzax'], ru: ['Джизак', 'Джизак'], en: ['Jizzakh', 'Jizzakh'] },
    { id: 7, uz: ['Xorazm', 'Xorazm'], ru: ['Хорезм', 'Хорезм'], en: ['Khorezm', 'Khorezm'] },
    { id: 8, uz: ['Namangan', 'Namangan'], ru: ['Наманган', 'Наманган'], en: ['Namangan', 'Namangan'] },
    { id: 9, uz: ['Navoiy', 'Navoiy'], ru: ['Навои', 'Навои'], en: ['Navoi', 'Navoi'] },
    { id: 10, uz: ['Qashqadaryo', 'Qashqa'], ru: ['Кашкадарья', 'Кашкад.'], en: ['Kashkadarya', 'Kashka'] },
    { id: 11, uz: ['Qoraqalpog\'iston', 'Q.qalpoq'], ru: ['Каракалпакстан', 'Каракалп.'], en: ['Karakalpakstan', 'Karakalp.'] },
    { id: 12, uz: ['Samarqand', 'Samarqand'], ru: ['Самарканд', 'Самарканд'], en: ['Samarkand', 'Samarkand'] },
    { id: 13, uz: ['Sirdaryo', 'Sirdaryo'], ru: ['Сырдарья', 'Сырдарья'], en: ['Syrdarya', 'Syrdarya'] },
    { id: 14, uz: ['Surxondaryo', 'Surxon'], ru: ['Сурхандарья', 'Сурхан'], en: ['Surkhandarya', 'Surkhan'] },
    // not in the race: people abroad still light the tree, and are shown on their own line under it
    { id: 15, abroad: true, uz: ['Xorijdagilar', 'Xorij'], ru: ['За рубежом', 'Зарубеж'], en: ['Abroad', 'Abroad'] }
  ];
  var api = {
    list: R,
    byId: function (id) { for (var i = 0; i < R.length; i++) { if (R[i].id === Number(id)) { return R[i]; } } return null; },
    name: function (id, lang, short) { var r = api.byId(id); if (!r) { return ''; } return (r[lang] || r.uz)[short ? 1 : 0]; }
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.REGIONS = api; }
})(this);
