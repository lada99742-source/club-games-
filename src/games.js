// Игры: Слоты, Ракета, Блэкджек, Мины, Plinko, Колесо, Скретч.
// Результат выбирается на сервере; шансы и множители редактируются в листах таблицы.
import { num, rnd, randInt } from './util.js';
import { sessGet } from './db.js';
import { checkAcct, checkBet, debit, credit, bal, finishRound, sessSet, sessDel, abandon } from './wallet.js';

// ---------- математика ----------
export function crashPoint(rtp, u, max) {
  const x = rtp / Math.max(1 - u, 1e-12);
  let c = Math.floor(x * 100) / 100;
  if (c < 1) c = 1;
  if (c > max) c = max;
  return c;
}
export const rocketMult = (speed, sec) => Math.exp(speed * Math.max(0, sec));
export function minesMult(k, m, rtp, total = 25) {
  let mult = rtp;

  for (let i = 0; i < k; i++) {
    mult *= (total - i) / (total - m - i);
  }

  return Math.floor(mult * 100) / 100;
}
function binom(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
export function plinkoTable(rows, risk, rtp) {
  const p = { low: 1.6, mid: 2.8, high: 4.5 }[risk] || 2.8;
  let floor = { low: 0.45, mid: 0.15, high: 0.0 }[risk];
  if (floor === undefined) floor = 0.15;
  const probs = [], base = []; let sum = 0;
  for (let i = 0; i <= rows; i++) {
    probs.push(binom(rows, i) / Math.pow(2, rows));
    const d = Math.abs(2 * i - rows) / rows;
    base.push(floor + Math.pow(d, p));
    sum += probs[i] * base[i];
  }
  const k = (rtp / 100) / sum;
  return { mults: base.map((b) => Math.round(b * k * 100) / 100), probs };
}
const bjCard = () => 1 + Math.floor(rnd() * 13);
const bjVal = (r) => (r > 10 ? 10 : r);
export function bjTotal(hand) {
  let t = 0, a = 0;
  hand.forEach((r) => { t += bjVal(r); if (r === 1) a++; });
  let soft = false;
  if (a > 0 && t + 10 <= 21) { t += 10; soft = true; }
  return { total: t, soft };
}
const bjIsBJ = (h) => h.length === 2 && bjTotal(h).total === 21;
function pickWeighted(w) {
  let sum = 0, i;
  for (i = 0; i < w.length; i++) sum += w[i];
  const r = rnd() * sum; let acc = 0;
  for (i = 0; i < w.length; i++) { acc += w[i]; if (r < acc) return i; }
  return w.length - 1;
}


// ---------- НОВЫЕ СЛОТЫ 5x3 ----------

const SLOT_LINES = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2],
  [2, 2, 1, 0, 0],
  [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1],
  [0, 1, 1, 1, 0]
];

// Пакеты: каждый содержит 10 бесплатных вращений.
const SLOT_FREE_PACKS = {
  bronze:   { name: 'Bronze',   price: 100,  spins: 10 },
  silver:   { name: 'Silver',   price: 250,  spins: 10 },
  gold:     { name: 'Gold',     price: 400,  spins: 10 },
  platinum: { name: 'Platinum', price: 700,  spins: 10 },
  diamond:  { name: 'Diamond',  price: 1000, spins: 10 }
};

function slotSessionKey(acct) {
  return 'slots_free_' + acct;
}

function slotPick(rows) {
  const total = rows.reduce(
    (s, x) => s + Math.max(0, num(x.chance)),
    0
  );

  if (total <= 0) return rows[randInt(rows.length)];

  let r = rnd() * total;

  for (const x of rows) {
    r -= Math.max(0, num(x.chance));
    if (r < 0) return x;
  }

  return rows[rows.length - 1];
}

function slotType(s) {
  return String(s.type || 'normal').toLowerCase().trim();
}

function slotSymbolMatch(a, b) {
  if (!a || !b) return false;

  return (
    a.code === b.code ||
    slotType(a) === 'wild' ||
    slotType(b) === 'wild'
  );
}

