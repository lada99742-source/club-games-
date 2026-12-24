
/* core.js — состояние, запросы к серверу, навигация, общие элементы, главный экран */

var T = window.Telegram && window.Telegram.WebApp;

var S = {
  acct: localStorage.getItem('acct') === 'main' ? 'main' : 'demo',
  bal: { main: 0, demo: 0 },
  cfg: {},
  me: {},
  slots: [],
  wheel: [],
  scratch: [],
  contacts: [],
  active: {},
  bet: Number(localStorage.getItem('bet')) || 100
};

var SCREENS = {};
var ACTS = {};
var CUR = null;
var CUR_NAME = '';
var STACK = [];

function $(s, r) {
  return (r || document).querySelector(s);
}

function $$(s, r) {
  return Array.prototype.slice.call((r || document).querySelectorAll(s));
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c];
  });
}

function fmt(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
}

function sleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}

function rnd(n) {
  return Math.floor(Math.random() * n);
}

function reduced() {
  return window.matchMedia &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---------- уведомления ----------

var toastTimer;

function toast(msg) {
  var el = $('#toast');
  if (!el) return;

  el.textContent = msg;
  el.classList.add('on');

  clearTimeout(toastTimer);

  toastTimer = setTimeout(function () {
    el.classList.remove('on');
  }, 3200);
}

// ---------- авторизация и запросы ----------

function initData() {
  var q = new URLSearchParams(location.search);

  if (q.get('dev')) {
    return 'dev:' + q.get('dev');
  }

  return T ? T.initData : '';
}

async function api(a, params) {
  var body = Object.assign({
    a: a,
    initData: initData()
  }, params || {});

  var res;

  try {
    res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      body: JSON.stringify(body),
      redirect: 'follow'
    });
  } catch (e) {
    throw new Error('Нет связи с сервером. Проверьте интернет.');
  }

  var j;

  try {
    j = await res.json();
  } catch (e) {
    throw new Error('Сервер ответил неожиданно. Попробуйте ещё раз.');
  }

  if (!j.ok) {
    throw new Error(j.err || 'Ошибка');
  }

  if (j.bal) {
    S.bal = j.bal;
    renderBal();
  }

  if (j.ach_new && j.ach_new.length) {
    setTimeout(function () {
      toast('Новое достижение: ' + j.ach_new.join(', '));
    }, 1200);
  }

  return j;
}

// ---------- события ----------

document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-act]');

  if (!t || t.disabled) return;

  var f = ACTS[t.dataset.act];

  if (f) {
    f(t.dataset.arg, t, e);
  }
});

// ---------- защита от двойного нажатия ----------

var BUSY = false;

async function once(fn) {
  if (BUSY) return;

  BUSY = true;

  try {
    await fn();
  } catch (e) {
    toast(e.message || 'Ошибка');
  } finally {
    BUSY = false;
  }
}

// ---------- навигация ----------

function go(name, arg, noPush) {
  var sc = SCREENS[name];

  if (!sc) return;

  if (CUR && CUR.unmount) {
    try {
      CUR.unmount();
    } catch (e) {
      /* ignore */
    }
  }

  if (sc.tab) {
    STACK = [];
  } else if (!noPush && CUR_NAME && CUR_NAME !== name) {
    STACK.push(CUR_NAME);
  }

  CUR = sc;
  CUR_NAME = name;

  $('#title').textContent =
  sc.title || 'CHIPALINO GAMES';

  $('#back').hidden = !!sc.tab;

  document.body.classList.toggle('notabs', !sc.tab);

  $$('#tabs button').forEach(function (b) {
    b.classList.toggle('on', b.id === 't-' + (sc.tab || ''));
  });

  var v = $('#view');

  v.innerHTML = '';

  window.scrollTo(0, 0);

  sc.mount(v, arg);

  try {
    if (T && T.BackButton) {
      if (sc.tab) {
        T.BackButton.hide();
      } else {
        T.BackButton.show();
      }
    }
  } catch (e) {
    /* ignore */
  }
}

ACTS.back = function () {
  go(STACK.length ? STACK.pop() : 'home', null, true);
};

ACTS.tab = function (name) {
  go(name);
};

ACTS.go = function (name) {
  go(name);
};

