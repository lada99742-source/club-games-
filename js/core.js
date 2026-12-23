/* core.js — состояние, запросы к серверу, навигация, общие элементы, главный экран */
var T = window.Telegram && window.Telegram.WebApp;
var S = {/* core.js — состояние, запросы к серверу, навигация, общие элементы, главный экран */
var T = window.Telegram && window.Telegram.WebApp;
var S = {
  acct: localStorage.getItem('acct') === 'main' ? 'main' : 'demo',
  bal: { main: 0, demo: 0 }, cfg: {}, me: {}, slots: [], wheel: [], scratch: [], contacts: [], active: {},
  bet: Number(localStorage.getItem('bet')) || 100
};
var SCREENS = {}, ACTS = {}, CUR = null, CUR_NAME = '', STACK = [];

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0'); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function rnd(n) { return Math.floor(Math.random() * n); }
function reduced() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }

var toastTimer;
function toast(msg) {
  var el = $('#toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('on'); }, 3200);
}

function initData() {
  var q = new URLSearchParams(location.search);
  if (q.get('dev')) return 'dev:' + q.get('dev');
  return T ? T.initData : '';
}
async function api(a, params) {
  var body = Object.assign({ a: a, initData: initData() }, params || {});
  var res;
  try {
    res = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
  } catch (e) { throw new Error('Нет связи с сервером. Проверьте интернет.'); }
  var j;
  try { j = await res.json(); } catch (e) { throw new Error('Сервер ответил неожиданно. Попробуйте ещё раз.'); }
  if (!j.ok) throw new Error(j.err || 'Ошибка');
  if (j.bal) { S.bal = j.bal; renderBal(); }
  if (j.ach_new && j.ach_new.length) setTimeout(function () { toast('Новое достижение: ' + j.ach_new.join(', ')); }, 1200);
  return j;
}

// ---------- события ----------
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  var f = ACTS[t.dataset.act];
  if (f) f(t.dataset.arg, t, e);
});
// защита от двойного нажатия: оборачивает асинхронное действие
var BUSY = false;
async function once(fn) {
  if (BUSY) return;
  BUSY = true;
  try { await fn(); } catch (e) { toast(e.message || 'Ошибка'); } finally { BUSY = false; }
}

// ---------- навигация ----------
function go(name, arg, noPush) {
  var sc = SCREENS[name];
  if (!sc) return;
  if (CUR && CUR.unmount) { try { CUR.unmount(); } catch (e) { /* ignore */ } }
  if (sc.tab) STACK = [];
  else if (!noPush && CUR_NAME && CUR_NAME !== name) STACK.push(CUR_NAME);
  CUR = sc; CUR_NAME = name;
  $('#title').textContent = sc.title || S.cfg.app_name || 'Club Games';
  $('#back').hidden = !!sc.tab;
  document.body.classList.toggle('notabs', !sc.tab);
  $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.id === 't-' + (sc.tab || '')); });
  var v = $('#view');
  v.innerHTML = '';
  window.scrollTo(0, 0);
  sc.mount(v, arg);
  try {
    if (T && T.BackButton) { if (sc.tab) T.BackButton.hide(); else T.BackButton.show(); }
  } catch (e) { /* ignore */ }
}
ACTS.back = function () { go(STACK.length ? STACK.pop() : 'home', null, true); };
ACTS.tab = function (name) { go(name); };
ACTS.go = function (name) { go(name); };
try { if (T && T.BackButton) T.BackButton.onClick(function () { ACTS.back(); }); } catch (e) { /* ignore */ }

// ---------- баланс и счета ----------
function renderBal() {
  $('#bal').textContent = fmt(S.bal[S.acct]);
  $('#balname').textContent = S.acct === 'main' ? 'Основной счёт' : 'Демо-счёт';
  $('#acct-demo').classList.toggle('on', S.acct === 'demo');
  $('#acct-main').classList.toggle('on', S.acct === 'main');
}
ACTS.acct = function (a) {
  if (BUSY) return;
  S.acct = a; localStorage.setItem('acct', a); renderBal();
  if (CUR && CUR.onAcct) CUR.onAcct();
};

