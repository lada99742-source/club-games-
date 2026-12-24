
/* games1.js — Слоты, Ракета, Блэкджек, Мины */

/* ================= СЛОТЫ ================= */
function slotSet(i, a, b, c) {
  var cells = $$('#r' + i + ' .cell');
  var n = S.slots;
  [a, b, c].forEach(function (idx, k) {
    cells[k].innerHTML = symHTML(n[idx]);
  });
}

SCREENS.slots = {
  title: 'Слоты',
  mount: function (el) {
    var n = S.slots.length;
    el.innerHTML =
      gameMascotHTML('slots') +
      '<div class="machine"><div class="reels">' +
      [0, 1, 2].map(function (i) {
        return '<div class="reel" id="r' + i + '"><div class="cell"></div><div class="cell"></div><div class="cell"></div></div>';
      }).join('') +
      '</div><div class="payline"></div></div><div id="res"></div>' + betBox() +
      '<button class="btn" id="spin" data-act="spin">Крутить</button>' +
      '<div class="card"><div class="muted" style="margin-bottom:8px">Выплаты за три одинаковых символа</div><div class="pay">' +
      S.slots.map(function (s) {
        return '<div>' + symHTML(s) + '<span>x' + s.mult + '</span></div>';
      }).join('') + '</div></div>';

    for (var i = 0; i < 3; i++) {
      slotSet(i, rnd(n), rnd(n), rnd(n));
    }
  }
};

ACTS.spin = function () {
  once(async function () {
    var n = S.slots.length, bet = getBet(), me = SCREENS.slots;
    lockBet(true);
    $('#spin').disabled = true;
    setBanner('#res');

    var timers = [0, 1, 2].map(function (i) {
      return setInterval(function () {
        slotSet(i, rnd(n), rnd(n), rnd(n));
      }, 80);
    });

    var t0 = Date.now(), j;

    try {
      j = await api('slots_spin', { acct: S.acct, bet: bet });
    } catch (e) {
      timers.forEach(clearInterval);
      lockBet(false);
      $('#spin').disabled = false;
      throw e;
    }

    await sleep(Math.max(0, 900 - (Date.now() - t0)));

    for (var i = 0; i < 3; i++) {
      await sleep(reduced() ? 0 : 450);
      clearInterval(timers[i]);

      if (CUR !== me) {
        timers.forEach(clearInterval);
        return;
      }

      slotSet(i, rnd(n), j.reels[i], rnd(n));
    }

    if (j.win > bet) {
      setBanner('#res', 'win', 'Выигрыш x' + j.mult, '+' + fmt(j.win));
      gameReact('slots', 'win');
    } else if (j.win === bet) {
      setBanner('#res', 'push', 'Возврат ставки', fmt(j.win));
    } else {
      setBanner('#res', 'lose', 'Не повезло', '−' + fmt(bet));
      gameReact('slots', 'lose');
    }

    lockBet(false);
    $('#spin').disabled = false;
  });
};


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
  var w = cv.clientWidth, h = cv.clientHeight;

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

  c.fillStyle = crashed ? 'rgba(255,107,122,.12)' : 'rgba(52,211,153,.12)';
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

  b.className = 'btn' + (mode === 'cash' ? ' green' : '');
  b.dataset.act = mode === 'cash' ? 'rktCash' : 'rktGo';
  b.textContent = label;
  b.disabled = mode === 'wait';
}

