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

/* Перевод с запасным текстом */
function tx(key, fallback) {
  if (typeof window.t === 'function') {
    var result = window.t(key);
    if (result && result !== key) return result;
  }

  if (typeof t === 'function') {
    var result2 = t(key);
    if (result2 && result2 !== key) return result2;
  }

  return fallback || key;
}

function currentLang() {
  return localStorage.getItem('lang') || 'ru';
}

function fmt(n) {
  return String(Math.round(Number(n) || 0))
    .replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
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
    throw new Error(tx(
      'no_connection',
      currentLang() === 'uk'
        ? 'Немає зв’язку із сервером. Перевірте інтернет.'
        : currentLang() === 'en'
          ? 'No connection to the server. Check your internet.'
          : 'Нет связи с сервером. Проверьте интернет.'
    ));
  }

  var j;

  try {
    j = await res.json();
  } catch (e) {
    throw new Error(tx(
      'server_error',
      currentLang() === 'uk'
        ? 'Сервер відповів неочікувано. Спробуйте ще раз.'
        : currentLang() === 'en'
          ? 'Unexpected server response. Please try again.'
          : 'Сервер ответил неожиданно. Попробуйте ещё раз.'
    ));
  }

  if (!j.ok) {
    throw new Error(j.err || tx('error', 'Ошибка'));
  }

  if (j.bal) {
    S.bal = j.bal;
    renderBal();
  }

  if (j.ach_new && j.ach_new.length) {
    setTimeout(function () {
      var prefix = tx(
        'new_achievement',
        currentLang() === 'uk'
          ? 'Нове досягнення: '
          : currentLang() === 'en'
            ? 'New achievement: '
            : 'Новое достижение: '
      );

      toast(prefix + j.ach_new.join(', '));
    }, 1200);
  }

  return j;
}

// ---------- события ----------

