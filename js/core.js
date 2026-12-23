/* core.js — состояние, запросы к серверу, навигация, общие элементы, главный экран */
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
  slots: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#F6BE42" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="6" height="14" rx="1.5"/><rect x="9" y="5" width="6" height="14" rx="1.5"/><rect x="16" y="5" width="6" height="14" rx="1.5"/><path d="M4 12h2M11 12h2M18 12h2"/></svg>',
  rocket: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#34D399" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>',
  blackjack: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#EEF0FB" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="10" height="14" rx="2" transform="rotate(-10 8 13)"/><rect x="10" y="4" width="10" height="14" rx="2" transform="rotate(8 15 11)"/></svg>',
  mines: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FF6B7A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="6"/><path d="M12 7V4M12 4h2M5 6l2 2M19 6l-2 2M3 13h2M19 13h2"/></svg>',
  plinko: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#A98BFF" stroke-width="2.4" stroke-linecap="round"><path d="M12 4h.01M9 9h.01M15 9h.01M6 14h.01M12 14h.01M18 14h.01M3 19h.01M9 19h.01M15 19h.01M21 19h.01"/></svg>',
  wheel: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#F6BE42" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6.5M12 14.5V21M3 12h6.5M14.5 12H21"/></svg>',
  scratch: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#4FD1F5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>'
};
var GAME_LIST = [
  ['slots', 'Слоты'], ['rocket', 'Ракета'], ['blackjack', 'Блэкджек'], ['mines', 'Мины'],
  ['plinko', 'Plinko'], ['wheel', 'Колесо'], ['scratch', 'Скретч']
];
var GAME_SUB = { slots: 'Три в ряд', rocket: 'Успей забрать', blackjack: 'До 21', mines: 'Обходи мины', plinko: 'Шарик падает', wheel: 'Крути колесо', scratch: 'Сотри и узнай' };

// ---------- главный экран ----------
SCREENS.home = {
  tab: 'home', title: '',
  mount: function (el) {
    var cfg = S.cfg, h = '';
    var resume = Object.keys(S.active || {}).filter(function (k) { return S.active[k]; });
    h += '<div class="card"><div class="row between"><div><div class="muted">Основной счёт</div><b style="font-family:\'Space Grotesk\';font-size:22px;color:var(--gold)" id="hm-main">' + fmt(S.bal.main) + '</b></div>' +
      '<div style="text-align:right"><div class="muted">Демо-счёт</div><b style="font-family:\'Space Grotesk\';font-size:22px" id="hm-demo">' + fmt(S.bal.demo) + '</b></div></div>' +
      '<div class="row" style="margin-top:12px"><button class="btn" data-act="go" data-arg="topup">Пополнить</button>' +
      '<button class="btn ghost" data-act="demoRefill" id="demoBtn" hidden>Пополнить демо</button></div>' +
      '<div class="muted" style="margin-top:10px">Основные фишки начисляет администратор после вашего сообщения. Демо-фишки бесплатные и не участвуют в рейтинге и призах.</div></div>';
    if (resume.length) {
      h += '<div class="card"><div class="muted">Есть незавершённый раунд</div><div class="row" style="margin-top:8px">' + resume.map(function (g) {
        return '<button class="btn sm" data-act="go" data-arg="' + g + '">Продолжить: ' + esc(GAME_LIST.filter(function (x) { return x[0] === g; })[0][1]) + '</button>';
      }).join('') + '</div></div>';
    }
    h += '<h2>Игры</h2><div class="grid2">';
    GAME_LIST.forEach(function (g) {
      h += '<button class="game" data-act="go" data-arg="' + g[0] + '"><div class="ic">' + ICON[g[0]] + '</div><div><b>' + g[1] + '</b><div class="muted">' + GAME_SUB[g[0]] + '</div></div></button>';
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