try {
  if (T && T.BackButton) {
    T.BackButton.onClick(function () {
      ACTS.back();
    });
  }
} catch (e) {
  /* ignore */
}

// ---------- баланс и счета ----------

function renderBal() {
  var bal = $('#bal');
  var balname = $('#balname');
  var demo = $('#acct-demo');
  var main = $('#acct-main');

  if (bal) {
    bal.textContent = fmt(S.bal[S.acct]);
  }

  if (balname) {
    balname.textContent =
      S.acct === 'main' ? 'Основной счёт' : 'Демо-счёт';
  }

  if (demo) {
    demo.classList.toggle('on', S.acct === 'demo');
  }

  if (main) {
    main.classList.toggle('on', S.acct === 'main');
  }

  if (CUR && CUR.refresh) {
    CUR.refresh();
  }
}

ACTS.acct = function (a) {
  if (BUSY) return;

  S.acct = a;
  localStorage.setItem('acct', a);

  renderBal();

  if (CUR && CUR.onAcct) {
    CUR.onAcct();
  }
};

// ---------- ставка ----------

function limits() {
  return {
    min: S.cfg.bet_min || 10,
    max: S.acct === 'main'
      ? (S.cfg.bet_max || 5000)
      : (S.cfg.demo_bet_max || 50000)
  };
}

function clampBet(v) {
  var l = limits();

  v = Math.floor(Number(v)) || l.min;

  return Math.max(l.min, Math.min(l.max, v));
}

function setBet(v) {
  S.bet = clampBet(v);

  localStorage.setItem('bet', S.bet);

  var i = $('#betin');

  if (i) {
    i.value = S.bet;
  }

  $$('.chip[data-act=betset]').forEach(function (c) {
    c.classList.toggle('on', Number(c.dataset.arg) === S.bet);
  });
}

function getBet() {
  var i = $('#betin');

  setBet(i ? i.value : S.bet);

  return S.bet;
}

function betBox() {
  var h =
    '<div class="bet card" id="betbox">' +
      '<div class="lbl">Ставка</div>' +
      '<div class="betrow">' +
        '<button class="sq" data-act="betdec" aria-label="Уменьшить">−</button>' +
        '<input id="betin" class="betin" inputmode="numeric" aria-label="Размер ставки" value="' + clampBet(S.bet) + '">' +
        '<button class="sq" data-act="betinc" aria-label="Увеличить">+</button>' +
      '</div>' +
      '<div class="chips">';

  [10, 50, 100, 500, 1000].forEach(function (v) {
    h +=
      '<button class="chip' +
      (v === clampBet(S.bet) ? ' on' : '') +
      '" data-act="betset" data-arg="' + v + '">' +
      v +
      '</button>';
  });

  return h + '<button class="chip" data-act="betmax">Макс</button></div></div>';
}

ACTS.betdec = function () {
  setBet(getBet() / 2);
};

ACTS.betinc = function () {
  setBet(getBet() * 2);
};

ACTS.betset = function (v) {
  setBet(v);
};

ACTS.betmax = function () {
  setBet(
    Math.min(
      limits().max,
      Math.max(limits().min, S.bal[S.acct])
    )
  );
};

document.addEventListener('change', function (e) {
  if (e.target.id === 'betin') {
    setBet(e.target.value);
  }
});

function lockBet(on) {
  var b = $('#betbox');

  if (b) {
    b.classList.toggle('locked', !!on);
  }
}

// ---------- персонажи и реакции игр ----------