document.addEventListener('click', function (e) {
  var target = e.target.closest('[data-act]');

  if (!target || target.disabled) return;

  var f = ACTS[target.dataset.act];

  if (f) {
    f(target.dataset.arg, target, e);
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
    toast(e.message || tx('error', 'Ошибка'));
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

  var title = sc.title || 'CHIPALINO GAMES';

  if (typeof title === 'function') {
    title = title();
  }

  $('#title').textContent = title;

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
    if (typeof applyStaticLanguage === 'function') {
      applyStaticLanguage();
    }
  } catch (e) {
    /* ignore */
  }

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
    balname.textContent = S.acct === 'main'
      ? tx('main_account', 'Основной счёт')
      : tx('demo_account', 'Демо-счёт');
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
  return '<div class="bet card" id="betbox">' +
    '<div class="lbl">' + esc(tx('bet', 'Ставка')) + '</div>' +
    '<div class="betrow">' +
      '<button class="sq" data-act="betdec">½</button>' +
      '<input id="betin" class="betin" inputmode="numeric" aria-label="' +
        esc(tx('bet_size', 'Размер ставки')) + '" value="' + clampBet(S.bet) + '">' +
      '<button class="sq" data-act="betinc">×2</button>' +
      '<button class="sq sq-max" data-act="betmax">' + esc(tx('max', 'Макс')) + '</button>' +
    '</div></div>';
}

/* Ставка на главных кнопках: data-label="Крутить" -> «Крутить · 100» */
function stakeLabels() {
  var list = $$('[data-label]');
  if (!list.length) return;

  var i = $('#betin');
  var bet = clampBet(i ? i.value : S.bet);

  list.forEach(function (b) {
    b.textContent = b.dataset.label + ' · ' + fmt(bet * (Number(b.dataset.count) || 1));
  });
}

document.addEventListener('click', function () { setTimeout(stakeLabels, 0); });
document.addEventListener('change', function () { setTimeout(stakeLabels, 0); });

/* «?» — правила игр */
var HELP = {
  slots: [
    'Выигрыш: 3 и больше одинаковых символов на активной линии слева направо. 3, 4 или 5 Scatter дают 10, 15 или 20 фриспинов. Во фриспинах Wild остаётся на месте, множители Wild на линии складываются (не больше ×100).',
    'Виграш: 3 і більше однакових символів на активній лінії зліва направо. 3, 4 або 5 Scatter дають 10, 15 або 20 фріспінів. У фріспінах Wild залишається на місці, множники Wild на лінії додаються (не більше ×100).',
    'Win with 3 or more matching symbols on an active line, left to right. 3, 4 or 5 Scatters give 10, 15 or 20 free spins. During free spins Wilds stay, and their multipliers on a line add up (max ×100).'
  ],
  rocket: [
    'Множитель растёт, пока ракета летит. Нажмите «Забрать» до взрыва. Автовывод заберёт сам на выбранном множителе.',
    'Множник росте, поки ракета летить. Натисніть «Забрати» до вибуху. Автовивід забере сам на обраному множнику.',
    'The multiplier grows while the rocket flies. Cash out before it crashes, or set auto cashout.'
  ],
  mines: [
    'Открывайте клетки без мин: каждая повышает множитель. Мина — раунд проигран. Забрать можно после любой открытой клетки.',
    'Відкривайте клітинки без мін: кожна підвищує множник. Міна — раунд програно. Забрати можна після будь-якої відкритої клітинки.',
    'Open safe cells to raise the multiplier. A mine ends the round. You can cash out after any safe cell.'
  ],
  blackjack: [
    'Наберите больше дилера, но не больше 21. Дилер берёт до 17. Удвоить можно на двух картах (ещё одна карта). Split разделяет две равные карты на две руки.',
    'Наберіть більше за дилера, але не більше 21. Дилер бере до 17. Подвоїти можна на двох картах (ще одна карта). Split ділить дві рівні карти на дві руки.',
    'Beat the dealer without going over 21. Dealer draws to 17. Double takes one more card. Split turns two equal cards into two hands.'
  ],
  plinko: [
    'Шарик падает через ряды штырьков. Выплата — множитель сектора, куда он попал. Риск и число рядов меняют множители.',
    'Кулька падає крізь ряди штирів. Виплата — множник сектора, куди вона влучила. Ризик і кількість рядів змінюють множники.',
    'The ball drops through pegs. You get the multiplier of the slot it lands in. Risk and rows change the multipliers.'
  ],
  wheel: [
    'Крутите колесо: выплата равна ставке, умноженной на множитель выпавшего сектора.',
    'Крутіть колесо: виплата дорівнює ставці, помноженій на множник сектора.',
    'Spin the wheel: you get your bet times the sector multiplier.'
  ],
  scratch: [
    'Купите карту и откройте клетки. Три одинаковых множителя — выигрыш с этим множителем.',
    'Купіть картку та відкрийте клітинки. Три однакові множники — виграш із цим множником.',
    'Buy a card and open the cells. Three equal multipliers pay that multiplier.'
  ]
};

ACTS.help = function (game) {
  var lang = currentLang();
  var text = HELP[game][lang === 'uk' ? 1 : lang === 'en' ? 2 : 0];

  $('#view').insertAdjacentHTML('beforeend',
    '<div class="sheet" id="helpsheet"><div class="box card"><div style="line-height:1.5">' +
    esc(text) + '</div><button class="btn" data-act="helpClose">OK</button></div></div>');
};

ACTS.helpClose = function () {
  var h = $('#helpsheet');
  if (h) h.remove();
};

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
    win: {
      ru: ['Вот это комбинация! Красиво!', 'Удача улыбается тебе!', 'Отличный результат!', 'Так держать!'],
      uk: ['Оце комбінація! Красиво!', 'Удача тобі усміхається!', 'Чудовий результат!', 'Так тримати!'],
      en: ['What a combination!', 'Luck is on your side!', 'Great result!', 'Keep it up!']
    },
    lose: {
      ru: ['Не повезло! Попробуем ещё?', 'Не сдавайся так быстро!', 'Следующее вращение может удивить.'],
      uk: ['Не пощастило! Спробуємо ще?', 'Не здавайся так швидко!', 'Наступне обертання може здивувати.'],
      en: ['Unlucky! Try again?', 'Do not give up so soon!', 'The next spin may surprise you.']
    }
  },
  rocket: {
    win: {
      ru: ['Успел забрать! Отличный полёт!', 'Вот это высота!', 'Ты вовремя нажал!', 'Так держать, пилот!'],
      uk: ['Встиг забрати! Чудовий політ!', 'Оце висота!', 'Ти вчасно натиснув!', 'Так тримати, пілоте!'],
      en: ['You cashed out in time!', 'What a flight!', 'Perfect timing!', 'Keep it up, pilot!']
    },
    lose: {
      ru: ['Ракета улетела без тебя!', 'В следующий раз будь внимательнее.', 'Следующий запуск — новый шанс!'],
      uk: ['Ракета полетіла без тебе!', 'Наступного разу будь уважнішим.', 'Наступний запуск — новий шанс!'],
      en: ['The rocket flew away without you!', 'Be quicker next time.', 'The next launch is a new chance!']
    }
  },
  blackjack: {
    win: {
      ru: ['Отличная игра!', 'Дилер повержен!', 'Вот это расчёт!', 'Уверенная победа!'],
      uk: ['Чудова гра!', 'Дилера переможено!', 'Оце розрахунок!', 'Впевнена перемога!'],
      en: ['Great game!', 'The dealer is beaten!', 'Perfect calculation!', 'A confident win!']
    },
    lose: {
      ru: ['Дилер оказался сильнее.', 'Не повезло в этот раз.', 'Следующая раздача — новый шанс!'],
      uk: ['Дилер виявився сильнішим.', 'Цього разу не пощастило.', 'Наступна роздача — новий шанс!'],
      en: ['The dealer was stronger.', 'Unlucky this time.', 'The next hand is a new chance!']
    }
  },
  mines: {
    win: {
      ru: ['Ты нашёл безопасный путь!', 'Отличная осторожность!', 'Ты настоящий сапёр!', 'Ты справился!'],
      uk: ['Ти знайшов безпечний шлях!', 'Чудова обережність!', 'Ти справжній сапер!', 'Ти впорався!'],
      en: ['You found a safe path!', 'Great caution!', 'You are a real minesweeper!', 'You did it!']
    },
    lose: {
      ru: ['Осторожнее! Там была мина!', 'На этот раз не повезло.', 'Попробуем ещё раз?'],
      uk: ['Обережніше! Там була міна!', 'Цього разу не пощастило.', 'Спробуємо ще раз?'],
      en: ['Careful! There was a mine!', 'Unlucky this time.', 'Shall we try again?']
    }
  },
  plinko: {
    win: {
      ru: ['Шарик попал куда надо!', 'Отличное попадание!', 'Удача на твоей стороне!'],
      uk: ['Кулька потрапила куди треба!', 'Чудове влучання!', 'Удача на твоєму боці!'],
      en: ['The ball landed perfectly!', 'Great hit!', 'Luck is on your side!']
    },
    lose: {
      ru: ['Шарик выбрал не тот путь.', 'На этот раз мимо.', 'Попробуем другой бросок?'],
      uk: ['Кулька обрала не той шлях.', 'Цього разу повз.', 'Спробуємо інший кидок?'],
      en: ['The ball took the wrong path.', 'Missed this time.', 'Try another drop?']
    }
  },
  wheel: {
    win: {
      ru: ['Колесо выбрало тебя!', 'Отличное вращение!', 'Красивый выигрыш!'],
      uk: ['Колесо обрало тебе!', 'Чудове обертання!', 'Гарний виграш!'],
      en: ['The wheel chose you!', 'Great spin!', 'Beautiful win!']
    },
    lose: {
      ru: ['Колесо выбрало другой сектор.', 'На этот раз не повезло.', 'Следующее вращение — новый шанс.'],
      uk: ['Колесо обрало інший сектор.', 'Цього разу не пощастило.', 'Наступне обертання — новий шанс.'],
      en: ['The wheel chose another sector.', 'Unlucky this time.', 'The next spin is a new chance.']
    }
  },
  scratch: {
    win: {
      ru: ['Под стёртым слоем был приз!', 'Приз найден!', 'Вот это сюрприз!'],
      uk: ['Під стертым шаром був приз!', 'Приз знайдено!', 'Оце сюрприз!'],
      en: ['There was a prize underneath!', 'Prize found!', 'What a surprise!']
    },
    lose: {
      ru: ['В этот раз приз спрятался.', 'Не повезло с билетом.', 'Следующий билет может удивить.'],
      uk: ['Цього разу приз сховався.', 'Не пощастило з квитком.', 'Наступний квиток може здивувати.'],
      en: ['The prize stayed hidden this time.', 'Unlucky ticket.', 'The next ticket may surprise you.']
    }
  }
};