function slotLineResult(grid, lineIndex, slots, betLine) {
  const path = SLOT_LINES[lineIndex];

  const symbols = path.map((row, col) => {
    return slots.find(s => s.code === grid[row][col]) || null;
  });

  if (!symbols.length || !symbols[0]) return null;

  // Scatter не участвует в обычной линии
  if (slotType(symbols[0]) === 'scatter') return null;

  // Ищем обычный символ, который будут заменять Wild
  const base = symbols.find(s =>
    s &&
    slotType(s) !== 'wild' &&
    slotType(s) !== 'scatter'
  );

  // Линия только из Wild без обычного символа не оплачивается
  if (!base) return null;

  let count = 0;
  const positions = [];
  const winningSymbols = [];

  // Считаем совпадения слева направо
  for (let col = 0; col < symbols.length; col++) {
    const s = symbols[col];

    if (!s || slotType(s) === 'scatter') break;

    if (s.code !== base.code && slotType(s) !== 'wild') {
      break;
    }

    count++;
    winningSymbols.push(s);

    positions.push({
      r: path[col],
      c: col
    });
  }

  if (count < 3) return null;

  // Базовая выплата символа
  let baseMult = Number(base.mult) || 0;

  if (count >= 5) {
    baseMult = Number(base.mult5) || baseMult;
  } else if (count === 4) {
    baseMult = Number(base.mult4) || baseMult;
  }

  if (baseMult <= 0) return null;

  // Складываем множители Wild
  let wildTotal = 0;

  for (const s of winningSymbols) {
    if (slotType(s) !== 'wild') continue;

    const wm = Number(s.wildMult) || 0;

    if (wm > 1) {
      wildTotal += wm;
    }
  }

  // Если множительных Wild нет — обычная выплата
  const wildMultiplier = wildTotal > 0
    ? Math.min(100, wildTotal)
    : 1;

  const finalMult = baseMult * wildMultiplier;
  const amount = Math.floor(betLine * finalMult);

  return {
    line: lineIndex + 1,
    symbol: base.code,
    count,
    mult: finalMult,
    baseMult,
    wildMultiplier,
    amount,
    positions
  };
}
// ---------- ПОКУПКА FREE SPINS ----------

export async function Slots_buy(R, p, b) {
  const acct = checkAcct(b.acct);
  const packId = String(b.pack || '').toLowerCase().trim();
  const pack = SLOT_FREE_PACKS[packId];

  if (!pack) {
    throw new Error('Неизвестный пакет Free Spins');
  }

  // Ставка и количество линий сохраняются для будущих вращений.
  const bet = checkBet(R, b.bet, acct);
  const lines = Math.max(
    1,
    Math.min(10, Math.floor(Number(b.lines) || 10))
  );

  const uid = String(p.v.uid);
  const key = slotSessionKey(acct);

  let saved = await sessGet(R.env, uid, key);

  // Перенос старой общей сессии slots_free,
  // если она относится к выбранному счёту.
  if (!saved) {
    const legacy = await sessGet(R.env, uid, 'slots_free');

    if (legacy && legacy.acct === acct && Number(legacy.remaining) > 0) {
      saved = legacy;
      sessDel(R, p, 'slots_free');
    }
  }

  // Списание стоимости пакета с выбранного счёта.
  debit(R, p, acct, pack.price, 'slots');

  // Добавляем купленные вращения к оставшимся.
  const remaining =
    Math.max(0, Number(saved?.remaining) || 0) + pack.spins;

  const session = {
    acct,
    bet: saved && Number(saved.bet) > 0 ? Number(saved.bet) : bet,
    lines: saved
      ? Math.max(1, Math.min(10, Math.floor(Number(saved.lines) || lines)))
      : lines,
    remaining
  };

  sessSet(R, p, key, session);

  return {
    ok: true,
    pack: packId,
    packName: pack.name,
    price: pack.price,
    spins: pack.spins,
    remaining,
    acct,
    bet: session.bet,
    lines: session.lines
  };
}