var MASCOT_PHRASES = {
  slots: {
    win: [
      'Вот это комбинация! Красиво!',
      'Семёрки сегодня на твоей стороне!',
      'Джекпот уже близко!',
      'Отличный результат!',
      'Удача улыбается тебе!',
      'Вот это вращение!',
      'Символы встали идеально!',
      'Сегодня ты в ударе!',
      'Так держать!',
      'Красота! Продолжай!',
      'Машина выдала результат!',
      'Неплохо получилось!',
      'Вот это я понимаю удача!',
      'Слот сегодня добрый!',
      'Поймал хорошую комбинацию!'
    ],
    lose: [
      'Не повезло! Попробуем ещё?',
      'В этот раз символы подвели.',
      'Не сдавайся так быстро!',
      'Следующее вращение может удивить.',
      'Удача пока присматривается.',
      'Почти получилось!',
      'Слоты сегодня капризничают.',
      'Бывает и такое.',
      'Не расстраивайся!',
      'Попробуем поймать комбинацию снова.',
      'Сегодня символы вредничают.',
      'Ещё один шанс?',
      'Не каждый спин победный.',
      'Удача любит настойчивых!',
      'В следующий раз может повезти!'
    ]
  },

  rocket: {
    win: [
      'Успел забрать! Отличный полёт!',
      'Вот это высота!',
      'Красиво вышел из ракеты!',
      'Профит успешно зафиксирован!',
      'Ты вовремя нажал!',
      'Отличный расчёт!',
      'Ракета принесла результат!',
      'Вот это реакция!',
      'Улетели красиво!',
      'Ты контролируешь полёт!',
      'Хороший момент для выхода!',
      'Так держать, пилот!',
      'Удачный запуск!',
      'Высота покорена!',
      'Забрал вовремя!'
    ],
    lose: [
      'Ракета улетела без тебя!',
      'Нужно было выходить раньше.',
      'Полёт оказался слишком коротким.',
      'Не успели приземлиться!',
      'В следующий раз будь внимательнее.',
      'Ракета сегодня непредсказуема.',
      'Не каждый запуск удачный.',
      'Слишком рискованный полёт!',
      'Бывает, пилот!',
      'Попробуем ещё один запуск?',
      'Высота оказалась опасной.',
      'В этот раз не повезло.',
      'Ракета оказалась быстрее!',
      'Не расстраивайся, пилот!',
      'Следующий запуск — новый шанс!'
    ]
  },

  blackjack: {
    win: [
      'Отличная игра! До 21!',
      'Карты сегодня за тебя!',
      'Вот это комбинация!',
      'Дилер повержен!',
      'Хладнокровная победа!',
      'Прекрасный результат!',
      'Ты переиграл дилера!',
      'Вот это расчёт!',
      'Блэкджек! Красиво!',
      'Карты легли идеально!',
      'Отличный ход!',
      'Сегодня ты за столом главный!',
      'Уверенная победа!',
      'Так держать!',
      'Дилер сегодня не справился!'
    ],
    lose: [
      'Дилер оказался сильнее.',
      'Карты сегодня подвели.',
      'Не повезло в этот раз.',
      'Следующая раздача — новый шанс!',
      'Не торопись с решениями.',
      'Такое случается за столом.',
      'Сегодня карты капризничают.',
      'Не каждая раздача победная.',
      'Попробуем отыграть красиво?',
      'Главное — сохранять спокойствие.',
      'Дилер забрал эту раздачу.',
      'Бывает даже у лучших!',
      'В следующий раз повезёт!',
      'Не сдавайся после одной раздачи.',
      'Карты ещё могут удивить!'
    ]
  },

  mines: {
    win: [
      'Ты нашёл безопасный путь!',
      'Отличная осторожность!',
      'Ни одной ошибки!',
      'Красиво обошёл мины!',
      'Риск оправдался!',
      'Ты настоящий сапёр!',
      'Отличный выбор клеток!',
      'Удача была рядом!',
      'Чистое прохождение!',
      'Ты справился!',
      'Вот это выдержка!',
      'Мины тебя не остановили!',
      'Забирай заслуженную победу!',
      'Отличная работа!',
      'Сегодня ты осторожен!'
    ],
    lose: [
      'Осторожнее! Там была мина!',
      'Одна ошибка — и взрыв!',
      'На этот раз не повезло.',
      'Мины оказались хитрее.',
      'Нужно было остановиться раньше.',
      'Будь внимательнее!',
      'Опасная клетка!',
      'Не каждый путь безопасен.',
      'Сапёр ошибается один раз!',
      'В следующий раз повезёт.',
      'Мина испортила планы!',
      'Риск оказался слишком высоким.',
      'Попробуем ещё раз?',
      'Не торопись открывать клетки.',
      'Такое бывает даже с профи!'
    ]
  },

  plinko: {
    win: [
      'Шарик попал куда надо!',
      'Вот это траектория!',
      'Отличное попадание!',
      'Красиво отскочил!',
      'Удача на твоей стороне!',
      'Шарик принёс результат!',
      'Вот это падение!',
      'Отличный бросок!',
      'Прекрасный результат!',
      'Сегодня шарик послушный!',
      'Попадание точно в цель!',
      'Вот это удача!',
      'Хороший множитель!',
      'Так держать!',
      'Шарик не подвёл!'
    ],
    lose: [
      'Шарик выбрал не тот путь.',
      'На этот раз мимо.',
      'Не повезло с траекторией.',
      'Попробуем другой бросок?',
      'Шарик сегодня непредсказуем.',
      'Не каждый отскок удачный.',
      'В следующий раз повезёт!',
      'Почти попали!',
      'Бывает и такое.',
      'Шарик решил пошутить.',
      'Множитель оказался скромным.',
      'Не расстраивайся!',
      'Попробуем ещё раз?',
      'Сегодня траектория подвела.',
      'Новый бросок — новый шанс!'
    ]
  },

  wheel: {
    win: [
      'Колесо выбрало тебя!',
      'Вот это сектор!',
      'Отличное вращение!',
      'Удача остановилась здесь!',
      'Красивый выигрыш!',
      'Колесо сегодня доброе!',
      'Сектор оказался счастливым!',
      'Вот это результат!',
      'Повезло с остановкой!',
      'Отличное попадание!',
      'Сегодня удача крутится рядом!',
      'Красиво выпало!',
      'Хороший результат!',
      'Колесо на твоей стороне!',
      'Так держать!'
    ],
    lose: [
      'Колесо выбрало другой сектор.',
      'На этот раз не повезло.',
      'Попробуем прокрутить снова?',
      'Удача остановилась не там.',
      'Не тот сектор!',
      'Колесо сегодня хитрит.',
      'Бывает и такое!',
      'Следующее вращение — новый шанс.',
      'Почти попали!',
      'Не расстраивайся!',
      'Сегодня сектор подвёл.',
      'Колесо непредсказуемо!',
      'В следующий раз повезёт!',
      'Не каждый оборот победный.',
      'Продолжим игру?'
    ]
  },

  scratch: {
    win: [
      'Под стёртым слоем был приз!',
      'Вот это открытие!',
      'Отличная находка!',
      'Скретч принёс удачу!',
      'Красиво получилось!',
      'Приз найден!',
      'Сегодня повезло!',
      'Вот это сюрприз!',
      'Отличный результат!',
      'Удача скрывалась под слоем!',
      'Ты нашёл выигрыш!',
      'Прекрасное открытие!',
      'Скретч сегодня щедрый!',
      'Так держать!',
      'Вот это билет!'
    ],
    lose: [
      'В этот раз приз спрятался.',
      'Не повезло с билетом.',
      'Попробуем другой скретч?',
      'Под слоем ничего не оказалось.',
      'Не каждый билет выигрышный.',
      'Сегодня билет подвёл.',
      'Бывает и такое!',
      'Следующий билет может удивить.',
      'Не расстраивайся!',
      'Удача пока спряталась.',
      'Почти получилось!',
      'Попробуем ещё раз?',
      'Сегодня без приза.',
      'В следующий раз повезёт!',
              'Новый билет — новый шанс!'
    ]
  }
};

