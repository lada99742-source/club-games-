
/* social.js — рейтинг, турниры, магазин, достижения, история, пополнение, раздел «Ещё» */

function loading(el) {
  el.innerHTML = '<div class="muted" style="padding:30px 0;text-align:center">Загрузка…</div>';
}

function failBox(el, e) {
  el.innerHTML = '<div class="card"><b>Не получилось загрузить</b><div class="muted" style="margin-top:6px">' + esc(e.message) + '</div></div>';
}

function rankRows(rows) {
  if (!rows.length) return '<div class="muted" style="padding:10px 0">Пока никого. Станьте первым!</div>';

  return '<div class="list">' + rows.map(function (r) {
    return '<div class="' + (r.me ? 'me' : '') + '"><span>' + r.rank + '. ' + esc(r.name) + '</span><b>' + fmt(r.score) + '</b></div>';
  }).join('') + '</div>';
}

/* ---------- ПЕРЕКЛЮЧЕНИЕ ЯЗЫКА ---------- */

function socialLanguagePicker() {
  var lang = localStorage.getItem('lang') || 'ru';

  return `
    <div class="card language-card">
      <div style="font-weight:700;margin-bottom:12px">🌐 Язык приложения</div>
      <div class="language-picker">
        <button type="button" data-act="changeLanguage" data-arg="ru" class="${lang === 'ru' ? 'on' : ''}">RU</button>
        <button type="button" data-act="changeLanguage" data-arg="uk" class="${lang === 'uk' ? 'on' : ''}">UA</button>
        <button type="button" data-act="changeLanguage" data-arg="en" class="${lang === 'en' ? 'on' : ''}">EN</button>
      </div>
    </div>
  `;
}

/* ---------- Рейтинг ---------- */

SCREENS.top = {
  tab: 'top',
  title: 'Рейтинг недели',

  mount: function (el) {
    loading(el);

    api('top').then(function (j) {
      if (CUR !== SCREENS.top) return;

      var h = '<div class="card muted">Считается сумма выигрышей на основном счёте с понедельника. Демо-счёт в рейтинге не участвует.</div>';
      h += '<div class="card"><h2 style="margin-top:0">Топ-10</h2>' + rankRows(j.rows) + '</div>';
      h += '<div class="card">' + (j.me ? 'Ваше место: <b>' + j.me.rank + '</b> из ' + j.total + ' · ' + fmt(j.me.score) : 'Вас пока нет в рейтинге. Сыграйте на основном счёте.') + '</div>';

      el.innerHTML = h;
    }).catch(function (e) {
      failBox(el, e);
    });
  }
};

/* ---------- Турниры ---------- */

SCREENS.tours = {
  tab: 'tours',
  title: 'Турниры',

  mount: function (el) {
    loading(el);

    api('tours').then(function (j) {
      if (CUR !== SCREENS.tours) return;

      if (!j.tours.length) {
        el.innerHTML = '<div class="card"><b>Сейчас турниров нет</b><div class="muted" style="margin-top:6px">Следите за новостями в боте: мы сообщим о новом турнире.</div></div>';
        return;
      }

      el.innerHTML = j.tours.map(function (t) {
        return '<div class="card"><div class="row between"><h2 style="margin:0">' + esc(t.name) + '</h2><span class="tag">' + esc(t.from.slice(5)) + ' – ' + esc(t.to.slice(5)) + '</span></div>' +
          '<div class="muted" style="margin:6px 0">Очки: ' + (t.metric === 'оборот' ? 'сумма ваших ставок' : 'сумма выигрышей') + ' на основном счёте.</div>' +
          (t.prize ? '<div class="banner push" style="margin:8px 0"><span>Приз</span><b style="font-size:15px">' + esc(t.prize) + '</b></div>' : '') +
          rankRows(t.rows) +
          '<div style="margin-top:8px">' + (t.me ? 'Вы на <b>' + t.me.rank + '</b> месте · ' + fmt(t.me.score) : 'Вы пока без очков') + '</div></div>';
      }).join('');
    }).catch(function (e) {
      failBox(el, e);
    });
  }
};

/* ---------- Магазин ---------- */

var SHOP = { items: [] };

SCREENS.shop = {
  tab: 'shop',
  title: 'Магазин призов',

  mount: function (el) {
    loading(el);

    api('shop_list').then(function (j) {
      if (CUR !== SCREENS.shop) return;

      SHOP.items = j.items;

      if (!j.items.length) {
        el.innerHTML = '<div class="card"><b>Призов пока нет</b><div class="muted" style="margin-top:6px">Скоро здесь появятся призы за фишки.</div></div>';
        return;
      }

      el.innerHTML = '<div class="card muted">Призы покупаются за фишки основного счёта. После покупки мы свяжемся с вами.</div>' +
        j.items.map(function (it, i) {
          var out = it.stock !== null && it.stock <= 0;

          return '<div class="card row between">' +
            (it.img ? '<img src="' + esc(it.img) + '" alt="" style="width:56px;height:56px;border-radius:12px;object-fit:cover">' : '') +
            '<div style="flex:1;min-width:0"><b>' + esc(it.name) + '</b><div class="muted">' + fmt(it.price) + ' фишек' + (it.stock !== null ? ' · осталось ' + it.stock : '') + '</div></div>' +
            '<button class="btn sm" data-act="shopBuy" data-arg="' + i + '"' + (out ? ' disabled' : '') + '>' + (out ? 'Нет в наличии' : 'Купить') + '</button></div>';
        }).join('');
    }).catch(function (e) {
      failBox(el, e);
    });
  }
};