// ---------- ставка ----------
function limits() { return { min: S.cfg.bet_min || 10, max: S.acct === 'main' ? (S.cfg.bet_max || 5000) : (S.cfg.demo_bet_max || 50000) }; }
function clampBet(v) { var l = limits(); v = Math.floor(Number(v)) || l.min; return Math.max(l.min, Math.min(l.max, v)); }
function setBet(v) {
  S.bet = clampBet(v); localStorage.setItem('bet', S.bet);
  var i = $('#betin'); if (i) i.value = S.bet;
  $$('.chip[data-act=betset]').forEach(function (c) { c.classList.toggle('on', Number(c.dataset.arg) === S.bet); });
}
function getBet() {
  var i = $('#betin');
  setBet(i ? i.value : S.bet);
  return S.bet;
}
function betBox() {
  var h = '<div class="bet card" id="betbox"><div class="lbl">Ставка</div><div class="betrow">' +
    '<button class="sq" data-act="betdec" aria-label="Уменьшить">−</button>' +
    '<input id="betin" class="betin" inputmode="numeric" aria-label="Размер ставки" value="' + clampBet(S.bet) + '">' +
    '<button class="sq" data-act="betinc" aria-label="Увеличить">+</button></div><div class="chips">';
  [10, 50, 100, 500, 1000].forEach(function (v) { h += '<button class="chip' + (v === clampBet(S.bet) ? ' on' : '') + '" data-act="betset" data-arg="' + v + '">' + v + '</button>'; });
  return h + '<button class="chip" data-act="betmax">Макс</button></div></div>';
}
ACTS.betdec = function () { setBet(getBet() / 2); };
ACTS.betinc = function () { setBet(getBet() * 2); };
ACTS.betset = function (v) { setBet(v); };
ACTS.betmax = function () { setBet(Math.min(limits().max, Math.max(limits().min, S.bal[S.acct]))); };
document.addEventListener('change', function (e) { if (e.target.id === 'betin') setBet(e.target.value); });
function lockBet(on) { var b = $('#betbox'); if (b) b.classList.toggle('locked', !!on); }

// ---------- общие элементы ----------
function banner(kind, text, amount) {
  return '<div class="banner ' + kind + '"><span>' + text + '</span><b>' + amount + '</b></div>';
}
function setBanner(id, kind, text, amount) {
  var el = $(id);
  if (el) el.innerHTML = kind ? banner(kind, text, amount) : '';
}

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
  ['slots', 'Слоты'], ['rocket', 'Ракета'], ['blackjack', 'Блэкджек'], ['mines', 'Мины'],
  ['plinko', 'Plinko'], ['wheel', 'Колесо'], ['scratch', 'Скретч']
];
var GAME_SUB = { slots: 'Три в ряд', rocket: 'Успей забрать', blackjack: 'До 21', mines: 'Обходи мины', plinko: 'Шарик падает', wheel: 'Крути колесо', scratch: 'Сотри и узнай' };