// ---------- СОСТОЯНИЕ FREE SPINS ----------

export async function Slots_state(R, p, b) {
  const acct = checkAcct(b.acct);
  const uid = String(p.v.uid);
  const key = slotSessionKey(acct);

  const saved = await sessGet(R.env, uid, key);

  return {
    acct,
    freeSpins: saved
      ? Math.max(0, Number(saved.remaining) || 0)
      : 0
  };
}

// ---------- ВРАЩЕНИЕ СЛОТА ----------

export async function Slots_spin(R, p, b) {
  const uid = String(p.v.uid);
  const requestedAcct = checkAcct(b.acct);
  const key = slotSessionKey(requestedAcct);

  let saved = await sessGet(R.env, uid, key);

  // Поддержка старой общей сессии после обновления версии.
  if (!saved) {
    const legacy = await sessGet(R.env, uid, 'slots_free');

    if (
      legacy &&
      legacy.acct === requestedAcct &&
      Number(legacy.remaining) > 0
    ) {
      saved = legacy;
      sessDel(R, p, 'slots_free');
    }
  }

  const freeMode = !!(saved && Number(saved.remaining) > 0);

  const acct = freeMode
    ? checkAcct(saved.acct)
    : requestedAcct;

  const bet = freeMode
    ? Number(saved.bet)
    : checkBet(R, b.bet, acct);

  const lines = freeMode
    ? Math.max(1, Math.min(10, Math.floor(Number(saved.lines) || 1)))
    : Math.max(1, Math.min(10, Math.floor(Number(b.lines) || 10)));

  const slots = R.C.slots;

  if (!slots || slots.length < 3) {
    throw new Error('В листе «Слоты» должно быть минимум 3 символа');
  }

  if (!(bet > 0)) {
    throw new Error('Не удалось определить ставку для Free Spins');
  }

  if (!freeMode) {
    debit(R, p, acct, bet, 'slots');
  }

  const betLine = bet / lines;

  // Генерация поля: 3 ряда × 5 барабанов.
  const grid = [];

  for (let row = 0; row < 3; row++) {
    const current = [];

    for (let col = 0; col < 5; col++) {
      const symbol = slotPick(slots);
      current.push(slots.indexOf(symbol));
    }

    grid.push(current);
  }

  // Подсчёт активных выигрышных линий.
  const wins = [];

  for (let i = 0; i < lines; i++) {
    const result = slotLineResult(grid, i, slots, betLine);
    if (result) wins.push(result);
  }

  let win = wins.reduce((sum, x) => sum + x.amount, 0);

  // Подсчёт Scatter по всему игровому полю.
  let scatters = 0;

  grid.forEach(row => {
    row.forEach(index => {
      if (slotType(slots[index]) === 'scatter') scatters++;
    });
  });

  // Награда за Scatter.
  const wins = [];

  for (let i = 0; i < lines; i++) {
    const result = slotLineResult(grid, i, slots, betLine);
    if (result) wins.push(result);
  }

  let win = wins.reduce((sum, x) => sum + x.amount, 0);

  // Подсчёт Scatter по всему игровому полю.
  let scatters = 0;

  grid.forEach(row => {
    row.forEach(index => {
      if (slotType(slots[index]) === 'scatter') scatters++;
    });
  });

  // Подсчёт Scatter по всему игровому полю.
  let scatters = 0;

  grid.forEach(row => {
    row.forEach(index => {
      if (slotType(slots[index]) === 'scatter') scatters++;
    });
  });

  
  // Списываем использованный Free Spin и добавляем новые,
  // если выпали Scatter.
  const previous = freeMode
    ? Math.max(0, Number(saved.remaining) - 1)
    : 0;

  const remaining = previous + awarded;

  if (remaining > 0) {
    sessSet(R, p, key, {
      acct,
      bet,
      lines,
      remaining
    });
  } else {
    sessDel(R, p, key);
  }

  // Выигрыш всегда зачисляется на тот же счёт,
  // с которого была сделана ставка или куплены Free Spins.
  credit(R, p, acct, win, 'slots');

  // Бесплатное вращение записывается в статистику с нулевой ставкой.
  // Покупка пакета отдельным игровым раундом не считается.
  finishRound(
    R,
    p,
    acct,
    'slots',
    freeMode ? 0 : bet,
    win
  );

  return {
    grid,
    wins,
    win,
    bet,
    lines,
    betLine,
    mult: bet > 0 ? Math.floor(win / bet * 100) / 100 : 0,
    freeMode,
    freeSpins: remaining,
    awarded,
    scatters
  };
}