function askConfirm(text) {
  return new Promise(function (res) {
    if (T && T.showConfirm) {
      try {
        T.showConfirm(text, function (ok) {
          res(!!ok);
        });
        return;
      } catch (e) {}
    }

    res(window.confirm(text));
  });
}

ACTS.shopBuy = function (i) {
  var it = SHOP.items[Number(i)];
  if (!it) return;

  once(async function () {
    if (S.bal.main < it.price) {
      toast('Не хватает фишек на основном счёте: нужно ' + fmt(it.price));
      return;
    }

    if (!(await askConfirm('Купить «' + it.name + '» за ' + fmt(it.price) + ' фишек?'))) return;

    await api('shop_buy', { id: it.id });
    toast('Заказ принят. Мы свяжемся с вами.');
    go('shop');
  });
};

/* ---------- Достижения ---------- */

SCREENS.ach = {
  title: 'Достижения',

  mount: function (el) {
    loading(el);

    api('ach_list').then(function (j) {
      if (CUR !== SCREENS.ach) return;

      el.innerHTML = '<div class="card list">' + j.list.map(function (a) {
        return '<div><div><b style="color:' + (a.done ? 'var(--gold)' : 'var(--text)') + '">' + esc(a.name) + '</b><div class="muted">' + esc(a.desc) + '</div></div><span class="tag">' + (a.done ? 'получено' : 'впереди') + '</span></div>';
      }).join('') + '</div>';
    }).catch(function (e) {
      failBox(el, e);
    });
  }
};

/* ---------- История ---------- */

SCREENS.history = {
  title: 'История',

  mount: function (el) {
    loading(el);

    api('history').then(function (j) {
      if (CUR !== SCREENS.history) return;

      if (!j.rows.length) {
        el.innerHTML = '<div class="card muted">Операций пока нет.</div>';
        return;
      }

      el.innerHTML = '<div class="card list">' + j.rows.map(function (r) {
        var pos = r.amount > 0;

        return '<div><div><b>' + esc(r.type) + (r.note ? ' · ' + esc(r.note) : '') + '</b><div class="muted">' + esc(String(r.ts).slice(5, 16)) + ' · ' + (r.acct === 'main' ? 'основной' : 'демо') + '</div></div><span class="' + (pos ? 'pos' : 'neg') + '">' + (pos ? '+' : '−') + fmt(Math.abs(r.amount)) + '</span></div>';
      }).join('') + '</div>';
    }).catch(function (e) {
      failBox(el, e);
    });
  }
};

/* ---------- Пополнение ---------- */

SCREENS.topup = {
  title: 'Пополнение',

  mount: function (el) {
    var h = '<div class="card"><b>' + esc(S.cfg.topup_text || 'Напишите нам, и мы начислим фишки.') + '</b><div class="muted" style="margin-top:8px">Ваш ID: <b>' + esc(S.me.uid) + '</b>. Он подставится в сообщение.</div></div>';

    if (!S.contacts.length) {
      h += '<div class="card muted">Контакты пока не добавлены.</div>';
    }

    S.contacts.forEach(function (c, i) {
      h += '<div class="card row between">' +
        (c.img ? '<img src="' + esc(c.img) + '" alt="" style="width:48px;height:48px;border-radius:50%;object-fit:cover">' : '') +
        '<div style="flex:1;min-width:0"><b>' + esc(c.name) + '</b><div class="muted">@' + esc(c.tg) + (c.desc ? ' · ' + esc(c.desc) : '') + '</div></div>' +
        '<button class="btn sm" data-act="tgWrite" data-arg="' + i + '">Написать</button></div>';
    });

    el.innerHTML = h;
  }
};

ACTS.tgWrite = function (i) {
  var c = S.contacts[Number(i)];
  if (!c) return;

  var url = 'https://t.me/' + encodeURIComponent(c.tg) + '?text=' + encodeURIComponent('Здравствуйте! Хочу пополнить фишки. Мой ID: ' + S.me.uid);

  api('topup_request', { contact: c.name }).catch(function () {});

  if (T && T.openTelegramLink) {
    T.openTelegramLink(url);
  } else {
    window.open(url, '_blank');
  }
};

/* ---------- «Ещё» ---------- */

SCREENS.more = {
  tab: 'more',
  title: 'Ещё',

  mount: function (el) {
    var items = [
      ['topup', 'Пополнение', 'Как получить фишки'],
      ['history', 'История операций', 'Ставки, выигрыши, начисления'],
      ['ach', 'Достижения', 'Ваши награды']
    ];

    if (S.me.admin) {
      items.push(['admin', 'Админка', 'Игроки, заявки, статистика']);
    }

    var html = socialLanguagePicker();

    html += '<div class="card list">' + items.map(function (x) {
      return '<div><button data-act="go" data-arg="' + x[0] + '" style="background:none;border:0;text-align:left;width:100%;padding:0"><b>' + x[1] + '</b><div class="muted">' + x[2] + '</div></button></div>';
    }).join('') + '</div>';

    html += '<div class="card"><div class="muted">Ваш ID</div><b>' + esc(S.me.uid) + '</b></div>';
    html += '<div class="foot">' + esc(S.cfg.disclaimer || '') + '</div>';

    el.innerHTML = html;
  }
};

/* ---------- Обработчик языка ---------- */

ACTS.changeLanguage = function (lang) {
  if (['ru', 'uk', 'en'].indexOf(lang) === -1) return;

  if (typeof setLanguage === 'function') {
    setLanguage(lang);
  } else {
    localStorage.setItem('lang', lang);
    location.reload();
  }
};