/* ---------- главный экран ---------- */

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
    h += '<div class="home-wallet">' +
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
      h += '<div class="card">' +
        '<div class="muted">Есть незавершённый раунд</div>' +
        '<div class="row" style="margin-top:8px">';

      resume.forEach(function (g) {
        var game = GAME_LIST.filter(function (x) {
          return x[0] === g;
        })[0];

        h += '<button class="btn sm" data-act="go" data-arg="' +
          esc(g) + '">' +
          'Продолжить: ' +
          (game ? esc(game[1]) : esc(g)) +
          '</button>';
      });

      h += '</div></div>';
    }

    // Игры
    h += '<h2 class="games-heading">ИГРЫ</h2>';
    h += '<div class="games-list">';

    GAME_LIST.forEach(function (g) {
      h += '<button class="game game-row" data-act="go" data-arg="' +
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
    h += '<div class="foot">' +
      esc(cfg.disclaimer || '') +
    '</div>';

    el.innerHTML = h;

    this.refresh();
  },

  refresh: function () {
    var m = $('#hm-main');
    var d = $('#hm-demo');

    if (m) m.textContent = fmt(S.bal.main);
    if (d) d.textContent = fmt(S.bal.demo);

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
  seven: '<svg viewBox="0 0 56 56"><text x="28" y="45" text-anchor="middle" font-family="Space Grotesk,sans-serif" font-weight="700" font-size="52" fill="#FF6B7A">7</text></svg>',
  diamond: '<svg viewBox="0 0 56 56"><polygon points="28,6 48,24 28,50 8,24" fill="#4FD1F5"/><polygon points="8,24 48,24 28,50" fill="#2B9CC4"/></svg>',
  star: '<svg viewBox="0 0 56 56"><polygon points="28,5 34.5,20.5 51,22 38.5,33 42.5,49.5 28,41 13.5,49.5 17.5,33 5,22 21.5,20.5" fill="#F6BE42"/></svg>',
  bar: '<svg viewBox="0 0 56 56"><rect x="6" y="15" width="44" height="26" rx="6" fill="#8B6CFF"/><rect x="6" y="26" width="44" height="4" fill="#0E1120" fill-opacity="0.35"/></svg>',
  ring: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="17" fill="none" stroke="#F68DB0" stroke-width="9"/></svg>',
  lemon: '<svg viewBox="0 0 56 56"><ellipse cx="28" cy="30" rx="19" ry="14" fill="#F2D95C"/><path d="M36 12c4 0 8 3 8 7-4 0-8-3-8-7z" fill="#34D399"/></svg>'
};
function symHTML(s) {
  if (s.img) return '<img src="' + esc(s.img) + '" alt="' + esc(s.name) + '">';
  return SYMS[s.code] || '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="18" fill="#6B4BF0"/><text x="28" y="35" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">' + esc((s.name || '?').charAt(0)) + '</text></svg>';
}

// ---------- запуск ----------
async function boot() {
  var v = $('#view');
  v.innerHTML = '<div class="muted" style="padding:40px 0;text-align:center">Загрузка…</div>';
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
    S.me = j.me; S.cfg = j.cfg; S.slots = j.slots; S.wheel = j.wheel; S.scratch = j.scratch; S.contacts = j.contacts; S.active = j.active;
    document.title = S.cfg.app_name || 'Club Games';
    renderBal();
    setBet(S.bet);
    var q = new URLSearchParams(location.search).get('go');
    var map = { topup: 'topup', shop: 'shop', tours: 'tours', top: 'top' };
    go(map[q] || 'home');
  } catch (e) {
    v.innerHTML = '<div class="card"><b>Не удалось открыть игру</b><div class="muted" style="margin:8px 0 12px">' + esc(e.message) + '</div><button class="btn" onclick="boot()">Повторить</button></div>';
  }
}
  acct: localStorage.getItem('acct') === 'main' ? 'main' : 'demo',
  bal: { main: 0, demo: 0 }, cfg: {}, me: {}, slots: [], wheel: [], scratch: [], contacts: [], active: {},
  bet: Number(localStorage.getItem('bet')) || 100
};
var SCREENS = {}, ACTS = {}, CUR = null, CUR_NAME = '', STACK = [];

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0'); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function rnd(n) { return Math.floor(Math.random() * n); }
function reduced() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }

var toastTimer;
function toast(msg) {
  var el = $('#toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('on'); }, 3200);
}

function initData() {
  var q = new URLSearchParams(location.search);
  if (q.get('dev')) return 'dev:' + q.get('dev');
  return T ? T.initData : '';
}
async function api(a, params) {
  var body = Object.assign({ a: a, initData: initData() }, params || {});
  var res;
  try {
    res = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
  } catch (e) { throw new Error('Нет связи с сервером. Проверьте интернет.'); }
  var j;
  try { j = await res.json(); } catch (e) { throw new Error('Сервер ответил неожиданно. Попробуйте ещё раз.'); }
  if (!j.ok) throw new Error(j.err || 'Ошибка');
  if (j.bal) { S.bal = j.bal; renderBal(); }
  if (j.ach_new && j.ach_new.length) setTimeout(function () { toast('Новое достижение: ' + j.ach_new.join(', ')); }, 1200);
  return j;
}

// ---------- события ----------
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  var f = ACTS[t.dataset.act];
  if (f) f(t.dataset.arg, t, e);
});
// защита от двойного нажатия: оборачивает асинхронное действие
var BUSY = false;
async function once(fn) {
  if (BUSY) return;
  BUSY = true;
  try { await fn(); } catch (e) { toast(e.message || 'Ошибка'); } finally { BUSY = false; }
}