// ---------- Колесо ----------
export function Wheel_spin(R, p, b) {
  const acct = checkAcct(b.acct), bet = checkBet(R, b.bet, acct), rows = R.C.wheel;
  if (rows.length < 2) throw new Error('В листе «Колесо» должно быть минимум 2 сектора');
  debit(R, p, acct, bet, 'wheel');
  const idx = pickWeighted(rows.map((r) => r.weight));
  const win = Math.floor(bet * rows[idx].mult);
  credit(R, p, acct, win, 'wheel');
  finishRound(R, p, acct, 'wheel', bet, win);
  return { idx, mult: rows[idx].mult, win };
}
// ---------- Скретч ----------
export function Scratch_buy(R, p, b) {
  const acct = checkAcct(b.acct), bet = checkBet(R, b.bet, acct), rows = R.C.scratch;
  if (rows.length < 5) throw new Error('В листе «Скретч» должно быть минимум 5 призов');
  debit(R, p, acct, bet, 'scratch');
  const r = rnd() * 100; let acc = 0, hit = -1;
  for (let i = 0; i < rows.length; i++) { acc += rows[i].chance; if (r < acc) { hit = i; break; } }
  const pool = rows.map((x) => x.mult), uniq = pool.filter((v, k) => pool.indexOf(v) === k);
  const winMult = hit >= 0 ? rows[hit].mult : 0, counts = {}, cells = [];
  uniq.forEach((v) => { counts[v] = 0; });
  if (winMult) { for (let k = 0; k < 3; k++) cells.push(winMult); counts[winMult] = 3; }
  while (cells.length < 9) {
    const opts = uniq.filter((v) => v !== winMult && counts[v] < 2);
    const v = opts.length ? opts[randInt(opts.length)] : uniq[randInt(uniq.length)];
    counts[v]++; cells.push(v);
  }
  for (let k = cells.length - 1; k > 0; k--) { const j = randInt(k + 1), t = cells[k]; cells[k] = cells[j]; cells[j] = t; }
  const win = Math.floor(bet * winMult);
  credit(R, p, acct, win, 'scratch');
  finishRound(R, p, acct, 'scratch', bet, win);
  return { cells, mult: winMult, win };
}
// ---------- Plinko ----------
function plinkoParams(R, b) {
  let rows = Math.floor(Number(b.rows));
  if (![8, 12, 16].includes(rows)) rows = 12;
  const risk = ['low', 'mid', 'high'].includes(b.risk) ? b.risk : 'mid';
  return { rows, risk, rtp: num(R.C.settings.plinko_rtp, 96) };
}
export function Plinko_table(R, p, b) {
  const q = plinkoParams(R, b);
  return { rows: q.rows, risk: q.risk, mults: plinkoTable(q.rows, q.risk, q.rtp).mults };
}
export function Plinko_drop(R, p, b) {
  const acct = checkAcct(b.acct), bet = checkBet(R, b.bet, acct), q = plinkoParams(R, b);
  const t = plinkoTable(q.rows, q.risk, q.rtp);
  debit(R, p, acct, bet, 'plinko');
  const path = []; let bucket = 0;
  for (let i = 0; i < q.rows; i++) { const d = rnd() < 0.5 ? 0 : 1; path.push(d); bucket += d; }
  const mult = t.mults[bucket], win = Math.floor(bet * mult);
  credit(R, p, acct, win, 'plinko');
  finishRound(R, p, acct, 'plinko', bet, win);
  return { path, bucket, mult, win, mults: t.mults };
}

