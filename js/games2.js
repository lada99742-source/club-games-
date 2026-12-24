
/* games2.js — Plinko, Колесо, Скретч-карты */

/* ================= PLINKO ================= */

/* ================= PLINKO ================= */

var PL = {
  rows: 12,
  risk: 'mid',
  count: 1,
  mults: [],
  hit: -1
};

function plGeom(cv) {
  var w = cv.clientWidth, pad = 14;
  var dx = (w - 2 * pad) / PL.rows;
  var dy = Math.min(dx * 0.95, 26);
  var top = 22, h = top + PL.rows * dy + 46;

  return {
    w: w,
    h: h,
    pad: pad,
    dx: dx,
    dy: dy,
    top: top,
    cx: w / 2
  };
}

function plPos(g, k, rights) {
  return {
    x: g.cx + (rights - k / 2) * g.dx,
    y: g.top + k * g.dy
  };
}

function plDraw(balls) {
  var cv = $('#plcv');
  if (!cv) return;

  var g = plGeom(cv);
  var dpr = window.devicePixelRatio || 1;

  cv.style.height = g.h + 'px';

  if (cv.width !== Math.round(g.w * dpr)) {
    cv.width = Math.round(g.w * dpr);
  }

  cv.height = Math.round(g.h * dpr);

  var c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, g.w, g.h);

  // Штырьки
  c.fillStyle = '#3A4180';

  for (var k = 0; k < PL.rows; k++) {
    for (var j = 0; j <= k; j++) {
      var p = plPos(g, k, j);

      c.beginPath();
      c.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Секторы
  var by = g.top + PL.rows * g.dy + 8;
  var bw = g.dx - 3;

  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '600 ' +
    Math.max(8, Math.min(12, g.dx * 0.36)) +
    'px Inter, sans-serif';

  for (var i = 0; i <= PL.rows; i++) {
    var m = PL.mults[i];
    if (m === undefined) continue;

    var q = plPos(g, PL.rows, i);

    c.fillStyle =
      m >= 2 ? '#0F2E24' :
      m >= 1 ? '#3A2F10' : '#262B52';

    if (i === PL.hit) {
      c.fillStyle = m >= 1 ? '#1F6B50' : '#4A5299';
    }

    c.fillRect(q.x - bw / 2, by, bw, 26);

    c.fillStyle =
      m >= 2 ? '#34D399' :
      m >= 1 ? '#F6BE42' : '#A6ACCB';

    c.fillText(String(m), q.x, by + 13);
  }

  // Один или несколько шариков
  if (balls) {
    var list = Array.isArray(balls) ? balls : [balls];

    list.forEach(function (ball) {
      c.beginPath();
      c.arc(ball.x, ball.y, 6, 0, Math.PI * 2);
      c.fillStyle = ball.color || '#F6BE42';
      c.fill();
      c.strokeStyle = '#FFF1B8';
      c.lineWidth = 1;
      c.stroke();
    });
  }
}

async function plLoad() {
  var j = await api('plinko_table', {
    rows: PL.rows,
    risk: PL.risk
  });

  PL.mults = j.mults;
  PL.hit = -1;

  plDraw(null);
}

// Анимация нескольких шариков с небольшим интервалом
function plAnimBatch(paths) {
  var cv = $('#plcv');

  if (!cv || !paths.length) {
    return Promise.resolve();
  }

  var g = plGeom(cv);
  var seg = reduced() ? 30 : 280;
  var delay = reduced() ? 100 : 500;

  var balls = paths.map(function (path, index) {
    var pts = [];
    var rights = 0;

    pts.push(plPos(g, 0, 0));

    for (var k = 0; k < path.length; k++) {
      rights += path[k];
      pts.push(plPos(g, k + 1, rights));
    }

    return {
      pts: pts,
      start: index * delay,
      duration: path.length * seg,
      color: [
        '#F6BE42',
        '#FF7188',
        '#54D8FF',
        '#B38AFF',
        '#6EE7B7',
        '#FF9C54',
        '#FFFFFF',
        '#E879F9',
        '#A3E635',
        '#60A5FA'
      ][index % 10]
    };
  });

  var total = 0;

  balls.forEach(function (ball) {
    total = Math.max(
      total,
      ball.start + ball.duration
    );
  });

  return new Promise(function (resolve) {
    var t0 = performance.now();

    function frame(now) {
      if (!$('#plcv')) {
        resolve();
        return;
      }

      var elapsed = now - t0;
      var visible = [];

      balls.forEach(function (ball) {
        var t = elapsed - ball.start;

        if (t < 0) return;

        t = Math.min(t, ball.duration);

        var i = Math.min(
          Math.floor(t / seg),
          ball.pts.length - 2
        );

        var f = Math.min(
          1,
          (t - i * seg) / seg
        );

        var a = ball.pts[i];
        var b = ball.pts[i + 1];

        visible.push({
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f -
            Math.sin(Math.PI * f) * g.dy * 0.35,
          color: ball.color
        });
      });

      plDraw(visible);

      if (elapsed < total) {
        requestAnimationFrame(frame);
      } else {
        resolve();
      }
    }

    requestAnimationFrame(frame);
  });
}

SCREENS.plinko = {
  title: 'Plinko',

  mount: function (el) {
    el.innerHTML =
      gameMascotHTML('plinko') +

      '<div class="pl"><canvas id="plcv"></canvas></div>' +

      '<div id="res"></div>' +

      '<div class="card" id="plset">' +

        '<div class="muted" style="margin-bottom:6px">Количество шариков</div>' +

        '<div class="seg" id="plcount">' +

          [1, 3, 5, 10].map(function (n) {
            return '<button data-act="plCount" data-arg="' + n +
              '" class="' + (n === PL.count ? 'on' : '') + '">' +
              n + '</button>';
          }).join('') +

        '</div>' +

        '<div class="muted" style="margin:12px 0 6px">Ряды</div>' +

        '<div class="seg" id="plrows">' +

          [8, 12, 16].map(function (n) {
            return '<button data-act="plRows" data-arg="' + n +
              '" class="' + (n === PL.rows ? 'on' : '') + '">' +
              n + '</button>';
          }).join('') +

        '</div>' +

        '<div class="muted" style="margin:12px 0 6px">Риск</div>' +

        '<div class="seg" id="plrisk">' +

          [['low', 'Низкий'], ['mid', 'Средний'], ['high', 'Высокий']]
            .map(function (r) {
              return '<button data-act="plRisk" data-arg="' + r[0] +
                '" class="' + (r[0] === PL.risk ? 'on' : '') + '">' +
                r[1] + '</button>';
            }).join('') +

        '</div>' +

        '<div class="muted" id="pltotal" style="margin-top:12px">' +
          'Ставка за шарик: ' + fmt(S.bet) +
          ' · Всего: ' + fmt(S.bet * PL.count) +
        '</div>' +

      '</div>' +

      betBox() +

      '<button class="btn" id="pldrop" data-act="plDrop">' +
        'Бросить 1 шарик' +
      '</button>';

    plDraw(null);

    plLoad().catch(function (e) {
      toast(e.message);
    });
  },

  refresh: function () {
    var total = $('#pltotal');

    if (total) {
      total.textContent =
        'Ставка за шарик: ' + fmt(S.bet) +
        ' · Всего: ' + fmt(S.bet * PL.count);
    }
  }
};

// Количество шариков
ACTS.plCount = function (n, btn) {
  PL.count = Number(n);

  $$('#plcount button').forEach(function (b) {
    b.classList.toggle('on', b === btn);
  });

  var drop = $('#pldrop');

  if (drop) {
    drop.textContent = 'Бросить ' + PL.count +
      (PL.count === 1 ? ' шарик' :
      PL.count < 5 ? ' шарика' : ' шариков');
  }

  SCREENS.plinko.refresh();
};

// Количество рядов
ACTS.plRows = function (n, btn) {
  PL.rows = Number(n);

  $$('#plrows button').forEach(function (b) {
    b.classList.toggle('on', b === btn);
  });

  once(plLoad);
};

// Риск
ACTS.plRisk = function (r, btn) {
  PL.risk = r;

  $$('#plrisk button').forEach(function (b) {
    b.classList.toggle('on', b === btn);
  });

  once(plLoad);
};

// Запуск серии
ACTS.plDrop = function () {
  once(async function () {
    var bet = getBet();
    var count = PL.count;
    var me = SCREENS.plinko;

    var results = [];
    var paths = [];
    var totalWin = 0;
    var errorMessage = '';

    lockBet(true);

    $('#pldrop').disabled = true;
    $('#plset').classList.add('locked');

    setBanner('#res');

    PL.hit = -1;

    try {
      // Отдельный серверный запрос для каждого шарика
      for (var i = 0; i < count; i++) {
        if (CUR !== me) return;

        try {
          var j = await api('plinko_drop', {
            acct: S.acct,
            bet: bet,
            rows: PL.rows,
            risk: PL.risk
          });

          PL.mults = j.mults;
          paths.push(j.path);

          results.push({
            win: Number(j.win) || 0,
            mult: Number(j.mult) || 0,
            bucket: j.bucket
          });

          totalWin += Number(j.win) || 0;

        } catch (e) {
          errorMessage = e.message || 'Ошибка сервера';
          break;
        }
      }

      if (CUR !== me) return;

      if (!results.length) {
        throw new Error(errorMessage || 'Не удалось запустить шарики');
      }

      // Анимация всей серии
      await plAnimBatch(paths);

      if (CUR !== me) return;

      // Подсветка последнего сектора
      PL.hit = results[results.length - 1].bucket;
      plDraw(null);

      var totalBet = bet * results.length;
      var net = totalWin - totalBet;

      // Результаты каждого шарика
      var details = results.map(function (r, index) {
        var profit = r.win - bet;

        var cls = profit > 0 ? 'pos' :
          profit < 0 ? 'neg' : 'muted';

        return '<div style="display:flex;justify-content:space-between;' +
          'gap:8px;padding:7px 0;border-bottom:1px solid var(--line)">' +

          '<span>Шарик ' + (index + 1) +
          ' · x' + r.mult + '</span>' +

          '<b class="' + cls + '">' +
          (profit > 0 ? '+' : '') + fmt(profit) +
          '</b>' +

          '</div>';
      }).join('');

      var summary =
        '<div class="card" style="margin-top:10px">' +

          '<div class="muted" style="margin-bottom:8px">' +
            'Результаты шариков: ' +
            results.length + ' из ' + count +
          '</div>' +

          details +

          '<div style="display:flex;justify-content:space-between;' +
            'margin-top:12px;gap:8px">' +
            '<span class="muted">Общая ставка</span>' +
            '<b>' + fmt(totalBet) + '</b>' +
          '</div>' +

          '<div style="display:flex;justify-content:space-between;' +
            'margin-top:7px;gap:8px">' +
            '<span class="muted">Общий выигрыш</span>' +
            '<b>' + fmt(totalWin) + '</b>' +
          '</div>' +

        '</div>';

      if (net > 0) {
        setBanner(
          '#res',
          'win',
          'Итог серии: выигрыш',
          '+' + fmt(net)
        );

        gameReact('plinko', 'win');

      } else if (net === 0) {
        setBanner(
          '#res',
          'push',
          'Итог серии: возврат',
          fmt(totalWin)
        );

      } else {
        setBanner(
          '#res',
          'lose',
          'Итог серии: проигрыш',
          '−' + fmt(Math.abs(net))
        );

        gameReact('plinko', 'lose');
      }

      $('#res').innerHTML += summary;

      if (errorMessage) {
        toast(
          'Завершено ' + results.length +
          ' из ' + count + '. ' + errorMessage
        );
      }

    } finally {
      if (CUR === me) {
        lockBet(false);

        var drop = $('#pldrop');
        var settings = $('#plset');

        if (drop) drop.disabled = false;
        if (settings) settings.classList.remove('locked');
      }
    }
  });
};

ACTS.plDrop = function () {
  once(async function () {
    var bet = getBet(), me = SCREENS.plinko;

    lockBet(true);
    $('#pldrop').disabled = true;
    $('#plset').classList.add('locked');
    setBanner('#res');

    PL.hit = -1;

    var j;

    try {
      j = await api('plinko_drop', {
        acct: S.acct,
        bet: bet,
        rows: PL.rows,
        risk: PL.risk
      });
    } catch (e) {
      lockBet(false);
      $('#pldrop').disabled = false;
      $('#plset').classList.remove('locked');
      throw e;
    }

    PL.mults = j.mults;

    await plAnim(j.path);

    if (CUR !== me) return;

    PL.hit = j.bucket;
    plDraw(null);

    if (j.win > bet) {
      setBanner('#res', 'win', 'Выигрыш x' + j.mult, '+' + fmt(j.win));
      gameReact('plinko', 'win');
    } else if (j.win === bet) {
      setBanner('#res', 'push', 'Возврат ставки', fmt(j.win));
    } else {
      setBanner('#res', 'lose', 'Множитель x' + j.mult, '−' + fmt(bet - j.win));
      gameReact('plinko', 'lose');
    }

    lockBet(false);
    $('#pldrop').disabled = false;
    $('#plset').classList.remove('locked');
  });
};


/* ================= КОЛЕСО ================= */
var WH = { rot: 0 };

function wheelSVG() {
  var n = S.wheel.length, r = 140;
  var out = '<svg id="wheel" viewBox="-150 -150 300 300" role="img" aria-label="Колесо фортуны">';

  function pt(a, rad) {
    var t = a * Math.PI / 180;
    return [
      (rad * Math.sin(t)).toFixed(2),
      (-rad * Math.cos(t)).toFixed(2)
    ];
  }

  S.wheel.forEach(function (s, i) {
    var a0 = i * 360 / n;
    var a1 = (i + 1) * 360 / n;
    var p0 = pt(a0, r);
    var p1 = pt(a1, r);
    var mid = (a0 + a1) / 2;

    out += '<path d="M0 0L' + p0[0] + ' ' + p0[1] +
      'A' + r + ' ' + r + ' 0 ' +
      (a1 - a0 > 180 ? 1 : 0) + ' 1 ' +
      p1[0] + ' ' + p1[1] +
      'Z" fill="' + esc(s.color) +
      '" stroke="#0E1120" stroke-width="2"/>';

    var tp = pt(mid, r * 0.68);

    out += '<text x="' + tp[0] + '" y="' + tp[1] +
      '" transform="rotate(' + mid + ' ' + tp[0] + ' ' + tp[1] +
      ')" text-anchor="middle" dominant-baseline="middle" font-family="Space Grotesk,sans-serif" font-weight="700" font-size="19" fill="#fff">' +
      esc(s.label) + '</text>';
  });

  return out + '<circle r="16" fill="#0E1120" stroke="#F6BE42" stroke-width="3"/></svg>';
}

SCREENS.wheel = {
  title: 'Колесо',

  mount: function (el) {
    WH.rot = 0;

    el.innerHTML =
      gameMascotHTML('wheel') +
      '<div class="wheelbox"><svg class="ptr" width="26" height="30" viewBox="0 0 26 30" aria-hidden="true"><path d="M13 30L2 6a12 12 0 0 1 22 0z" fill="#F6BE42"/></svg>' +
      wheelSVG() + '</div>' +

      '<div id="res"></div>' + betBox() +
      '<button class="btn" id="whgo" data-act="whSpin">Крутить</button>';
  }
};

ACTS.whSpin = function () {
  once(async function () {
    var bet = getBet(), me = SCREENS.wheel;

    lockBet(true);
    $('#whgo').disabled = true;
    setBanner('#res');

    var j;

    try {
      j = await api('wheel_spin', {
        acct: S.acct,
        bet: bet
      });
    } catch (e) {
      lockBet(false);
      $('#whgo').disabled = false;
      throw e;
    }

    var n = S.wheel.length;
    var center = (j.idx + 0.5) * 360 / n;

    WH.rot = Math.ceil(WH.rot / 360) * 360 + 360 * 5 + (360 - center);

    $('#wheel').style.transform = 'rotate(' + WH.rot + 'deg)';

    await sleep(reduced() ? 100 : 4400);

    if (CUR !== me) return;

    if (j.win > bet) {
      setBanner('#res', 'win', 'Выигрыш x' + j.mult, '+' + fmt(j.win));
      gameReact('wheel', 'win');
    } else if (j.win === bet) {
      setBanner('#res', 'push', 'Возврат ставки', fmt(j.win));
    } else if (j.win > 0) {
      setBanner('#res', 'lose', 'Множитель x' + j.mult, '−' + fmt(bet - j.win));
      gameReact('wheel', 'lose');
    } else {
      setBanner('#res', 'lose', 'Не повезло', '−' + fmt(bet));
      gameReact('wheel', 'lose');
    }

    lockBet(false);
    $('#whgo').disabled = false;
  });
};


/* ================= СКРЕТЧ ================= */
var SC = {
  cells: [],
  mult: 0,
  win: 0,
  bet: 0,
  shown: [],
  active: false
};

function scRender() {
  var g = $('#sgrid');
  if (!g) return;

  g.innerHTML = SC.cells.map(function (v, i) {
    var shown = SC.shown[i];
    var hit = shown && SC.mult > 0 && v === SC.mult;

    return '<button class="sc ' +
      (shown ? (hit ? 'hit' : 'show') : 'cover') +
      '" data-act="scOpen" data-arg="' + i +
      '" aria-label="' + (shown ? 'Приз x' + v : 'Закрытая клетка') +
      '"' + (shown ? ' disabled' : '') + '>' +
      (shown ? 'x' + v : '·') +
      '</button>';
  }).join('');
}

function scCheckDone() {
  if (SC.shown.every(Boolean)) {
    SC.active = false;

    $('#scall').style.display = 'none';
    $('#scbet').style.display = '';
    $('#scgo').style.display = '';

    lockBet(false);

    if (SC.win > SC.bet) {
      setBanner('#res', 'win', 'Три x' + SC.mult, '+' + fmt(SC.win));
      gameReact('scratch', 'win');
    } else if (SC.win === SC.bet) {
      setBanner('#res', 'push', 'Возврат ставки', fmt(SC.win));
    } else {
      setBanner('#res', 'lose', 'Нет трёх одинаковых', '−' + fmt(SC.bet));
      gameReact('scratch', 'lose');
    }
  }
}

SCREENS.scratch = {
  title: 'Скретч',

  mount: function (el) {
    SC.active = false;

    el.innerHTML =
      gameMascotHTML('scratch') +
      '<div class="card muted">Купите карту и сотрите все клетки. Три одинаковых приза дают выигрыш с этим множителем.</div>' +

      '<div class="sgrid" id="sgrid"></div>' +
      '<div id="res"></div>' +

      '<button class="btn ghost" id="scall" data-act="scAll" style="display:none">Стереть всё</button>' +

      '<div id="scbet">' + betBox() + '</div>' +
      '<button class="btn" id="scgo" data-act="scBuy">Купить карту</button>';

    SC.cells = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    SC.shown = SC.cells.map(function () {
      return true;
    });
    SC.mult = 0;

    var g = $('#sgrid');

    g.innerHTML = SC.cells.map(function () {
      return '<div class="sc cover" aria-hidden="true">·</div>';
    }).join('');
  }
};

ACTS.scBuy = function () {
  once(async function () {
    var bet = getBet();

    var j = await api('scratch_buy', {
      acct: S.acct,
      bet: bet
    });

    SC.cells = j.cells;
    SC.mult = j.mult;
    SC.win = j.win;
    SC.bet = bet;

    SC.shown = j.cells.map(function () {
      return false;
    });

    SC.active = true;

    setBanner('#res');
    lockBet(true);

    $('#scall').style.display = '';
    $('#scbet').style.display = 'none';
    $('#scgo').style.display = 'none';

    scRender();
  });
};

ACTS.scOpen = function (i) {
  if (!SC.active) return;

  SC.shown[Number(i)] = true;

  scRender();
  scCheckDone();
};

ACTS.scAll = function () {
  if (!SC.active) return;

  SC.shown = SC.shown.map(function () {
    return true;
  });

  scRender();
  scCheckDone();
};