var MASCOT_LAST = {};

function gameMascotHTML(game) {
  var names = {
    slots: 'Слоты',
    rocket: 'Ракета',
    blackjack: 'Блэкджек',
    mines: 'Мины',
    plinko: 'Plinko',
    wheel: 'Колесо',
    scratch: 'Скретч'
  };

  return (
    '<div class="game-mascot" id="game-mascot">' +
      '<div class="game-mascot__image">' +
        '<img src="images/characters/' + esc(game) + '.png" alt="' +
          esc(names[game] || 'Персонаж') + '" ' +
          'onerror="this.style.display=\'none\'">' +
      '</div>' +
      '<div class="game-mascot__speech">' +
        '<b>' + esc(names[game] || 'Персонаж') + '</b>' +
        '<span id="mascot-phrase">Ну что, сыграем?</span>' +
      '</div>' +
    '</div>'
  );
}

function gameReact(game, result) {
  var group = MASCOT_PHRASES[game];
  var el = $('#mascot-phrase');

  if (!group || !group[result] || !el) return;

  var phrases = group[result];
  var last = MASCOT_LAST[game + '_' + result];
  var available = phrases.filter(function (p) {
    return p !== last;
  });

  if (!available.length) available = phrases;

  var phrase = available[rnd(available.length)];

  MASCOT_LAST[game + '_' + result] = phrase;
  el.textContent = phrase;
}
// ---------- общие элементы ----------