// ---------- Ракета ----------
export function rocketCfg(C) {
  const s = C.settings;
  return { rtp: num(s.rocket_rtp, 96) / 100, speed: num(s.rocket_speed, 0.15), grace: num(s.rocket_grace, 1.2), max: num(s.rocket_max, 1000) };
}
const rocketPos = (d, c) => { const el = (Date.now() - d.t0) / 1000 - c.grace; return { el: Math.max(0, el), m: rocketMult(c.speed, el) }; };
export async function Rocket_start(R, p, b) {
  const acct = checkAcct(b.acct), bet = checkBet(R, b.bet, acct), c = rocketCfg(R.C), uid = String(p.v.uid);
  await abandon(R, p, acct, 'rocket');
  if (bal(p, acct) < bet) throw new Error('Недостаточно фишек');
  const crash = crashPoint(c.rtp, rnd(), c.max);
  debit(R, p, acct, bet, 'rocket');
  const auto = Math.floor(Number(b.auto) * 100) / 100;
  if (auto >= 1.01) {
    const win = crash >= auto ? Math.floor(bet * auto) : 0;
    credit(R, p, acct, win, 'rocket');
    finishRound(R, p, acct, 'rocket', bet, win);
    return { mode: 'auto', auto, crash, win, speed: c.speed };
  }
  const t0 = Date.now();
  sessSet(R, p, 'rocket', { acct, bet, crash, t0 });
  return { mode: 'manual', speed: c.speed, bet, t0, grace: c.grace, now: t0 };
}
export async function Rocket_poll(R, p) {
  const uid = String(p.v.uid), c = rocketCfg(R.C), d = await sessGet(R.env, uid, 'rocket');
  if (!d) return { state: 'none' };
  const pos = rocketPos(d, c);
  if (pos.m >= d.crash) {
    finishRound(R, p, d.acct, 'rocket', d.bet, 0);
    sessDel(R, p, 'rocket');
    return { state: 'crashed', crash: d.crash };
  }
  return { state: 'flying', el: pos.el, m: Math.floor(pos.m * 100) / 100, bet: d.bet, acct: d.acct, speed: c.speed };
}
// Быстрый опрос: только читает раунд, ничего не пишет. Взорвавшийся раунд закроется при следующем действии игрока.
export async function Rocket_pollFast(env, C, uid) {
  const c = rocketCfg(C), d = await sessGet(env, uid, 'rocket');
  if (!d) return { ok: true, state: 'none' };
  const pos = rocketPos(d, c);
  if (pos.m >= d.crash) return { ok: true, state: 'crashed', crash: d.crash };
  return { ok: true, state: 'flying', el: pos.el, m: Math.floor(pos.m * 100) / 100, bet: d.bet, speed: c.speed };
}
export async function Rocket_cashout(R, p) {
  const uid = String(p.v.uid), c = rocketCfg(R.C), d = await sessGet(R.env, uid, 'rocket');
  if (!d) return { state: 'none' };
  const pos = rocketPos(d, c);
  sessDel(R, p, 'rocket'); p.dirty = true;
  if (pos.m >= d.crash) {
    finishRound(R, p, d.acct, 'rocket', d.bet, 0);
    return { state: 'crashed', crash: d.crash, win: 0 };
  }
  const m = Math.max(1, Math.floor(pos.m * 100) / 100), win = Math.floor(d.bet * m);
  credit(R, p, d.acct, win, 'rocket');
  finishRound(R, p, d.acct, 'rocket', d.bet, win);
  return { state: 'cashed', m, win, crash: d.crash };
}

// ---------- Блэкджек ----------

// ---------- Блэкджек с Split ----------