var MASCOT_LAST = {};

function gameName(game) {
  var names = {
    slots: tx('slots', 'Слоты'),
    rocket: tx('rocket', 'Ракета'),
    blackjack: tx('blackjack', 'Блэкджек'),
    mines: tx('mines', 'Мины'),
    plinko: 'Plinko',
    wheel: tx('wheel', 'Колесо'),
    scratch: tx('scratch', 'Скретч')
  };

  return names[game] || tx('character', 'Персонаж');
}

function gameMascotHTML(game) {
  var name = gameName(game);

  setTimeout(stakeLabels, 0);

  return (
    '<div class="game-mascot" id="game-mascot">' +
      '<div class="game-mascot__image">' +
        '<img src="images/characters/' + esc(game) + '.png" alt="' +
          esc(name) + '" ' +
          'onerror="this.style.display=\'none\'">' +
      '</div>' +
      '<button class="help-q" data-act="help" data-arg="' + esc(game) + '" aria-label="?">?</button>' +
      '<div class="game-mascot__speech">' +
        '<b>' + esc(name) + '</b>' +
        '<span id="mascot-phrase">' +
          esc(tx('mascot_default', 'Ну что, сыграем?')) +
        '</span>' +
      '</div>' +
    '</div>'
  );
}

function gameReact(game, result) {
  var group = MASCOT_PHRASES[game];
  var el = $('#mascot-phrase');

  if (!group || !group[result] || !el) return;

  var lang = currentLang();
  var phrases = group[result][lang] || group[result].ru;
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

// Плашки с результатом отключены: не показываем, кто сколько выиграл или проиграл.
function setBanner(id) {
  var el = $(id);
  if (el) el.innerHTML = '';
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
  ['slots', 'slots'],
  ['rocket', 'rocket'],
  ['blackjack', 'blackjack'],
  ['mines', 'mines'],
  ['plinko', 'plinko'],
  ['wheel', 'wheel'],
  ['scratch', 'scratch']
];

var GAME_SUB = {
  slots: {
    ru: 'Три в ряд',
    uk: 'Три в ряд',
    en: 'Three in a row'
  },
  rocket: {
    ru: 'Успей забрать',
    uk: 'Встигни забрати',
    en: 'Cash out in time'
  },
  blackjack: {
    ru: 'До 21',
    uk: 'До 21',
    en: 'Reach 21'
  },
  mines: {
    ru: 'Обходи мины',
    uk: 'Оминай міни',
    en: 'Avoid the mines'
  },
  plinko: {
    ru: 'Шарик падает',
    uk: 'Кулька падає',
    en: 'Watch the ball drop'
  },
  wheel: {
    ru: 'Крути колесо',
    uk: 'Крути колесо',
    en: 'Spin the wheel'
  },
  scratch: {
    ru: 'Сотри и узнай',
    uk: 'Зітри та дізнайся',
    en: 'Scratch to reveal'
  }
};

function gameSubtitle(id) {
  var item = GAME_SUB[id];
  return item ? (item[currentLang()] || item.ru) : '';
}

// ---------- главный экран ----------

SCREENS.home = {
  tab: 'home',
  title: '',

  mount: function (el) {
    var cfg = S.cfg || {};
    var h = '';

    var resume = Object.keys(S.active || {}).filter(function (k) {
      return !!S.active[k];
    });

    // Баланс
    h +=
      '<div class="home-wallet">' +
        '<div class="home-wallet__row">' +

          '<div class="home-wallet__item">' +
            '<span>' + esc(tx('main_account_upper', 'ОСНОВНОЙ СЧЁТ')) + '</span>' +
            '<b id="hm-main">' + fmt(S.bal.main) + '</b>' +
          '</div>' +

          '<div class="home-wallet__item">' +
            '<span>' + esc(tx('demo_account_upper', 'ДЕМО-СЧЁТ')) + '</span>' +
            '<b id="hm-demo">' + fmt(S.bal.demo) + '</b>' +
          '</div>' +

        '</div>' +

        '<div class="home-wallet__actions">' +
          '<button class="btn" data-act="go" data-arg="topup">' +
            esc(tx('top_up', 'ПОПОЛНИТЬ СЧЁТ')) +
          '</button>' +

          '<button class="btn ghost" data-act="demoRefill" id="demoBtn" hidden>' +
            esc(tx('refill_demo', 'Пополнить демо')) +
          '</button>' +
        '</div>' +

        '<div class="home-wallet__note">' +
          esc(tx(
            'wallet_note',
            'Основные фишки начисляет администратор после вашего сообщения. Демо-фишки бесплатные.'
          )) +
        '</div>' +
      '</div>';

    // Незавершённые раунды
    if (resume.length) {
      h +=
        '<div class="card">' +
          '<div class="muted">' +
            esc(tx('unfinished_round', 'Есть незавершённый раунд')) +
          '</div>' +
          '<div class="row" style="margin-top:8px">';

      resume.forEach(function (g) {
        h +=
          '<button class="btn sm" data-act="go" data-arg="' +
          esc(g) + '">' +
          esc(tx('continue', 'Продолжить')) + ': ' +
          esc(gameName(g)) +
          '</button>';
      });

      h += '</div></div>';
    }

    // Список игр
    h += '<h2 class="games-heading">' +
      esc(tx('games', 'ИГРЫ')) +
      '</h2>';

    h += '<div class="games-list">';

    GAME_LIST.forEach(function (g) {
      h +=
        '<button class="game game-row" data-act="go" data-arg="' +
          esc(g[0]) + '">' +

          '<div class="ic game-icon game-icon-' + esc(g[0]) + '"></div>' +

          '<div class="game-info">' +
            '<b>' + esc(gameName(g[0])) + '</b>' +
            '<span>' + esc(gameSubtitle(g[0])) + '</span>' +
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

    var message = tx(
      'demo_refilled',
      currentLang() === 'uk'
        ? 'Демо-рахунок поповнено на '
        : currentLang() === 'en'
          ? 'Demo account refilled by '
          : 'Демо-счёт пополнен на '
    );

    toast(message + fmt(j.added));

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
      esc(tx('loading', 'Загрузка…')) +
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

    S.me = j.me || {};
S.cfg = j.cfg || {};

S.slots = Array.isArray(j.slots) ? j.slots : [];
S.wheel = Array.isArray(j.wheel) ? j.wheel : [];
S.scratch = Array.isArray(j.scratch) ? j.scratch : [];
S.contacts = Array.isArray(j.contacts) ? j.contacts : [];

S.active = j.active || {};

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

    if (typeof applyStaticLanguage === 'function') {
      applyStaticLanguage();
    }

  } catch (e) {
    v.innerHTML =
      '<div class="card">' +
        '<b>' + esc(tx('open_error', 'Не удалось открыть игру')) + '</b>' +
        '<div class="muted" style="margin:8px 0 12px">' +
          esc(e.message) +
        '</div>' +
        '<button class="btn" onclick="boot()">' +
          esc(tx('retry', 'Повторить')) +
        '</button>' +
      '</div>';
  }
}