// ---------- навигация ----------
function go(name, arg, noPush) {
  var sc = SCREENS[name];
  if (!sc) return;
  if (CUR && CUR.unmount) { try { CUR.unmount(); } catch (e) { /* ignore */ } }
  if (sc.tab) STACK = [];
  else if (!noPush && CUR_NAME && CUR_NAME !== name) STACK.push(CUR_NAME);
  CUR = sc; CUR_NAME = name;
  $('#title').textContent = sc.title || S.cfg.app_name || 'Club Games';
  $('#back').hidden = !!sc.tab;
  document.body.classList.toggle('notabs', !sc.tab);
  $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.id === 't-' + (sc.tab || '')); });
  var v = $('#view');
  v.innerHTML = '';
  window.scrollTo(0, 0);
  sc.mount(v, arg);
  try {
    if (T && T.BackButton) { if (sc.tab) T.BackButton.hide(); else T.BackButton.show(); }
  } catch (e) { /* ignore */ }
}
ACTS.back = function () { go(STACK.length ? STACK.pop() : 'home', null, true); };
ACTS.tab = function (name) { go(name); };
ACTS.go = function (name) { go(name); };
try { if (T && T.BackButton) T.BackButton.onClick(function () { ACTS.back(); }); } catch (e) { /* ignore */ }

// ---------- баланс и счета ----------
function renderBal() {
  $('#bal').textContent = fmt(S.bal[S.acct]);
  $('#balname').textContent = S.acct === 'main' ? 'Основной счёт' : 'Демо-счёт';
  $('#acct-demo').classList.toggle('on', S.acct === 'demo');
  $('#acct-main').classList.toggle('on', S.acct === 'main');
}
ACTS.acct = function (a) {
  if (BUSY) return;
  S.acct = a; localStorage.setItem('acct', a); renderBal();
  if (CUR && CUR.onAcct) CUR.onAcct();
};

// ---------- ставка ----------
function limits() { return { min: S.cfg.bet_min || 10, max: S.acct === 'main' ? (S.cfg.bet_max || 5000) : (S.cfg.demo_bet_max || 50000) }; }
function clampBet(v) { var l = limits(); v = Math.floor(Number(v)) || l.min; return Math.max(l.min, Math.min(l.max, v)); }
function setBet(v) {
  S.bet = clampBet(v); localStorage.setItem('bet', S.bet);
  var i = $('#betin'); if (i) i.value = S.bet;
  $$('.chip[data-act=betset]').forEach(function (c) { c.classList.toggle('on', Number(c.dataset.arg) === S.bet); });
}
function getBet() {
  var i = $('#betin');
  setBet(i ? i.value : S.bet);
  return S.bet;
}
function betBox() {
  var h = '<div class="bet card" id="betbox"><div class="lbl">Ставка</div><div class="betrow">' +
    '<button class="sq" data-act="betdec" aria-label="Уменьшить">−</button>' +
    '<input id="betin" class="betin" inputmode="numeric" aria-label="Размер ставки" value="' + clampBet(S.bet) + '">' +
    '<button class="sq" data-act="betinc" aria-label="Увеличить">+</button></div><div class="chips">';
  [10, 50, 100, 500, 1000].forEach(function (v) { h += '<button class="chip' + (v === clampBet(S.bet) ? ' on' : '') + '" data-act="betset" data-arg="' + v + '">' + v + '</button>'; });
  return h + '<button class="chip" data-act="betmax">Макс</button></div></div>';
}
ACTS.betdec = function () { setBet(getBet() / 2); };
ACTS.betinc = function () { setBet(getBet() * 2); };
ACTS.betset = function (v) { setBet(v); };
ACTS.betmax = function () { setBet(Math.min(limits().max, Math.max(limits().min, S.bal[S.acct]))); };
document.addEventListener('change', function (e) { if (e.target.id === 'betin') setBet(e.target.value); });
function lockBet(on) { var b = $('#betbox'); if (b) b.classList.toggle('locked', !!on); }