function bjView(d, done) {
  const active = d.hands[d.active] || d.hands[0];
  const pt = bjTotal(active.cards);

  const hands = d.hands.map((h) => {
    const t = bjTotal(h.cards);
    return {
      cards: h.cards,
      total: t.total,
      soft: t.soft,
      bet: h.bet,
      done: !!h.done,
      bust: !!h.bust,
      result: h.result || null
    };
  });

  const v = {
    player: active.cards,
    pv: pt.total,
    psoft: pt.soft,
    hands,
    activeHand: d.active,
    split: !!d.split,
    bet: d.bet,
    currentBet: active.bet,
    splitBet: d.baseBet,
    acct: d.acct,
    state: d.state
  };

  if (done) {
    v.dealer = d.dealer;
    v.dv = bjTotal(d.dealer).total;
  } else {
    v.dealer = [d.dealer[0]];
    v.hidden = true;
    v.dv = bjVal(d.dealer[0]) === 1 ? 11 : bjVal(d.dealer[0]);
  }

  v.canDouble = !done && !active.done && active.cards.length === 2;
  v.canSplit =
    !done &&
    !d.split &&
    d.hands.length === 1 &&
    !active.done &&
    active.cards.length === 2 &&
    bjVal(active.cards[0]) === bjVal(active.cards[1]);

  return v;
}

function bjFinish(R, p, d, result) {
  const h = d.hands[0];
  let win = 0;

  if (result === 'win') win = h.bet * 2;
  else if (result === 'push') win = h.bet;
  else if (result === 'bj') {
    win = h.bet + Math.floor(h.bet * num(R.C.settings.bj_pay, 1.3));
  }

  h.result = result;
  h.done = true;

  credit(R, p, d.acct, win, 'blackjack');
  finishRound(R, p, d.acct, 'blackjack', d.bet, win);
  sessDel(R, p, 'blackjack');

  d.state = result;

  const v = bjView(d, true);
  v.win = win;
  v.result = result;
  return v;
}

const bjDealerPlay = (d) => {
  while (bjTotal(d.dealer).total < 17) {
    d.dealer.push(bjCard());
  }
};

function bjCompare(d, hand) {
  const pt = bjTotal(hand.cards).total;
  const dt = bjTotal(d.dealer).total;

  if (hand.bust || pt > 21) return 'lose';
  if (dt > 21 || pt > dt) return 'win';
  return pt === dt ? 'push' : 'lose';
}

async function bjFinishHands(R, p, d) {
  bjDealerPlay(d);

  let totalWin = 0;

  d.hands.forEach((h) => {
    const result = bjCompare(d, h);
    h.result = result;
    h.done = true;

    if (result === 'win') totalWin += h.bet * 2;
    else if (result === 'push') totalWin += h.bet;
  });

  credit(R, p, d.acct, totalWin, 'blackjack');
  finishRound(R, p, d.acct, 'blackjack', d.bet, totalWin);
  sessDel(R, p, 'blackjack');

  d.state = 'done';

  const v = bjView(d, true);
  v.win = totalWin;
  v.result = totalWin > d.bet ? 'win' : totalWin === d.bet ? 'push' : 'lose';

  return v;
}

async function bjAdvance(R, p, d) {
  const next = d.hands.findIndex((h, i) => i > d.active && !h.done);

  if (next !== -1) {
    d.active = next;
    sessSet(R, p, 'blackjack', d);
    return bjView(d, false);
  }

  return bjFinishHands(R, p, d);
}

async function bjLoad(R, p) {
  const d = await sessGet(R.env, String(p.v.uid), 'blackjack');

  if (!d || d.state !== 'play') {
    throw new Error('Раунд не найден');
  }

  return d;
}