function banner(kind, text, amount) {
  return '<div class="banner ' + kind + '">' +
    '<span>' + text + '</span>' +
    '<b>' + amount + '</b>' +
  '</div>';
}

function setBanner(id, kind, text, amount) {
  var el = $(id);

  if (el) {
    el.innerHTML = kind ? banner(kind, text, amount) : '';
  }
}

// ---------- игры ----------

var ICON = {
  slots: '',
  rocket: '',
  blackjack: '',
  mines: '',
  plinko: '',
  wheel: '',
  scratch: ''
};

var GAME_LIST = [
  ['slots', 'Слоты'],
  ['rocket', 'Ракета'],
  ['blackjack', 'Блэкджек'],
  ['mines', 'Мины'],
  ['plinko', 'Plinko'],
  ['wheel', 'Колесо'],
  ['scratch', 'Скретч']
];

var GAME_SUB = {
  slots: 'Три в ряд',
  rocket: 'Успей забрать',
  blackjack: 'До 21',
  mines: 'Обходи мины',
  plinko: 'Шарик падает',
  wheel: 'Крути колесо',
  scratch: 'Сотри и узнай'
};

// ---------- главный экран ----------

SCREENS.home = {
  tab: 'home',
  title: '',

  mount: function (el) {
    var cfg = S.cfg || {};
    var h = '';

    // Незавершённые игры
    var resume = Object.keys(S.active || {}).filter(function (k) {
      return !!S.active[k];
    });

    // Баланс
    h +=
      '<div class="home-wallet">' +
        '<div class="home-wallet__row">' +

          '<div class="home-wallet__item">' +
            '<span>ОСНОВНОЙ СЧЁТ</span>' +
            '<b id="hm-main">' + fmt(S.bal.main) + '</b>' +
          '</div>' +

          '<div class="home-wallet__item">' +
            '<span>ДЕМО-СЧЁТ</span>' +
            '<b id="hm-demo">' + fmt(S.bal.demo) + '</b>' +
          '</div>' +

        '</div>' +

        '<div class="home-wallet__actions">' +
          '<button class="btn" data-act="go" data-arg="topup">' +
            'ПОПОЛНИТЬ СЧЁТ' +
          '</button>' +

          '<button class="btn ghost" data-act="demoRefill" id="demoBtn" hidden>' +
            'Пополнить демо' +
          '</button>' +
        '</div>' +

        '<div class="home-wallet__note">' +
          'Основные фишки начисляет администратор после вашего сообщения. Демо-фишки бесплатные.' +
        '</div>' +
      '</div>';

    // Незавершённые раунды
    if (resume.length) {
      h +=
        '<div class="card">' +
          '<div class="muted">Есть незавершённый раунд</div>' +
          '<div class="row" style="margin-top:8px">';

      resume.forEach(function (g) {
        var game = GAME_LIST.filter(function (x) {
          return x[0] === g;
        })[0];

        h +=
          '<button class="btn sm" data-act="go" data-arg="' +
          esc(g) + '">' +
          'Продолжить: ' +
          (game ? esc(game[1]) : esc(g)) +
          '</button>';
      });

      h += '</div></div>';
    }

    // Список игр
    h += '<h2 class="games-heading">ИГРЫ</h2>';
    h += '<div class="games-list">';

    GAME_LIST.forEach(function (g) {
      h +=
        '<button class="game game-row" data-act="go" data-arg="' +
          esc(g[0]) + '">' +

          '<div class="ic game-icon game-icon-' + esc(g[0]) + '"></div>' +

          '<div class="game-info">' +
            '<b>' + esc(g[1]) + '</b>' +
            '<span>' + esc(GAME_SUB[g[0]] || '') + '</span>' +
          '</div>' +

          '<span class="game-arrow">›</span>' +
        '</button>';
    });

    h += '</div>';

    // Нижняя надпись
    h +=
      '<div class="foot">' +
        esc(cfg.disclaimer || '') +
      '</div>';

    el.innerHTML = h;

    this.refresh();
  },

  refresh: function () {
    var m = $('#hm-main');
    var d = $('#hm-demo');

    if (m) {
      m.textContent = fmt(S.bal.main);
    }

    if (d) {
      d.textContent = fmt(S.bal.demo);
    }

    var b = $('#demoBtn');

    if (b) {
      b.hidden = !(S.bal.demo < (S.cfg.demo_refill_below || 100));
    }
  },

  onAcct: function () {
    this.refresh();
  }
};