// ---------- общие элементы ----------
function banner(kind, text, amount) {
  return '<div class="banner ' + kind + '"><span>' + text + '</span><b>' + amount + '</b></div>';
}
function setBanner(id, kind, text, amount) {
  var el = $(id);
  if (el) el.innerHTML = kind ? banner(kind, text, amount) : '';
}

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
  ['slots', 'Слоты'], ['rocket', 'Ракета'], ['blackjack', 'Блэкджек'], ['mines', 'Мины'],
  ['plinko', 'Plinko'], ['wheel', 'Колесо'], ['scratch', 'Скретч']
];
var GAME_SUB = { slots: 'Три в ряд', rocket: 'Успей забрать', blackjack: 'До 21', mines: 'Обходи мины', plinko: 'Шарик падает', wheel: 'Крути колесо', scratch: 'Сотри и узнай' };


/* ---------- главный экран ---------- */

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
    h += '<div class="home-wallet">' +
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
      h += '<div class="card">' +
        '<div class="muted">Есть незавершённый раунд</div>' +
        '<div class="row" style="margin-top:8px">';

      resume.forEach(function (g) {
        var game = GAME_LIST.filter(function (x) {
          return x[0] === g;
        })[0];

        h += '<button class="btn sm" data-act="go" data-arg="' +
          esc(g) + '">' +
          'Продолжить: ' +
          (game ? esc(game[1]) : esc(g)) +
          '</button>';
      });

      h += '</div></div>';
    }

    // Игры
    h += '<h2 class="games-heading">ИГРЫ</h2>';
    h += '<div class="games-list">';

    GAME_LIST.forEach(function (g) {
      h += '<button class="game game-row" data-act="go" data-arg="' +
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
    h += '<div class="foot">' +
      esc(cfg.disclaimer || '') +
    '</div>';

    el.innerHTML = h;

    this.refresh();
  },

  refresh: function () {
    var m = $('#hm-main');
    var d = $('#hm-demo');

    if (m) m.textContent = fmt(S.bal.main);
    if (d) d.textContent = fmt(S.bal.demo);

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

  // СПИСОК ИГР
  h += '<h2 class="games-heading">ИГРЫ</h2>';
  h += '<div class="games-list">';

  GAME_LIST.forEach(function (g) {
    h += '<button class="game game-row" data-act="go" data-arg="' + g[0] + '">' +
      '<div class="ic game-icon game-icon-' + g[0] + '"></div>' +
      '<div class="game-info">' +
        '<b>' + g[1] + '</b>' +
        '<span>' + GAME_SUB[g[0]] + '</span>' +
      '</div>' +
      '<span class="game-arrow">›</span>' +
    '</button>';
  });

  h += '</div>';
  h += '<div class="foot">' + esc(cfg.disclaimer || '') + '</div>';

  el.innerHTML = h;

  this.onAcct();
  this.refresh();
},


  // Компактный блок баланса
  h += '<div class="home-wallet">' +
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
      '<button class="btn" data-act="go" data-arg="topup">Пополнить</button>' +
      '<button class="btn ghost" data-act="demoRefill" id="demoBtn" hidden>Пополнить демо</button>' +
    '</div>' +
    '<div class="home-wallet__note">Основные фишки начисляет администратор. Демо-фишки бесплатные.</div>' +
  '</div>';

  // Незавершённые игры
  if (resume.length) {
    h += '<div class="card"><div class="muted">Есть незавершённый раунд</div>' +
      '<div class="row" style="margin-top:8px">' +
      resume.map(function (g) {
        var game = GAME_LIST.filter(function (x) {
          return x[0] === g;
        })[0];

        return '<button class="btn sm" data-act="go" data-arg="' +
          g + '">Продолжить: ' + (game ? esc(game[1]) : g) + '</button>';
      }).join('') +
      '</div></div>';
  }

  // Список игр
  h += '<h2 class="games-heading">ИГРЫ</h2><div class="games-list">';

  GAME_LIST.forEach(function (g) {
    h += '<button class="game game-row" data-act="go" data-arg="' + g[0] + '">' +
      '<div class="ic game-icon game-icon-' + g[0] + '"></div>' +
      '<div class="game-info">' +
        '<b>' + g[1] + '</b>' +
        '<span>' + GAME_SUB[g[0]] + '</span>' +
      '</div>' +
      '<span class="game-arrow">›</span>' +
    '</button>';
  });

  h += '</div><div class="foot">' + esc(cfg.disclaimer || '') + '</div>';

  el.innerHTML = h;

  this.onAcct();
  this.refresh();
},
  refresh: function () {
    var m = $('#hm-main'), d = $('#hm-demo');
    if (m) m.textContent = fmt(S.bal.main);
    if (d) d.textContent = fmt(S.bal.demo);
    var b = $('#demoBtn');
    if (b) b.hidden = !(S.bal.demo < (S.cfg.demo_refill_below || 100));
  },
  onAcct: function () { this.refresh(); }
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
  seven: '<svg viewBox="0 0 56 56"><text x="28" y="45" text-anchor="middle" font-family="Space Grotesk,sans-serif" font-weight="700" font-size="52" fill="#FF6B7A">7</text></svg>',
  diamond: '<svg viewBox="0 0 56 56"><polygon points="28,6 48,24 28,50 8,24" fill="#4FD1F5"/><polygon points="8,24 48,24 28,50" fill="#2B9CC4"/></svg>',
  star: '<svg viewBox="0 0 56 56"><polygon points="28,5 34.5,20.5 51,22 38.5,33 42.5,49.5 28,41 13.5,49.5 17.5,33 5,22 21.5,20.5" fill="#F6BE42"/></svg>',
  bar: '<svg viewBox="0 0 56 56"><rect x="6" y="15" width="44" height="26" rx="6" fill="#8B6CFF"/><rect x="6" y="26" width="44" height="4" fill="#0E1120" fill-opacity="0.35"/></svg>',
  ring: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="17" fill="none" stroke="#F68DB0" stroke-width="9"/></svg>',
  lemon: '<svg viewBox="0 0 56 56"><ellipse cx="28" cy="30" rx="19" ry="14" fill="#F2D95C"/><path d="M36 12c4 0 8 3 8 7-4 0-8-3-8-7z" fill="#34D399"/></svg>'
};
function symHTML(s) {
  if (s.img) return '<img src="' + esc(s.img) + '" alt="' + esc(s.name) + '">';
  return SYMS[s.code] || '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="18" fill="#6B4BF0"/><text x="28" y="35" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">' + esc((s.name || '?').charAt(0)) + '</text></svg>';
}

// ---------- запуск ----------
async function boot() {
  var v = $('#view');
  v.innerHTML = '<div class="muted" style="padding:40px 0;text-align:center">Загрузка…</div>';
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
    S.me = j.me; S.cfg = j.cfg; S.slots = j.slots; S.wheel = j.wheel; S.scratch = j.scratch; S.contacts = j.contacts; S.active = j.active;
    document.title = S.cfg.app_name || 'Club Games';
    renderBal();
    setBet(S.bet);
    var q = new URLSearchParams(location.search).get('go');
    var map = { topup: 'topup', shop: 'shop', tours: 'tours', top: 'top' };
    go(map[q] || 'home');
  } catch (e) {
    v.innerHTML = '<div class="card"><b>Не удалось открыть игру</b><div class="muted" style="margin:8px 0 12px">' + esc(e.message) + '</div><button class="btn" onclick="boot()">Повторить</button></div>';
  }
}