export async function Bj_start(R, p, b) {
  const acct = checkAcct(b.acct);
  const bet = checkBet(R, b.bet, acct);

  await abandon(R, p, acct, 'blackjack');
  debit(R, p, acct, bet, 'blackjack');

  const d = {
    acct,
    bet,
    baseBet: bet,
    player: [],
    hands: [
      {
        cards: [bjCard(), bjCard()],
        bet,
        done: false,
        bust: false,
        result: null
      }
    ],
    active: 0,
    dealer: [bjCard(), bjCard()],
    split: false,
    state: 'play'
  };

  const pbj = bjIsBJ(d.hands[0].cards);
  const dbj = bjIsBJ(d.dealer);
  const up = bjVal(d.dealer[0]);

  if ((up === 10 || d.dealer[0] === 1) && dbj) {
    return bjFinish(R, p, d, pbj ? 'push' : 'lose');
  }

  if (pbj) {
    return bjFinish(R, p, d, 'bj');
  }

  sessSet(R, p, 'blackjack', d);
  return bjView(d, false);
}

export async function Bj_split(R, p) {
  const d = await bjLoad(R, p);

  if (d.split || d.hands.length !== 1) {
    throw new Error('Разделить карты можно только один раз');
  }

  const h = d.hands[0];

  if (
    h.cards.length !== 2 ||
    bjVal(h.cards[0]) !== bjVal(h.cards[1])
  ) {
    throw new Error('Эти карты нельзя разделить');
  }

  const splitBet = d.baseBet;

  debit(R, p, d.acct, splitBet, 'blackjack');
  d.bet += splitBet;

  const c1 = h.cards[0];
  const c2 = h.cards[1];
  const splitAces = c1 === 1 && c2 === 1;

  d.hands = [
    {
      cards: [c1, bjCard()],
      bet: splitBet,
      done: false,
      bust: false,
      result: null
    },
    {
      cards: [c2, bjCard()],
      bet: splitBet,
      done: false,
      bust: false,
      result: null
    }
  ];

  d.split = true;
  d.splitAces = splitAces;
  d.active = 0;

  // После разделения тузов каждая рука получает
  // только одну карту и автоматически останавливается.
  if (splitAces) {
    d.hands.forEach((hand) => {
      hand.done = true;
    });

    return bjFinishHands(R, p, d);
  }

  // 21 после Split не считается натуральным блэкджеком.
  d.hands.forEach((hand) => {
    if (bjTotal(hand.cards).total === 21) {
      hand.done = true;
    }
  });

  if (d.hands[0].done) {
    d.active = 1;

    if (d.hands[1].done) {
      return bjFinishHands(R, p, d);
    }
  }

  sessSet(R, p, 'blackjack', d);
  return bjView(d, false);
}

export async function Bj_hit(R, p) {
  const d = await bjLoad(R, p);
  const h = d.hands[d.active];

  if (!h || h.done) throw new Error('Эта рука уже завершена');

  h.cards.push(bjCard());

  const total = bjTotal(h.cards).total;

  if (total > 21) {
    h.bust = true;
    h.done = true;
    return bjAdvance(R, p, d);
  }

  if (total === 21) {
    h.done = true;
    return bjAdvance(R, p, d);
  }

  sessSet(R, p, 'blackjack', d);
  return bjView(d, false);
}

export async function Bj_stand(R, p) {
  const d = await bjLoad(R, p);
  const h = d.hands[d.active];

  if (!h || h.done) throw new Error('Эта рука уже завершена');

  h.done = true;
  return bjAdvance(R, p, d);
}

export async function Bj_double(R, p) {
  const d = await bjLoad(R, p);
  const h = d.hands[d.active];

  if (!h || h.done || h.cards.length !== 2) {
    throw new Error('Удвоить можно только на первых двух картах');
  }

  debit(R, p, d.acct, h.bet, 'blackjack');

  h.bet *= 2;
  d.bet += h.bet / 2;

  h.cards.push(bjCard());
  h.done = true;

  if (bjTotal(h.cards).total > 21) {
    h.bust = true;
  }

  return bjAdvance(R, p, d);
}

export async function Bj_state(R, p) {
  const d = await sessGet(R.env, String(p.v.uid), 'blackjack');

  return d && d.state === 'play'
    ? bjView(d, false)
    : { none: true };
}