ACTS.demoRefill = function () {
  once(async function () {
    var j = await api('demoRefill');

    toast('Демо-счёт пополнен на ' + fmt(j.added));

    SCREENS.home.refresh();
  });
};

// ---------- символы слотов ----------

var SYMS = {
  seven:
    '<svg viewBox="0 0 56 56"><text x="28" y="45" text-anchor="middle" font-family="Space Grotesk,sans-serif" font-weight="700" font-size="52" fill="#FF6B7A">7</text></svg>',

  diamond:
    '<svg viewBox="0 0 56 56"><polygon points="28,6 48,24 28,50 8,24" fill="#4FD1F5"/><polygon points="8,24 48,24 28,50" fill="#2B9CC4"/></svg>',

  star:
    '<svg viewBox="0 0 56 56"><polygon points="28,5 34.5,20.5 51,22 38.5,33 42.5,49.5 28,41 13.5,49.5 17.5,33 5,22 21.5,20.5" fill="#F6BE42"/></svg>',

  bar:
    '<svg viewBox="0 0 56 56"><rect x="6" y="15" width="44" height="26" rx="6" fill="#8B6CFF"/><rect x="6" y="26" width="44" height="4" fill="#0E1120" fill-opacity="0.35"/></svg>',

  ring:
    '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="17" fill="none" stroke="#F68DB0" stroke-width="9"/></svg>',

  lemon:
    '<svg viewBox="0 0 56 56"><ellipse cx="28" cy="30" rx="19" ry="14" fill="#F2D95C"/><path d="M36 12c4 0 8 3 8 7-4 0-8-3-8-7z" fill="#34D399"/></svg>'
};

function symHTML(s) {
  if (s.img) {
    return '<img src="' + esc(s.img) + '" alt="' + esc(s.name) + '">';
  }

  return SYMS[s.code] ||
    '<svg viewBox="0 0 56 56">' +
      '<circle cx="28" cy="28" r="18" fill="#6B4BF0"/>' +
      '<text x="28" y="35" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">' +
        esc((s.name || '?').charAt(0)) +
      '</text>' +
    '</svg>';
}

// ---------- запуск приложения ----------

async function boot() {
  var v = $('#view');

  v.innerHTML =
    '<div class="muted" style="padding:40px 0;text-align:center">' +
      'Загрузка…' +
    '</div>';

  try {
    if (T) {
      T.ready();
      T.expand();

      try {
        T.setHeaderColor('#080818');
        T.setBackgroundColor('#080818');
      } catch (e) {
        /* старый клиент */
      }
    }

    var j = await api('init');

    S.me = j.me;
    S.cfg = j.cfg;
    S.slots = j.slots;
    S.wheel = j.wheel;
    S.scratch = j.scratch;
    S.contacts = j.contacts;
    S.active = j.active;

    document.title = 'CHIPALINO GAMES';

    renderBal();
    setBet(S.bet);

    var q = new URLSearchParams(location.search).get('go');

    var map = {
      topup: 'topup',
      shop: 'shop',
      tours: 'tours',
      top: 'top'
    };

    go(map[q] || 'home');

  } catch (e) {
    v.innerHTML =
      '<div class="card">' +
        '<b>Не удалось открыть игру</b>' +
        '<div class="muted" style="margin:8px 0 12px">' +
          esc(e.message) +
        '</div>' +
        '<button class="btn" onclick="boot()">Повторить</button>' +
      '</div>';
  }
}