function rktHistRender() {
  var h = $('#rhist');
  if (!h) return;

  h.innerHTML = R.hist.slice(0, 7).map(function (x) {
    return '<span style="color:' + (x >= 2 ? '#34D399' : '#A6ACCB') + '">' + x.toFixed(2) + 'x</span>';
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
  rktButton('go', 'Старт');

  if (crashAt) {
    R.hist.unshift(crashAt);
    rktHistRender();
  }

  S.active.rocket = false;

  if (kind === 'cashed') {
    rktText(mult, 'Забрано', false);
    setBanner('#res', 'win', 'Выигрыш x' + mult.toFixed(2), '+' + fmt(win));
    gameReact('rocket', 'win');
  } else if (kind === 'autowin') {
    rktText(mult, 'Автовывод', false);
    setBanner('#res', 'win', 'Автовывод x' + mult.toFixed(2), '+' + fmt(win));
    gameReact('rocket', 'win');
  } else {
    rktText(crashAt, 'Взрыв!', true);
    setBanner('#res', 'lose', 'Ракета взорвалась', '−' + fmt(R.bet));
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
  rktText(m, 'Ракета летит', false);

  if (R.endT === null) {
    var cur = Math.floor(R.bet * Math.floor(m * 100) / 100);
    rktButton('cash', 'Забрать ' + fmt(cur));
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

    var sent = performance.now(), p = null;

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
      rktButton('go', 'Старт');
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
  title: 'Ракета',

  mount: function (el) {
    el.innerHTML =
      gameMascotHTML('rocket') +
      '<div class="hist" id="rhist"></div>' +
      '<div class="stage"><canvas id="rcv"></canvas><div class="mult" id="rmult">1.00x<small>Сделайте ставку</small></div></div>' +
      '<div id="res"></div>' + betBox() +
      '<div class="card switchrow"><label class="row" style="gap:10px"><input type="checkbox" id="rauto" style="width:22px;height:22px"> <span>Автовывод на</span></label>' +
      '<span class="row"><input class="autoin" id="rautov" inputmode="decimal" value="2.00" aria-label="Множитель автовывода"><b>x</b></span></div>' +
      '<button class="btn" id="rbtn" data-act="rktGo">Старт</button>';

    rktHistRender();
    R.speed = S.cfg.rocket_speed || 0.15;
    rktDraw(0, false);

    if (S.active.rocket) {
      api('rocket_state').then(function (p) {
        if (CUR !== SCREENS.rocket) return;

        if (p.state === 'flying') {
          R.speed = p.speed;
          R.bet = p.bet;
          rktBegin(p.el);
        } else if (p.state === 'crashed') {
          R.bet = 0;
          rktFinish('crash', p.crash, 0, 0);
          setBanner('#res', 'lose', 'Раунд закончился, пока вас не было', '');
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

ACTS.rktGo = function () {
  once(async function () {
    var bet = getBet(), auto = 0;

    if ($('#rauto').checked) {
      auto = Math.floor(Number(String($('#rautov').value).replace(',', '.')) * 100) / 100;

      if (!(auto >= 1.01)) {
        toast('Автовывод: минимум 1.01');
        return;
      }
    }

    rktButton('wait', 'Запуск…');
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
      rktButton('go', 'Старт');
      throw e;
    }

    R.speed = j.speed;
    R.bet = bet;

    if (j.mode === 'auto') {
      R.result = j;
      R.endT = Math.log(Math.min(j.auto, Math.max(j.crash, 1.0001))) / j.speed;

      if (R.endT < 0.4) R.endT = 0.4;

      rktBegin(0);
      rktButton('wait', 'Полёт…');
    } else {
      rktBegin(0);
    }
  });
};

ACTS.rktCash = function () {
  if (R.phase !== 'fly' || R.endT !== null) return;

  once(async function () {
    rktButton('wait', 'Фиксируем…');

    try {
      var j = await api('rocket_cashout');

      if (j.state === 'none') {
        rktStop();
        lockBet(false);
        rktButton('go', 'Старт');
        S.active.rocket = false;
        toast('Раунд уже завершён');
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
      if (R.phase === 'fly') rktButton('cash', 'Забрать');
      throw e;
    }
  });
};


/* ================= БЛЭКДЖЕК ================= */

var SUITS = ['♠', '♥', '♦', '♣'];

function rankLabel(r) {
  return r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r);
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

  $('#bjds').textContent = 'Дилер: ' +
    (v.hidden ? v.dv + ' + ?' : v.dv);

  $('#bjhands').innerHTML = hands.map(function (h, i) {
    var active = !done && i === v.activeHand;
    var title = 'Рука ' + (i + 1);

    if (active) title += ' — ваш ход';
    else if (h.done && !done) title += ' — завершена';

    var resultText = '';

    if (done) {
      var labels = {
        win: 'Победа',
        push: 'Ничья',
        lose: 'Проигрыш',
        bj: 'Блэкджек'
      };

      resultText = labels[h.result] || '';
    }

    return '<div style="margin-bottom:14px;' +
      (active ? 'border:1px solid #d6b45c;border-radius:10px;padding:8px;' : '') +
      '">' +
      '<div class="score">' + title + ' · ' + h.total +
      (h.soft ? ' (мягкая)' : '') +
      ' · ставка ' + fmt(h.bet) + '</div>' +
      '<div class="hand">' +
      h.cards.map(function (r, k) {
        return cardHTML(r, k);
      }).join('') +
      '</div>' +
      (resultText ? '<div class="score">' + resultText + '</div>' : '') +
      '</div>';
  }).join('');

  $('#bjbet').style.display = done ? '' : 'none';
  $('#bjact').style.display = done ? 'none' : '';
  $('#bjgo').style.display = done ? '' : 'none';

  $('#bjsplit').style.display = (!done && v.canSplit) ? '' : 'none';

  lockBet(!done);

  if (done) {
    S.active.blackjack = false;

    var map = {
      win: ['win', 'Победа', '+' + fmt(v.win)],
      bj: ['win', 'Блэкджек!', '+' + fmt(v.win)],
      push: ['push', 'Ничья, ставка возвращена', fmt(v.win)],
      lose: ['lose', 'Проигрыш', '−' + fmt(v.bet)]
    };

    var m = map[v.result] || map.lose;

    if (hands.length > 1) {
      var details = hands.map(function (h, i) {
        var labels = {
          win: 'победа',
          push: 'ничья',
          lose: 'проигрыш',
          bj: 'блэкджек'
        };

        return 'Рука ' + (i + 1) + ': ' + (labels[h.result] || h.result);
      }).join(' · ');

      m[1] = details;
    }

    setBanner('#res', m[0], m[1], m[2]);

    if (hands.some(function (h) {
      return h.result === 'win' || h.result === 'bj';
    })) {
      gameReact('blackjack', 'win');
    } else if (hands.some(function (h) {
      return h.result === 'lose';
    })) {
      gameReact('blackjack', 'lose');
    }
  } else {
    S.active.blackjack = true;
    setBanner('#res');

    $('#bjdbl').disabled =
      !v.canDouble ||
      S.bal[v.acct] < (v.currentBet || v.bet);

    $('#bjsplit').disabled =
      !v.canSplit ||
      S.bal[v.acct] < v.splitBet;
  }
}

SCREENS.blackjack = {
  title: 'Блэкджек',

  mount: function (el) {
    el.innerHTML =
      gameMascotHTML('blackjack') +
      '<div class="table">' +
        '<div>' +
          '<div class="score" id="bjds">Дилер</div>' +
          '<div class="hand" id="bjd"></div>' +
        '</div>' +
        '<div id="bjhands"></div>' +
      '</div>' +

      '<div id="res"></div>' +

      '<div class="actions" id="bjact" style="display:none">' +
        '<button class="btn" data-act="bjHit">Ещё</button>' +
        '<button class="btn ghost" data-act="bjStand">Хватит</button>' +
        '<button class="btn ghost" id="bjdbl" data-act="bjDouble">Удвоить</button>' +
        '<button class="btn ghost" id="bjsplit" data-act="bjSplit" style="display:none">Split</button>' +
      '</div>' +

      '<div id="bjbet">' + betBox() + '</div>' +

      '<button class="btn" id="bjgo" data-act="bjStart">Раздать</button>' +

      '<div class="muted">' +
        'Дилер берёт карты до 17. ' +
        'Блэкджек платит ' +
        (S.cfg.bj_pay === 1.5 ? '3 к 2' :
         S.cfg.bj_pay === 1.2 ? '6 к 5' :
         S.cfg.bj_pay + ' к 1') +
        '. Удвоить можно на первых двух картах. ' +
        'Split доступен для карт одинакового номинала.' +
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

var GEM = '<svg viewBox="0 0 24 24" fill="#34D399"><polygon points="12,3 20,10 12,21 4,10"/></svg>';

var BOMB = '<svg viewBox="0 0 24 24" fill="none" stroke="#FF6B7A" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="6" fill="#FF6B7A" fill-opacity=".25"/><path d="M12 7V4M5 6l2 2M19 6l-2 2M3 13h2M19 13h2"/></svg>';

var MN = { v: null, m: 3 };

function minesRender(v) {
  MN.v = v;

  var done = v.state !== 'play';

  $$('#mgrid .mc').forEach(function (b, i) {
    var opened = v.opened.indexOf(i) >= 0;
    var mine = v.mines && v.mines.indexOf(i) >= 0;

    b.className = 'mc' +
      (opened ? ' open' : '') +
      (mine ? ' boom' : '') +
      (done && !opened && !mine ? ' dim' : '');

    b.innerHTML = opened ? GEM : (mine ? BOMB : '');
    b.disabled = done || opened;

    b.setAttribute(
      'aria-label',
      opened ? 'Безопасно' : mine ? 'Мина' : 'Клетка ' + (i + 1)
    );
  });

  $('#mbet').style.display = done ? '' : 'none';
  $('#mgo').style.display = done ? '' : 'none';
  $('#mcash').style.display = done ? 'none' : '';
  $('#mmsel').style.display = done ? '' : 'none';

  lockBet(!done);

  var info = $('#minfo');

  if (done) {
    S.active.mines = false;

    if (v.state === 'boom') {
      info.textContent = 'Мина! Раунд окончен.';
      setBanner('#res', 'lose', 'Подорвались на мине', '−' + fmt(v.bet));
      gameReact('mines', 'lose');
    } else {
      info.textContent = 'Выигрыш забран';
      setBanner('#res', 'win', 'Выигрыш x' + v.mult.toFixed(2), '+' + fmt(v.win));
      gameReact('mines', 'win');
    }
  } else {
    S.active.mines = true;
    setBanner('#res');

    var cur = Math.floor(v.bet * v.mult);

    info.textContent = 'Сейчас x' + v.mult.toFixed(2) +
      (v.next ? ' · следующая клетка x' + v.next.toFixed(2) : '');

    $('#mcash').textContent = v.opened.length ?
      'Забрать ' + fmt(cur) :
      'Откройте клетку';

    $('#mcash').disabled = !v.opened.length;
  }
}

SCREENS.mines = {
  title: 'Мины',

  mount: function (el) {
    var cells = '';

    for (var i = 0; i < 25; i++) {
      cells += '<button class="mc" data-act="mOpen" data-arg="' + i +
        '" aria-label="Клетка ' + (i + 1) + '" disabled></button>';
    }

    el.innerHTML =
      gameMascotHTML('mines') +
      '<div class="card"><b id="minfo">Выберите число мин и начните</b></div>' +
      '<div class="mgrid" id="mgrid">' + cells + '</div>' +
      '<div id="res"></div>' +

      '<div id="mmsel" class="card"><div class="muted" style="margin-bottom:6px">Количество мин</div><div class="seg">' +
      [1, 3, 5, 10, 24].map(function (n) {
        return '<button data-act="mSel" data-arg="' + n + '" class="' +
          (n === MN.m ? 'on' : '') + '">' + n + '</button>';
      }).join('') + '</div></div>' +

      '<div id="mbet">' + betBox() + '</div>' +

      '<button class="btn" id="mgo" data-act="mStart">Играть</button>' +
      '<button class="btn green" id="mcash" data-act="mCash" style="display:none">Забрать</button>' +

      '<div class="muted">Чем больше мин, тем быстрее растёт множитель и выше риск.</div>';

    if (S.active.mines) {
      api('mines_state').then(function (v) {
        if (CUR === SCREENS.mines && !v.none) {
          minesRender(v);
        }
      }).catch(function () {
        /* ignore */
      });
    }
  }
};

ACTS.mSel = function (n, btn) {
  MN.m = Number(n);

  $$('#mmsel .seg button').forEach(function (b) {
    b.classList.toggle('on', b === btn);
  });
};

ACTS.mStart = function () {
  once(async function () {
    var bet = getBet();

    minesRender(await api('mines_start', {
      acct: S.acct,
      bet: bet,
      mines: MN.m
    }));
  });
};

ACTS.mOpen = function (i) {
  if (!MN.v || MN.v.state !== 'play') return;

  once(async function () {
    minesRender(await api('mines_open', {
      i: Number(i)
    }));
  });
};

ACTS.mCash = function () {
  once(async function () {
    minesRender(await api('mines_cash'));
  });
};