// ---------- Мины ----------

const minesRtp = (R) => num(R.C.settings.mines_rtp, 96) / 100;

function minesTotal(d) {
  const size = [2, 3, 4, 5].includes(Number(d.size))
    ? Number(d.size)
    : 5;

  return size * size;
}

function minesView(R, d, done) {
  const k = d.opened.length;
  const total = minesTotal(d);
  const size = Math.sqrt(total);
  const rtp = minesRtp(R);

  const v = {
    acct: d.acct,
    bet: d.bet,
    m: d.m,
    size: size,
    total: total,
    opened: d.opened,
    state: d.state,

    mult: k
      ? minesMult(k, d.m, rtp, total)
      : 1,

    next: k < total - d.m
      ? minesMult(k + 1, d.m, rtp, total)
      : null
  };

  if (done) {
    v.mines = d.mines;
  }

  return v;
}

async function minesLoad(R, p) {
  const d = await sessGet(
    R.env,
    String(p.v.uid),
    'mines'
  );

  if (!d || d.state !== 'play') {
    throw new Error('Раунд не найден');
  }

  return d;
}

function minesFinish(R, p, d, state, win) {
  credit(R, p, d.acct, win, 'mines');

  finishRound(
    R,
    p,
    d.acct,
    'mines',
    d.bet,
    win
  );

  sessDel(R, p, 'mines');

  d.state = state;

  const v = minesView(R, d, true);
  v.win = win;

  return v;
}

export async function Mines_start(R, p, b) {
  const acct = checkAcct(b.acct);
  const bet = checkBet(R, b.bet, acct);

  const size = Number(b.size);
  const m = Math.floor(Number(b.mines));

  if (![2, 3, 4, 5].includes(size)) {
    throw new Error('Неверный размер поля');
  }

  const total = size * size;

  if (!(m >= 1 && m < total)) {
    throw new Error('Неверное количество мин');
  }

  await abandon(R, p, acct, 'mines');

  debit(R, p, acct, bet, 'mines');

  const cells = [];

  for (let i = 0; i < total; i++) {
    cells.push(i);
  }

  for (let i = total - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const t = cells[i];

    cells[i] = cells[j];
    cells[j] = t;
  }

  const d = {
    acct,
    bet,
    m,
    size,
    mines: cells.slice(0, m),
    opened: [],
    state: 'play'
  };

  sessSet(R, p, 'mines', d);

  return minesView(R, d, false);
}

export async function Mines_open(R, p, b) {
  const d = await minesLoad(R, p);
  const total = minesTotal(d);
  const i = Math.floor(Number(b.i));

  if (
    !(i >= 0 && i < total) ||
    d.opened.includes(i)
  ) {
    throw new Error('Клетка уже открыта');
  }

  if (d.mines.includes(i)) {
    const v = minesFinish(R, p, d, 'boom', 0);
    v.hit = i;
    return v;
  }

  d.opened.push(i);

  if (d.opened.length === total - d.m) {
    return minesFinish(
      R,
      p,
      d,
      'cashed',
      Math.floor(
        d.bet * minesMult(
          d.opened.length,
          d.m,
          minesRtp(R),
          total
        )
      )
    );
  }

  sessSet(R, p, 'mines', d);

  return minesView(R, d, false);
}

export async function Mines_cash(R, p) {
  const d = await minesLoad(R, p);
  const total = minesTotal(d);

  if (!d.opened.length) {
    throw new Error('Откройте хотя бы одну клетку');
  }

  return minesFinish(
    R,
    p,
    d,
    'cashed',
    Math.floor(
      d.bet * minesMult(
        d.opened.length,
        d.m,
        minesRtp(R),
        total
      )
    )
  );
}

export async function Mines_state(R, p) {
  const d = await sessGet(
    R.env,
    String(p.v.uid),
    'mines'
  );

  return d
    ? minesView(R, d, false)
    : { none: true };
}
