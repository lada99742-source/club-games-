/* games1.js — Слоты, Ракета, Блэкджек, Мины — RU / UK / EN */

/* ================= ПЕРЕВОДЫ ================= */

function g1t(ru, uk, en) {
  var lang = localStorage.getItem('lang') || 'ru';

  if (lang === 'uk') return uk;
  if (lang === 'en') return en;

  return ru;
}

function g1title(key) {
  var titles = {
    slots: ['Слоты', 'Слоти', 'Slots'],
    rocket: ['Ракета', 'Ракета', 'Rocket'],
    blackjack: ['Блэкджек', 'Блекджек', 'Blackjack'],
    mines: ['Мины', 'Міни', 'Mines']
  };

  var lang = localStorage.getItem('lang') || 'ru';
  var index = lang === 'uk' ? 1 : lang === 'en' ? 2 : 0;

  return titles[key][index];
}


/* ================= СЛОТЫ 5x3 ================= */

var SLOT_UI = {
  lines: 10,
  busy: false,
  freeSpins: 0,
  sticky: [],     // липкие Wild во фриспинах: {row, col, x}
  buyMult: 10,
  buySpins: 10,
  turbo: localStorage.getItem('turbo') === '1',
  auto: 0,   // осталось автовращений
  gen: 0     // номер открытия экрана
};

function slotCellHTML(index) {
  var s = S.slots[index];
  return s ? symHTML(s) : '';
}

function slotIsSticky(row, col) {
  return SLOT_UI.sticky.some(function (w) {
    return w.row === row && w.col === col;
  });
}

// Подписи «×N» на липких Wild.
function slotBadges(sticky) {
  (sticky || []).forEach(function (w) {
    var reel = $('#sr' + w.col);
    var cell = reel && reel.children[w.row];
    if (!cell) return;

    var old = cell.querySelector('.wild-x');
    if (old) old.remove();

    cell.style.position = 'relative';
    cell.insertAdjacentHTML('beforeend',
      '<b class="wild-x" style="position:absolute;right:2px;bottom:2px;' +
      'padding:1px 5px;border-radius:6px;background:#e6c46b;color:#14101a;' +
      'font-size:12px;z-index:2">×' + Number(w.x) + '</b>');
  });
}

function slotBuyRefresh() {
  var spin = $('#spin');
  if (!spin) return;

  var i = $('#betin');
  var bet = clampBet(i ? i.value : S.bet);
  var free = SLOT_UI.freeSpins > 0;

  spin.textContent = free
    ? g1t('Бесплатно', 'Безкоштовно', 'Free') + ' · ' + SLOT_UI.freeSpins
    : g1t('Крутить', 'Крутити', 'Spin') + ' · ' + fmt(bet);

  var buy = $('#slotbuy');
  buy.textContent = '🎁 ' + g1t('Бонус', 'Бонус', 'Bonus') + ' · ' + fmt(bet * SLOT_UI.buyMult);
  buy.disabled = free || SLOT_UI.busy || SLOT_UI.auto > 0;

  var betBtn = $('#slotbet');
  betBtn.innerHTML = g1t('Ставка', 'Ставка', 'Bet') + '<br>' + fmt(bet);
  betBtn.disabled = free || SLOT_UI.busy || SLOT_UI.auto > 0;

  var auto = $('#slotauto');
  auto.textContent = SLOT_UI.auto > 0
    ? g1t('Стоп', 'Стоп', 'Stop') + ' (' + SLOT_UI.auto + ')'
    : g1t('Авто', 'Авто', 'Auto');

  var turbo = $('#slotturbo');
  turbo.textContent = SLOT_UI.turbo
    ? '⚡ ' + g1t('Турбо: вкл', 'Турбо: увімк', 'Turbo: on')
    : '⚡ ' + g1t('Турбоспин', 'Турбоспін', 'Turbo spin');
  turbo.classList.toggle('ghost', !SLOT_UI.turbo);

  spin.disabled = SLOT_UI.busy || SLOT_UI.auto > 0;
}

// Цена бонуса меняется вместе со ставкой.
document.addEventListener('click', function () { setTimeout(slotBuyRefresh, 0); });
document.addEventListener('change', function () { setTimeout(slotBuyRefresh, 0); });

function slotRenderGrid(grid, wins) {
  var winPositions = {};

  (wins || []).forEach(function (win) {
    (win.positions || []).forEach(function (pos) {
      winPositions[pos.row + ':' + pos.col] = true;
    });
  });

  for (var col = 0; col < 5; col++) {
    var reel = $('#sr' + col);
    if (!reel) continue;

    for (var row = 0; row < 3; row++) {
      var cell = reel.children[row];
      if (!cell) continue;

      var index = grid[row][col];

      cell.innerHTML = slotCellHTML(index);
      cell.classList.toggle(
        'slot-win',
        !!winPositions[row + ':' + col]
      );
    }
  }
}

function slotRandomGrid() {
  var grid = [];

  for (var row = 0; row < 3; row++) {
    var line = [];

    for (var col = 0; col < 5; col++) {
      line.push(rnd(S.slots.length));
    }

    grid.push(line);
  }

  return grid;
}

function slotAnimateColumn(col) {
  var reel = $('#sr' + col);
  if (!reel) return;

  for (var row = 0; row < 3; row++) {
    if (slotIsSticky(row, col)) continue;

    reel.children[row].innerHTML = slotCellHTML(
      rnd(S.slots.length)
    );
    reel.children[row].classList.remove('slot-win');
  }
}

function slotUpdateInfo(data) {
  var info = $('#slotinfo');
  if (!info) return;

  var count = data && data.freeSpins !== undefined
    ? data.freeSpins
    : SLOT_UI.freeSpins;

  SLOT_UI.freeSpins = count;

  info.innerHTML =
    '<div class="row" style="justify-content:space-between">' +
      '<span>' +
        g1t('Активные линии', 'Активні лінії', 'Active lines') +
      '</span>' +
      '<b>' + SLOT_UI.lines + '/10</b>' +
    '</div>' +
    '<div class="row" style="justify-content:space-between;margin-top:7px">' +
      '<span>Free Spins</span>' +
      '<b style="color:#e6c46b">' + count + '</b>' +
    '</div>';

  slotBuyRefresh();
}

function slotSetLines(n) {
  SLOT_UI.lines = Math.max(1, Math.min(10, Number(n) || 10));

  $$('#slotlines button').forEach(function (b) {
    b.classList.toggle(
      'on',
      Number(b.dataset.arg) === SLOT_UI.lines
    );
  });

  slotUpdateInfo();
}

function slotMount(el) {
  var n = S.slots.length;

  var reels = '';

  for (var col = 0; col < 5; col++) {
    reels +=
      '<div class="reel slot-reel" id="sr' + col + '">' +
        '<div class="cell"></div>' +
        '<div class="cell"></div>' +
        '<div class="cell"></div>' +
      '</div>';
  }

  var lines = '';

  for (var i = 1; i <= 10; i++) {
    lines +=
      '<button class="' + (i === SLOT_UI.lines ? 'on' : '') +
      '" data-act="slotLines" data-arg="' + i + '">' +
      i +
      '</button>';
  }

  SLOT_UI.sticky = [];
  SLOT_UI.freeSpins = 0;
  SLOT_UI.auto = 0;
  SLOT_UI.busy = false;
  SLOT_UI.gen++;

  el.innerHTML =
    gameMascotHTML('slots') +

    '<div class="machine slot-machine">' +
      '<div class="reels slot-reels">' + reels + '</div>' +
    '</div>' +

    '<button class="btn ghost" id="slotturbo" data-act="slotTurbo"></button>' +

    '<div id="res"></div>' +

    '<button class="btn ghost" id="slotbuy" data-act="slotBuy"></button>' +

    '<div class="card" id="slotinfo"></div>' +

    '<div class="slot-dock">' +
      '<div class="slot-automenu" id="automenu" hidden>' +
        [10, 25, 50].map(function (n) {
          return '<button class="btn ghost" data-act="slotAutoRun" data-arg="' + n + '">' + n + '</button>';
        }).join('') +
      '</div>' +
      '<div class="slot-bar">' +
        '<button class="btn ghost" id="slotauto" data-act="slotAuto"></button>' +
        '<button class="btn" id="spin" data-act="spin"></button>' +
        '<button class="btn ghost" id="slotbet" data-act="slotBetOpen"></button>' +
      '</div>' +
    '</div>' +

    '<div class="sheet" id="betsheet" hidden><div class="box">' +
      betBox() +
      '<div class="card">' +
        '<b>' + g1t('Количество линий', 'Кількість ліній', 'Number of paylines') + '</b>' +
        '<div class="seg" id="slotlines" style="margin-top:10px">' + lines + '</div>' +
      '</div>' +
      '<button class="btn" data-act="slotBetClose">' + g1t('Готово', 'Готово', 'Done') + '</button>' +
    '</div></div>' +

    '<div class="card">' +
      '<div class="muted" style="margin-bottom:8px">' +
        g1t(
          'Выплаты за 3, 4 и 5 одинаковых символов',
          'Виплати за 3, 4 та 5 однакових символів',
          'Payouts for 3, 4 and 5 matching symbols'
        ) +
      '</div>' +
      '<div class="pay">' +
        S.slots.map(function (s) {
          return '<div>' +
            symHTML(s) +
            '<span>x' + s.mult + '</span>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>';

  var initial = slotRandomGrid();
  slotRenderGrid(initial, []);
  slotUpdateInfo();

  // Восстанавливаем количество Free Spins для выбранного счёта.
  // Сервер хранит их отдельно для main и demo.
  api('slots_state', { acct: S.acct }).then(function (v) {
    if (CUR !== SCREENS.slots || !v) return;
    SLOT_UI.freeSpins = Number(v.freeSpins) || 0;
    SLOT_UI.sticky = v.sticky || [];
    SLOT_UI.buyMult = Number(v.buyMult) || 10;
    SLOT_UI.buySpins = v.buySpins || 10;

    var wild = S.slots.findIndex(function (s) {
      return String(s.type).toLowerCase() === 'wild';
    });
    SLOT_UI.sticky.forEach(function (w) {
      var cell = $('#sr' + w.col).children[w.row];
      if (cell && wild >= 0) cell.innerHTML = slotCellHTML(wild);
    });
    slotBadges(SLOT_UI.sticky);
    slotUpdateInfo(v);
  }).catch(function () {
    // Если маршрут состояния ещё не подключён,
    // счётчик обновится после следующего вращения.
  });
}

SCREENS.slots = {
  get title() {
    return g1title('slots');
  },

  mount: slotMount
};


// Выбор количества активных линий.
ACTS.slotLines = function (n) {
  if (SLOT_UI.busy) return;
  slotSetLines(n);
};


// Покупка бонуса Free Spins.
ACTS.slotBuy = function () {
  if (SLOT_UI.busy || SLOT_UI.auto > 0 || SLOT_UI.freeSpins > 0) return;

  once(async function () {
    var bet = getBet();
    var price = bet * SLOT_UI.buyMult;

    var message = g1t('Купить ', 'Купити ', 'Buy ') +
      SLOT_UI.buySpins + ' Free Spins ' +
      g1t('за ', 'за ', 'for ') + fmt(price) +
      g1t('? Ставка вращения: ', '? Ставка обертання: ', '? Spin bet: ') + fmt(bet);

    var ok = typeof askConfirm === 'function'
      ? await askConfirm(message)
      : confirm(message);
    if (!ok) return;

    SLOT_UI.busy = true;
    try {
      var result = await api('slots_buy', {
        acct: S.acct,
        bet: bet,
        lines: SLOT_UI.lines
      });

      SLOT_UI.sticky = [];
      SLOT_UI.freeSpins = Number(result.remaining) || 0;
      slotUpdateInfo();

      setBanner(
        '#res',
        'win',
        g1t('Бонус куплен!', 'Бонус придбано!', 'Bonus purchased!'),
        '+' + result.spins + ' Free Spins'
      );
       } finally {
      SLOT_UI.busy = false;
      slotBuyRefresh();
    }
  });
};


ACTS.slotTurbo = function () {
  SLOT_UI.turbo = !SLOT_UI.turbo;
  localStorage.setItem('turbo', SLOT_UI.turbo ? '1' : '0');
  slotBuyRefresh();
};

ACTS.slotBetOpen = function () {
  $('#automenu').hidden = true;
  $('#betsheet').hidden = false;
};

ACTS.slotBetClose = function () {
  getBet();
  $('#betsheet').hidden = true;
  slotBuyRefresh();
};

ACTS.slotAuto = function () {
  if (SLOT_UI.auto > 0) {
    SLOT_UI.auto = 0;
    slotBuyRefresh();
    return;
  }
  if (SLOT_UI.busy) return;
  $('#automenu').hidden = !$('#automenu').hidden;
};

ACTS.slotAutoRun = function (n) {
  $('#automenu').hidden = true;

  once(async function () {
    var gen = SLOT_UI.gen;
    var acct = S.acct;
    SLOT_UI.auto = Number(n);

    try {
      while (SLOT_UI.auto > 0 && CUR === SCREENS.slots && gen === SLOT_UI.gen && acct === S.acct) {
        if (!SLOT_UI.freeSpins && S.bal[S.acct] < getBet()) {
          toast(g1t('Недостаточно фишек', 'Недостатньо фішок', 'Not enough chips'));
          break;
        }

        var j = await slotSpinOnce();
        if (!j || gen !== SLOT_UI.gen) break;

        SLOT_UI.auto = Math.max(0, SLOT_UI.auto - 1);
        slotBuyRefresh();

        // Выпал бонус или бонус закончился: останавливаемся.
        if (j.awarded > 0 || (j.freeMode && j.freeSpins === 0)) break;

        await sleep(SLOT_UI.turbo ? 250 : 700);
      }
    } finally {
      if (gen === SLOT_UI.gen) {
        SLOT_UI.auto = 0;
        slotBuyRefresh();
      }
    }
  });
};

// Вращение 5 барабанов.
ACTS.spin = function () {
  if (SLOT_UI.busy || SLOT_UI.auto > 0) return;
  once(slotSpinOnce);
};

async function slotSpinOnce() {
    SLOT_UI.busy = true;

    var bet = getBet();
    var me = SCREENS.slots;

    lockBet(true);
    slotBuyRefresh();

    var spinButton = $('#spin');

    setBanner('#res');

    var timers = [];

    for (var col = 0; col < 5; col++) {
      (function (index) {
        timers[index] = setInterval(function () {
          slotAnimateColumn(index);
        }, 80);
      })(col);
    }

    var t0 = Date.now();
    var j;

    try {
      j = await api('slots_spin', {
        acct: S.acct,
        bet: bet,
        lines: SLOT_UI.lines
      });

    } catch (e) {
      timers.forEach(clearInterval);
      lockBet(false);
      SLOT_UI.busy = false;

      slotBuyRefresh();

      throw e;
    }

    await sleep(Math.max(0, (SLOT_UI.turbo ? 150 : 900) - (Date.now() - t0)));

    for (var col = 0; col < 5; col++) {
      await sleep(reduced() ? 0 : SLOT_UI.turbo ? 40 : 300);

      clearInterval(timers[col]);

      if (CUR !== me) {
        timers.forEach(clearInterval);
        SLOT_UI.busy = false;
        lockBet(false);
        return;
      }

      // Останавливаем каждый барабан на серверном результате.
      for (var row = 0; row < 3; row++) {
        var cell = $('#sr' + col).children[row];

        if (cell && !slotIsSticky(row, col)) {
          cell.innerHTML = slotCellHTML(j.grid[row][col]);
        }
      }
    }

    timers.forEach(clearInterval);

    slotRenderGrid(j.grid, j.wins || []);
    slotBadges(j.sticky);
    SLOT_UI.sticky = j.freeSpins > 0 ? (j.sticky || []) : [];
    slotUpdateInfo(j);

    if (j.win > 0) {
      gameReact('slots', 'win');
    } else if (!j.freeMode) {
      gameReact('slots', 'lose');
    }

    if (j.awarded > 0) {
      toast(
        g1t('Вы получили ', 'Ви отримали ', 'You received ') +
        j.awarded + ' Free Spins!'
      );
    }

    lockBet(false);
    SLOT_UI.busy = false;
    slotBuyRefresh();

    return j;
}

/* ================= РАКЕТА ================= */

var R = {
  phase: 'idle',
  t0: 0,
  speed: 0.15,
  bet: 0,
  raf: 0,
  poll: 0,
  gen: 0,
  endT: null,
  result: null,
  hist: []
};

function rktDraw(t, crashed) {
  var cv = $('#rcv');
  if (!cv) return;

  var dpr = window.devicePixelRatio || 1;
  var w = cv.clientWidth;
  var h = cv.clientHeight;

  if (cv.width !== Math.round(w * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }

  var c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);

  var m = Math.exp(R.speed * t);
  var xmax = Math.max(6, t * 1.15);
  var ymax = Math.max(2, m * 1.25);
  var pad = 18;

  function X(tt) {
    return pad + (w - 2 * pad) * tt / xmax;
  }

  function Y(mm) {
    return h - pad - (h - 2 * pad) * (mm - 1) / (ymax - 1);
  }

  c.strokeStyle = '#2C3256';
  c.lineWidth = 1;

  for (var g = 1; g <= 3; g++) {
    var gy = pad + (h - 2 * pad) * g / 4;
    c.beginPath();
    c.moveTo(0, gy);
    c.lineTo(w, gy);
    c.stroke();
  }

  var col = crashed ? '#FF6B7A' : '#34D399';

  c.beginPath();
  c.moveTo(X(0), Y(1));

  for (var i = 1; i <= 60; i++) {
    var tt = t * i / 60;
    c.lineTo(X(tt), Y(Math.exp(R.speed * tt)));
  }

  c.strokeStyle = col;
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.stroke();

  c.lineTo(X(t), h - pad);
  c.lineTo(X(0), h - pad);
  c.closePath();

  c.fillStyle = crashed
    ? 'rgba(255,107,122,.12)'
    : 'rgba(52,211,153,.12)';

  c.fill();

  c.beginPath();
  c.arc(X(t), Y(m), 8, 0, Math.PI * 2);
  c.fillStyle = '#0E1120';
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = col;
  c.stroke();
}

function rktText(m, sub, crashed) {
  var el = $('#rmult');
  if (!el) return;

  el.className = 'mult' + (crashed ? ' crash' : '');
  el.innerHTML = m.toFixed(2) + 'x<small>' + sub + '</small>';
}

function rktButton(mode, label) {
  var b = $('#rbtn');
  if (!b) return;

  b.className = 'btn game-action' +
    (mode === 'cash' ? ' green' : '');

  b.dataset.act = mode === 'cash' ? 'rktCash' : 'rktGo';
  if (mode === 'go') b.dataset.label = label;
  else delete b.dataset.label;

  b.textContent = label;
  if (mode === 'go') stakeLabels();
  b.disabled = mode === 'wait';
}

function rktHistRender() {
  var h = $('#rhist');
  if (!h) return;

  h.innerHTML = R.hist.slice(0, 7).map(function (x) {
    return '<span style="color:' +
      (x >= 2 ? '#34D399' : '#A6ACCB') +
      '">' + x.toFixed(2) + 'x</span>';
  }).join('');
}

function rktStop() {
  cancelAnimationFrame(R.raf);
  clearTimeout(R.poll);
  R.gen++;
  R.phase = 'idle';
  R.endT = null;
}

function rktFinish(kind, crashAt, win, mult) {
  rktStop();
  lockBet(false);
  rktButton('go', g1t('Старт', 'Старт', 'Start'));

  if (crashAt) {
    R.hist.unshift(crashAt);
    rktHistRender();
  }

  S.active.rocket = false;

  if (kind === 'cashed') {
    rktText(mult, g1t('Забрано', 'Забрано', 'Cashed out'), false);
    setBanner(
      '#res',
      'win',
      g1t('Выигрыш x', 'Виграш x', 'Win x') + mult.toFixed(2),
      '+' + fmt(win)
    );
    gameReact('rocket', 'win');

  } else if (kind === 'autowin') {
    rktText(mult, g1t('Автовывод', 'Автовивід', 'Auto cashout'), false);
    setBanner(
      '#res',
      'win',
      g1t('Автовывод x', 'Автовивід x', 'Auto cashout x') + mult.toFixed(2),
      '+' + fmt(win)
    );
    gameReact('rocket', 'win');

  } else {
    rktText(crashAt, g1t('Взрыв!', 'Вибух!', 'Crashed!'), true);
    setBanner(
      '#res',
      'lose',
      g1t('Ракета взорвалась', 'Ракета вибухнула', 'Rocket crashed'),
      '−' + fmt(R.bet)
    );
    gameReact('rocket', 'lose');
  }
}

function rktLoop() {
  if (R.phase !== 'fly') return;

  var t = (performance.now() - R.t0) / 1000;

  if (R.endT !== null && t >= R.endT) {
    var r = R.result;
    rktDraw(R.endT, r.crash < r.auto);

    if (r.crash >= r.auto) {
      rktFinish('autowin', r.crash, r.win, r.auto);
    } else {
      rktFinish('crash', r.crash, 0, 0);
    }

    return;
  }

  var m = Math.exp(R.speed * t);
  rktDraw(t, false);
  rktText(m, g1t('Ракета летит', 'Ракета летить', 'Rocket is flying'), false);

  if (R.endT === null) {
    var cur = Math.floor(R.bet * Math.floor(m * 100) / 100);
    rktButton('cash', g1t('Забрать ', 'Забрати ', 'Cash out ') + fmt(cur));
  }

  R.raf = requestAnimationFrame(rktLoop);
}

function rktBegin(elapsed) {
  R.phase = 'fly';
  R.t0 = performance.now() - (elapsed || 0) * 1000;
  lockBet(true);
  setBanner('#res');

  clearTimeout(R.poll);
  var pollGen = ++R.gen;

  async function pollOnce() {
    if (R.phase !== 'fly' || R.endT !== null || pollGen !== R.gen) return;

    var sent = performance.now();
    var p = null;

    try {
      p = await api('rocket_poll');
    } catch (e) {
      /* сеть моргнула — следующий опрос */
    }

    if (R.phase !== 'fly' || pollGen !== R.gen) return;

    if (p && p.state === 'crashed') {
      rktDraw(p.crash > 1 ? Math.log(p.crash) / R.speed : 0, true);
      rktFinish('crash', p.crash, 0, 0);
      return;
    }

    if (p && p.state === 'none') {
      rktStop();
      lockBet(false);
      rktButton('go', g1t('Старт', 'Старт', 'Start'));
      S.active.rocket = false;
      return;
    }

    if (p && p.state === 'flying') {
      R.t0 = sent - p.el * 1000;
    }

    R.poll = setTimeout(pollOnce, 1800);
  }

  R.poll = setTimeout(pollOnce, 500);
  R.raf = requestAnimationFrame(rktLoop);
}

SCREENS.rocket = {
  get title() {
    return g1title('rocket');
  },

  mount: function (el) {
    el.innerHTML =
      gameMascotHTML('rocket') +
      '<div class="hist" id="rhist"></div>' +
      '<div class="stage"><canvas id="rcv"></canvas>' +
      '<div class="mult" id="rmult">1.00x<small>' +
      g1t('Сделайте ставку', 'Зробіть ставку', 'Place your bet') +
      '</small></div></div>' +
      '<div id="res"></div>' + betBox() +
      '<div class="card switchrow">' +
      '<label class="row" style="gap:10px">' +
      '<input type="checkbox" id="rauto" style="width:22px;height:22px"> ' +
      '<span>' + g1t('Автовывод на', 'Автовивід на', 'Auto cashout at') + '</span>' +
      '</label>' +
      '<span class="row">' +
      '<input class="autoin" id="rautov" inputmode="decimal" value="2.00" aria-label="' +
      g1t('Множитель автовывода', 'Множник автовиводу', 'Auto cashout multiplier') +
      '"><b>x</b></span></div>' +
      '<div class="chips">' +
      ['1.5', '2', '5'].map(function (x) {
        return '<button class="chip" data-act="rktPreset" data-arg="' + x + '">' + x + '×</button>';
      }).join('') +
      '</div>' +
      '<button class="btn game-action" id="rbtn" data-act="rktGo" data-label="' + g1t('Старт', 'Старт', 'Start') + '">' +
      g1t('Старт', 'Старт', 'Start') +
      '</button>';

    rktHistRender();
    R.speed = S.cfg.rocket_speed || 0.15;
    rktDraw(0, false);

    if (S.active.rocket) {
      api('rocket_poll').then(function (p) {
        if (CUR !== SCREENS.rocket) return;

        if (p.state === 'flying') {
          R.speed = p.speed;
          R.bet = p.bet;
          rktBegin(p.el);

        } else if (p.state === 'crashed') {
          R.bet = 0;
          rktFinish('crash', p.crash, 0, 0);
          setBanner(
            '#res',
            'lose',
            g1t(
              'Раунд закончился, пока вас не было',
              'Раунд завершився, поки вас не було',
              'The round ended while you were away'
            ),
            ''
          );

        } else {
          S.active.rocket = false;
        }
      }).catch(function () {
        /* ignore */
      });
    }
  },

  unmount: function () {
    rktStop();
  }
};

ACTS.rktPreset = function (x) {
  if (R.phase === 'fly') return;
  $('#rautov').value = Number(x).toFixed(2);
  $('#rauto').checked = true;
};

ACTS.rktGo = function () {
  once(async function () {
    var bet = getBet();
    var auto = 0;

    if ($('#rauto').checked) {
      auto = Math.floor(
        Number(String($('#rautov').value).replace(',', '.')) * 100
      ) / 100;

      if (!(auto >= 1.01)) {
        toast(g1t(
          'Автовывод: минимум 1.01',
          'Автовивід: мінімум 1.01',
          'Auto cashout: minimum 1.01'
        ));
        return;
      }
    }

    rktButton('wait', g1t('Запуск…', 'Запуск…', 'Launching…'));
    lockBet(true);

    var j;

    try {
      j = await api('rocket_start', {
        acct: S.acct,
        bet: bet,
        auto: auto
      });
    } catch (e) {
      lockBet(false);
      rktButton('go', g1t('Старт', 'Старт', 'Start'));
      throw e;
    }

    R.speed = j.speed;
    R.bet = bet;

    if (j.mode === 'auto') {
      R.result = j;
      R.endT = Math.log(Math.min(j.auto, Math.max(j.crash, 1.0001))) / j.speed;

      if (R.endT < 0.4) R.endT = 0.4;

      rktBegin(0);
      rktButton('wait', g1t('Полёт…', 'Політ…', 'Flying…'));
    } else {
      rktBegin(0);
    }
  });
};

ACTS.rktCash = function () {
  if (R.phase !== 'fly' || R.endT !== null) return;

  once(async function () {
    rktButton('wait', g1t('Фиксируем…', 'Фіксуємо…', 'Cashing out…'));

    try {
      var j = await api('rocket_cashout');

      if (j.state === 'none') {
        rktStop();
        lockBet(false);
        rktButton('go', g1t('Старт', 'Старт', 'Start'));
        S.active.rocket = false;
        toast(g1t(
          'Раунд уже завершён',
          'Раунд уже завершено',
          'The round has already ended'
        ));
        return;
      }

      if (j.state === 'cashed') {
        rktDraw((performance.now() - R.t0) / 1000, false);
        rktFinish('cashed', j.crash, j.win, j.m);
      } else {
        rktDraw((performance.now() - R.t0) / 1000, true);
        rktFinish('crash', j.crash, 0, 0);
      }

    } catch (e) {
      if (R.phase === 'fly') {
        rktButton('cash', g1t('Забрать', 'Забрати', 'Cash out'));
      }
      throw e;
    }
  });
};


/* ================= БЛЭКДЖЕК ================= */

var SUITS = ['♠', '♥', '♦', '♣'];

function rankLabel(r) {
  return r === 1 ? 'A' :
    r === 11 ? 'J' :
    r === 12 ? 'Q' :
    r === 13 ? 'K' :
    String(r);
}

function cardHTML(r, i) {
  var s = SUITS[(r * 5 + i * 3) % 4];
  var red = s === '♥' || s === '♦';

  return '<div class="pc' + (red ? ' red' : '') + '">' +
    rankLabel(r) + '<i>' + s + '</i></div>';
}

var BJ = { v: null };


function bjRender(v) {
  BJ.v = v;

  var done = v.state !== 'play';

  var hands = v.hands || [{
    cards: v.player,
    total: v.pv,
    soft: v.psoft,
    bet: v.bet,
    result: v.result
  }];

  $('#bjd').innerHTML = (v.dealer || []).map(function (r, i) {
    return cardHTML(r, i);
  }).join('') + (v.hidden ? '<div class="pc back">?</div>' : '');

  $('#bjds').textContent =
    g1t('Дилер: ', 'Дилер: ', 'Dealer: ') +
    (v.hidden ? v.dv + ' + ?' : v.dv);

  $('#bjhands').innerHTML = hands.map(function (h, i) {
    var active = !done && i === v.activeHand;

    var title = g1t('Рука ', 'Рука ', 'Hand ') + (i + 1);

    if (active) {
      title += ' — ' + g1t('ваш ход', 'ваш хід', 'your turn');
    } else if (h.done && !done) {
      title += ' — ' + g1t('завершена', 'завершена', 'completed');
    }

    var resultText = '';
    var handProfit = 0;

    if (done) {
      var labels = {
        win: g1t('Победа', 'Перемога', 'Win'),
        push: g1t('Ничья', 'Нічия', 'Push'),
        lose: g1t('Проигрыш', 'Програш', 'Loss'),
        bj: g1t('Блэкджек', 'Блекджек', 'Blackjack')
      };

      resultText = labels[h.result] || '';

      var handBet = Number(h.bet) || 0;

      if (h.result === 'bj') {
        handProfit = Math.floor(handBet * (Number(S.cfg.bj_pay) || 1.3));
      } else if (h.result === 'win') {
        handProfit = handBet;
      } else if (h.result === 'lose') {
        handProfit = -handBet;
      }

      var handProfitText = handProfit > 0
        ? '+' + fmt(handProfit)
        : handProfit < 0
          ? '−' + fmt(Math.abs(handProfit))
          : '0';

      resultText +=
        ' · ' +
        g1t('Итог: ', 'Підсумок: ', 'Result: ') +
        handProfitText;
    }

    resultText = '';   // результат рук не подписываем

    return '<div style="margin-bottom:14px;' +
      (active ? 'border:1px solid #d6b45c;border-radius:10px;padding:8px;' : '') +
      '">' +
      '<div class="score">' + title + ' · ' + h.total +
      (h.soft ? ' (' + g1t('мягкая', 'м’яка', 'soft') + ')' : '') +
      ' · ' + g1t('ставка', 'ставка', 'bet') + ' ' + fmt(h.bet) +
      '</div>' +
      '<div class="hand">' +
      h.cards.map(function (r, k) {
        return cardHTML(r, k);
      }).join('') +
      '</div>' +
      (resultText
        ? '<div class="score" style="margin-top:8px;font-weight:800">' +
            resultText +
          '</div>'
        : '') +
      '</div>';
  }).join('');

  $('#bjbet').style.display = done ? '' : 'none';
  $('#bjact').style.display = done ? 'none' : '';
  $('#bjgo').style.display = done ? '' : 'none';

  $('#bjsplit').style.display = (!done && v.canSplit) ? '' : 'none';

  lockBet(!done);

  if (done) {
    S.active.blackjack = false;

    // Общий финансовый результат раунда.
    var net = Number(v.win || 0) - Number(v.bet || 0);

    var resultType = net > 0
      ? 'win'
      : net < 0
        ? 'lose'
        : 'push';

    var resultTitle = net > 0
      ? g1t('Победа', 'Перемога', 'Win')
      : net < 0
        ? g1t('Проигрыш', 'Програш', 'Loss')
        : g1t('Ничья', 'Нічия', 'Push');

    var resultAmount = net > 0
      ? '+' + fmt(net)
      : net < 0
        ? '−' + fmt(Math.abs(net))
        : '0';

    if (hands.length > 1) {
      resultTitle = g1t(
        'Итог двух рук',
        'Підсумок двох рук',
        'Total for both hands'
      );
    }

    setBanner('#res', resultType, resultTitle, resultAmount);

    if (net > 0) {
      gameReact('blackjack', 'win');
    } else if (net < 0) {
      gameReact('blackjack', 'lose');
    }

  } else {
    S.active.blackjack = true;
    setBanner('#res');

    $('#bjdbl').textContent = g1t('Удвоить', 'Подвоїти', 'Double') +
      ' +' + fmt(v.currentBet || v.bet);
    $('#bjsplit').textContent = 'Split +' + fmt(v.splitBet);

    $('#bjdbl').disabled =
      !v.canDouble ||
      S.bal[v.acct] < (v.currentBet || v.bet);

    $('#bjsplit').disabled =
      !v.canSplit ||
      S.bal[v.acct] < v.splitBet;
  }
}

SCREENS.blackjack = {
  get title() {
    return g1title('blackjack');
  },

  mount: function (el) {
    el.innerHTML =
      gameMascotHTML('blackjack') +

      '<div class="table">' +
        '<div>' +
          '<div class="score" id="bjds">' +
          g1t('Дилер', 'Дилер', 'Dealer') +
          '</div>' +
          '<div class="hand" id="bjd"></div>' +
        '</div>' +
        '<div id="bjhands"></div>' +
      '</div>' +

      '<div id="res"></div>' +

'<div class="actions game-action-group" id="bjact" style="display:none">' +
      '<button class="btn" data-act="bjHit">' +
        g1t('Ещё', 'Ще', 'Hit') +
        '</button>' +

        '<button class="btn ghost" data-act="bjStand">' +
        g1t('Хватит', 'Досить', 'Stand') +
        '</button>' +

        '<button class="btn ghost" id="bjdbl" data-act="bjDouble">' +
        g1t('Удвоить', 'Подвоїти', 'Double') +
        '</button>' +

        '<button class="btn ghost" id="bjsplit" data-act="bjSplit" style="display:none">' +
        'Split</button>' +
      '</div>' +

      '<div id="bjbet">' + betBox() + '</div>' +

      '<button class="btn game-action" id="bjgo" data-act="bjStart" data-label="' + g1t('Раздать', 'Роздати', 'Deal') + '">' +
      g1t('Раздать', 'Роздати', 'Deal') +
      '</button>' +

      '<div class="muted">' +
        g1t(
          'Дилер берёт карты до 17. Блэкджек платит ',
          'Дилер бере карти до 17. Блекджек виплачує ',
          'Dealer draws cards until 17. Blackjack pays '
        ) +
        (S.cfg.bj_pay === 1.5 ? '3 к 2' :
         S.cfg.bj_pay === 1.2 ? '6 к 5' :
         S.cfg.bj_pay + ' к 1') +
        g1t(
          '. Удвоить можно на первых двух картах. Split доступен для карт одинакового номинала.',
          '. Подвоїти можна на перших двох картах. Split доступний для карт однакового номіналу.',
          '. You can double on your first two cards. Split is available for cards of equal rank.'
        ) +
      '</div>';

    if (S.active.blackjack) {
      api('bj_state').then(function (v) {
        if (CUR === SCREENS.blackjack && !v.none) {
          bjRender(v);
        }
      }).catch(function () {
        // Игнорируем ошибку восстановления состояния
      });
    }
  }
};

ACTS.bjStart = function () {
  once(async function () {
    var bet = getBet();

    bjRender(await api('bj_start', {
      acct: S.acct,
      bet: bet
    }));
  });
};

ACTS.bjHit = function () {
  once(async function () {
    bjRender(await api('bj_hit'));
  });
};

ACTS.bjStand = function () {
  once(async function () {
    bjRender(await api('bj_stand'));
  });
};

ACTS.bjDouble = function () {
  once(async function () {
    bjRender(await api('bj_double'));
  });
};

ACTS.bjSplit = function () {
  once(async function () {
    bjRender(await api('bj_split'));
  });
};


/* ================= МИНЫ ================= */

var GEM = '💎';
var BOMB = '💣';

var MN = {
  v: null,
  m: 3,
  size: 5
};

/* ---------- СОЗДАНИЕ ПОЛЯ ---------- */

function minesBuildGrid(size) {
  var grid = $('#mgrid');
  if (!grid) return;

  var html = '';

  for (var i = 0; i < size * size; i++) {
    html +=
      '<button class="mc" data-act="mOpen" data-arg="' + i +
      '" aria-label="' +
      g1t('Клетка ', 'Клітинка ', 'Cell ') + (i + 1) +
      '" disabled></button>';
  }

  grid.innerHTML = html;
  grid.style.gridTemplateColumns =
    'repeat(' + size + ', minmax(0, 1fr))';
}

/* ---------- КОЛИЧЕСТВО МИН ---------- */

function minesBuildOptions() {
  var wrap = $('#mmsel .seg');
  if (!wrap) return;

  var total = MN.size * MN.size;
  var maxMines = total - 1;

  MN.m = Math.max(1, Math.min(Number(MN.m) || 1, maxMines));

  wrap.innerHTML =
    '<div class="mines-slider-box">' +
      '<div class="mines-slider-head">' +
        '<span>' + g1t('Количество мин', 'Кількість мін', 'Number of mines') + '</span>' +
        '<b id="minesCount">' + MN.m + '</b>' +
      '</div>' +
      '<input type="range" id="minesRange" min="1" max="' + maxMines +
      '" step="1" value="' + MN.m + '">' +
      '<div class="mines-slider-limits">' +
        '<span>1</span>' +
        '<span>' + maxMines + '</span>' +
      '</div>' +
      '<div class="chips">' +
        [1, 3, 5].filter(function (n) { return n <= maxMines; }).map(function (n) {
          return '<button class="chip" data-act="mPreset" data-arg="' + n + '">' + n + '</button>';
        }).join('') +
        '<button class="chip" data-act="mPreset" data-arg="' + maxMines + '">' +
          g1t('Макс', 'Макс', 'Max') + '</button>' +
      '</div>' +
    '</div>';

  var slider = $('#minesRange');

  slider.addEventListener('input', function () {
    MN.m = Number(this.value);

    var count = $('#minesCount');
    if (count) count.textContent = MN.m;
  });
}
/* ---------- ОТРИСОВКА ИГРЫ ---------- */

function minesRender(v) {
  MN.v = v;

  if ([2, 3, 4, 5].includes(Number(v.size))) {
    MN.size = Number(v.size);
  }

  var grid = $('#mgrid');

  if (grid) {
    if (grid.children.length !== MN.size * MN.size) {
      minesBuildGrid(MN.size);
    }

    grid.style.gridTemplateColumns =
      'repeat(' + MN.size + ', minmax(0, 1fr))';
  }

  var done = v.state !== 'play';

  S.active.mines = !done;
  $('#mrand').style.display = done ? 'none' : '';
  $('#mcash').textContent = g1t('Забрать', 'Забрати', 'Cash out') +
    (!done && v.opened.length ? ' ' + fmt(Math.floor(v.bet * v.mult)) : '');

  $$('#mgrid .mc').forEach(function (b, i) {
    var opened = (v.opened || []).indexOf(i) >= 0;
    var mine = v.mines && v.mines.indexOf(i) >= 0;

    b.className = 'mc' +
      (opened ? ' open' : '') +
      (mine ? ' boom' : '') +
      (done && !opened && !mine ? ' dim' : '');

    b.innerHTML = opened ? GEM : (mine ? BOMB : '');
    b.disabled = done || opened;
  });

  $('#mbet').style.display = done ? '' : 'none';
  $('#mgo').style.display = done ? '' : 'none';
  $('#mcash').style.display = done ? 'none' : '';
  $('#mmsel').style.display = done ? '' : 'none';
  $('#msize').style.display = done ? '' : 'none';

  lockBet(!done);

  var info = $('#minfo');

  if (info) {
    info.textContent = done
      ? g1t('Выберите размер поля и число мин', 'Оберіть розмір поля та кількість мін', 'Choose field size and number of mines')
      : g1t('Открывайте клетки', 'Відкривайте клітинки', 'Open cells');
  }
}

/* ---------- ЭКРАН МИН ---------- */

SCREENS.mines = {
  get title() {
    return g1title('mines');
  },

  mount: function (el) {
    MN.v = null;

    el.innerHTML =
      gameMascotHTML('mines') +

      '<div class="card"><b id="minfo">' +
        g1t(
          'Выберите размер поля и число мин',
          'Оберіть розмір поля та кількість мін',
          'Choose field size and number of mines'
        ) +
      '</b></div>' +

      '<div class="card" id="msize">' +
        '<b>' +
          g1t('Размер поля', 'Розмір поля', 'Field size') +
        '</b>' +
        '<div class="seg" style="margin-top:10px">' +
          [2, 3, 4, 5].map(function (n) {
            return '<button data-act="mSize" data-arg="' + n +
              '" class="' + (n === MN.size ? 'on' : '') + '">' +
              n + '×' + n +
              '</button>';
          }).join('') +
        '</div>' +
      '</div>' +

      '<div class="mgrid" id="mgrid"></div>' +

      '<div id="res"></div>' +

      '<button class="btn ghost" id="mrand" data-act="mRandom" style="display:none">🎲 ' +
        g1t('Случайная клетка', 'Випадкова клітинка', 'Random cell') +
      '</button>' +

      '<div id="mmsel" class="card">' +
        '<div class="muted" style="margin-bottom:6px">' +
          g1t('Количество мин', 'Кількість мін', 'Number of mines') +
        '</div>' +
        '<div class="seg"></div>' +
      '</div>' +

      '<div id="mbet">' + betBox() + '</div>' +

      '<button class="btn game-action" id="mgo" data-act="mStart" data-label="' + g1t('Играть', 'Грати', 'Play') + '">' +
        g1t('Играть', 'Грати', 'Play') +
      '</button>' +

      '<button class="btn green game-action" id="mcash" data-act="mCash" style="display:none">' +
        g1t('Забрать', 'Забрати', 'Cash out') +
      '</button>';

    minesBuildGrid(MN.size);
    minesBuildOptions();

    if (S.active.mines) {
      api('mines_state').then(function (v) {
        if (CUR === SCREENS.mines && !v.none) {
          minesRender(v);
        }
      }).catch(function () {});
    }
  }
};

/* ---------- ВЫБОР РАЗМЕРА ---------- */

ACTS.mSize = function (n, btn) {
  if (MN.v && MN.v.state === 'play') return;

  n = Number(n);

  if (![2, 3, 4, 5].includes(n)) return;

  MN.size = n;

  if (MN.m >= n * n) {
    MN.m = n * n - 1;
  }

  $$('#msize .seg button').forEach(function (b) {
    b.classList.toggle('on', b === btn);
  });

  minesBuildGrid(MN.size);
  minesBuildOptions();
};

/* ---------- ВЫБОР МИН ---------- */

ACTS.mSel = function (n, btn) {
  n = Number(n);

  if (n < 1 || n >= MN.size * MN.size) return;

  MN.m = n;

  $$('#mmsel .seg button').forEach(function (b) {
    b.classList.toggle('on', b === btn);
  });
};

ACTS.mPreset = function (n) {
  MN.m = Number(n);
  $('#minesRange').value = MN.m;
  $('#minesCount').textContent = MN.m;
};

ACTS.mRandom = function () {
  var free = $$('#mgrid .mc').filter(function (b) { return !b.disabled; });
  if (!free.length) return;
  ACTS.mOpen(free[rnd(free.length)].dataset.arg);
};

/* ---------- НАЧАЛО ИГРЫ ---------- */

ACTS.mStart = function () {
  once(async function () {
    var bet = getBet();

    minesRender(await api('mines_start', {
      acct: S.acct,
      bet: bet,
      mines: MN.m,
      size: MN.size
    }));
  });
};

/* ---------- ОТКРЫТИЕ КЛЕТКИ ---------- */


ACTS.mOpen = function (i) {
  if (!MN.v || MN.v.state !== 'play') return;

  once(async function () {
    try {
      var result = await api('mines_open', {
        i: Number(i)
      });

      minesRender(result);

    } catch (e) {
      console.error('Mines open error:', e);
      throw e;
    }
  });
};


/* ---------- ЗАБРАТЬ ВЫИГРЫШ ---------- */

ACTS.mCash = function () {
  once(async function () {
    minesRender(await api('mines_cash'));
  });
};
