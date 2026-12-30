// Покер (техасский холдем) на демо-фишках. Всё решает сервер: колода, боты, деньги, таймер, прогресс.
// Браузер получает только то, что игрок вправе видеть (см. publicGame).
import { bal, setBal } from './wallet.js';

const GAME = 'poker';
const PROFILE_KEY = (uid) => 'poker_profile:' + uid;
const TURN_SECONDS = 20;
const TURN_GRACE_MS = 4000;   // запас на задержку связи
const FRAME_MS = 1500;        // сколько приложение показывает один ход бота
const HANDS_KEPT = 10;

const STAKES = [
  { sb: 10, bb: 20, min: 400, max: 20000 },
  { sb: 25, bb: 50, min: 1000, max: 50000 },
  { sb: 50, bb: 100, min: 2000, max: 100000 },
  { sb: 100, bb: 200, min: 4000, max: 200000 }
];

const BOTS = {
  rocket: { aggr: .8, bluff: .32, loose: .7 },
  wheel: { aggr: .5, bluff: .18, loose: .45 },
  slots: { aggr: .75, bluff: .22, loose: .6 },
  mines: { aggr: .3, bluff: .05, loose: .2 },
  plinko: { aggr: .6, bluff: .2, loose: .5 },
  scratch: { aggr: .55, bluff: .25, loose: .65 },
  blackjack: { aggr: .5, bluff: .16, loose: .4 }
};

// Порядок должен совпадать с BOSSES в js/poker.js: приложение присылает номер в этом списке.
const BOSSES = [
  { lvl: 25, id: 'mines', stack: 3000, prize: 1000, aggr: .55, bluff: .1, loose: .4 },
  { lvl: 50, id: 'wheel', stack: 4000, prize: 2000, aggr: .65, bluff: .25, loose: .55 },
  { lvl: 75, id: 'slots', stack: 5000, prize: 3500, aggr: .9, bluff: .35, loose: .7 },
  { lvl: 100, id: 'rocket', stack: 8000, prize: 7000, aggr: .85, bluff: .4, loose: .75 }
];

// Оформление. Цены и уровни те же, что в js/poker.js.
const BACKS = { red: 0, blue: 500, green: 1200, violet: 2500, black: 5000 };
const TABLES = { green: 0, bar: 1500, castle: 4000 };
const LVL_BACKS = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['l' + (5 + i * 10), 5 + i * 10]));
const LVL_TABLES = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['t' + (i + 1) * 10, (i + 1) * 10]));
const FRAME_LVL = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const TITLE_LVL = [1, 10, 20, 35, 50, 75, 100];

// Достижения: id и условия те же, что в js/poker.js.
const ACH = [
  ['first', (s) => s.wins >= 1],
  ['w25', (s) => s.wins >= 25],
  ['w100', (s) => s.wins >= 100],
  ['h100', (s) => s.played >= 100],
  ['catch', (s) => s.caught >= 1],
  ['catch10', (s) => s.caught >= 10],
  ['trash', (s) => s.trash >= 1],
  ['steal', (s) => s.steals >= 1],
  ['flush', (s) => s.best >= 5],
  ['boat', (s) => s.best >= 6],
  ['big', (s) => s.biggest >= 3000],
  ['boss', (s) => s.bosses >= 1]
];

const DEFAULT_PROFILE = {
  v: 2, xp: 0, lvl: 1, back: 'red', table: 'green', frame: 0, title: 0, avatar: 'blackjack',
  owned: [],
  stats: { played: 0, wins: 0, caught: 0, trash: 0, steals: 0, best: 0, biggest: 0, bosses: 0, folds: 0 },
  ach: [], beaten: [], dossier: {}, hands: []
};

const clone = (x) => JSON.parse(JSON.stringify(x));
const rand = (n) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
};
const chance = () => rand(1000000) / 1000000;
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ================= ХРАНЕНИЕ ================= */

async function loadProfile(R, uid) {
  const row = await R.env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(PROFILE_KEY(uid)).first();
  const base = clone(DEFAULT_PROFILE);
  let saved = null;
  try { saved = row ? JSON.parse(row.v) : null; } catch { saved = null; }
  const profile = { ...base, ...(saved || {}) };
  profile.stats = { ...base.stats, ...(saved && saved.stats) };
  // Старые профили считали «green» купленной рубашкой из-за одноимённого стартового стола.
  if (saved && !saved.v) profile.owned = profile.owned.filter((x) => x !== 'green' && x !== 'red');
  profile.v = 2;
  return { profile, raw: row ? row.v : null };
}

async function loadTable(R, uid) {
  const row = await R.env.DB.prepare('SELECT data FROM sessions WHERE key=?').bind(uid + ':' + GAME).first();
  if (!row) return null;
  try { return { s: JSON.parse(row.data), raw: row.data }; } catch { return null; }
}

// Записи проходят только если с момента чтения ничего не изменилось (см. Tx.cas в db.js).
const saveProfile = (R, uid, pr) => R.tx.kvCas(PROFILE_KEY(uid), pr.raw, JSON.stringify(pr.profile));
const saveTable = (R, uid, raw, s) => {
  if (s) delete s.players; // единственный список игроков — s.g.players
  R.tx.sessCas(uid, GAME, raw, s === null ? null : JSON.stringify(s));
};

/* ================= КАРТЫ ================= */

function deckNew() {
  const d = [];
  for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) d.push({ r, s });
  return shuffle(d);
}

function straightHigh(ranks) {
  const a = [...new Set(ranks)].sort((x, y) => y - x);
  if (a.includes(14)) a.push(1);
  for (let i = 0; i <= a.length - 5; i++) if (a[i] - a[i + 4] === 4) return a[i];
  return 0;
}

function scoreFive(cards) {
  const ranks = cards.map((c) => c.r).sort((a, b) => b - a);
  const n = {};
  for (const r of ranks) n[r] = (n[r] || 0) + 1;
  const g = Object.keys(n).map(Number).sort((a, b) => n[b] - n[a] || b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const straight = straightHigh(ranks);
  let cat, k;
  if (flush && straight) { cat = 8; k = [straight]; }
  else if (n[g[0]] === 4) { cat = 7; k = g; }
  else if (n[g[0]] === 3 && n[g[1]] >= 2) { cat = 6; k = g; }
  else if (flush) { cat = 5; k = ranks; }
  else if (straight) { cat = 4; k = [straight]; }
  else if (n[g[0]] === 3) { cat = 3; k = g; }
  else if (n[g[0]] === 2 && n[g[1]] === 2) { cat = 2; k = g; }
  else if (n[g[0]] === 2) { cat = 1; k = g; }
  else { cat = 0; k = ranks; }
  let value = cat;
  for (let i = 0; i < 5; i++) value = value * 15 + (k[i] || 0);
  return { value, cat, royal: cat === 8 && straight === 14 };
}

export function evaluate(cards) {
  let best = { value: -1, cat: 0, royal: false };
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
  for (let b = a + 1; b < n - 3; b++)
  for (let c = b + 1; c < n - 2; c++)
  for (let d = c + 1; d < n - 1; d++)
  for (let e = d + 1; e < n; e++) {
    const v = scoreFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
    if (v.value > best.value) best = v;
  }
  return best;
}

/* ================= ХОД РАЗДАЧИ ================= */

const pot = (g) => g.players.reduce((n, p) => n + p.total, 0);
const live = (g) => g.players.filter((p) => !p.folded);

function makePlayer(id, chips, human, boss) {
  return { id, human: !!human, boss: !!boss, chips, bet: 0, total: 0, cards: [],
    folded: false, allIn: false, acted: false, last: null, win: 0, cat: null, royal: false };
}

function put(p, amount) {
  const n = Math.min(amount, p.chips);
  p.chips -= n;
  p.bet += n;
  p.total += n;
  p.allIn = p.chips === 0;
  return n;
}

function startHand(g) {
  const deck = deckNew();
  Object.assign(g, { deck, board: [], street: 0, over: false, showdown: false, settled: false,
    history: [], note: null, seq: 0, hid: (g.hid || 0) + 1, minRaise: g.bb });
  for (const p of g.players) {
    Object.assign(p, { bet: 0, total: 0, cards: [deck.pop(), deck.pop()], folded: false,
      allIn: false, acted: false, last: null, win: 0, cat: null, royal: false, show: false });
  }
  g.startChips = g.players[0].chips;
  const count = g.players.length;
  g.dealer = (g.dealer + 1) % count;
  // Один на один малый блайнд ставит дилер.
  const sb = count === 2 ? g.dealer : (g.dealer + 1) % count;
  const bb = (sb + 1) % count;
  put(g.players[sb], g.sb);
  put(g.players[bb], g.bb);
  g.cur = g.bb;
  g.turn = bb;
  progress(g, bb);
}

function nextActor(g, from) {
  for (let n = 1; n <= g.players.length; n++) {
    const i = (from + n) % g.players.length;
    const p = g.players[i];
    if (!p.folded && !p.allIn && (!p.acted || p.bet < g.cur)) return i;
  }
  return -1;
}

function roundComplete(g) {
  const can = live(g).filter((p) => !p.allIn);
  if (!can.length) return true;
  if (can.length === 1 && live(g).every((p) => p === can[0] || p.bet <= can[0].bet)) return true;
  return can.every((p) => p.acted && p.bet === g.cur);
}

function dealStreet(g) {
  if (g.street === 0) g.board.push(g.deck.pop(), g.deck.pop(), g.deck.pop());
  else g.board.push(g.deck.pop());
  g.street++;
  for (const p of g.players) { p.bet = 0; p.acted = false; p.last = null; }
  g.cur = 0;
  g.minRaise = g.bb;
}

// Что происходит после хода игрока from: следующий ход, новая улица или конец раздачи.
function progress(g, from) {
  if (live(g).length <= 1) return awardFold(g);
  if (!roundComplete(g)) { g.turn = nextActor(g, from); return; }
  while (g.street < 3) {
    dealStreet(g);
    if (live(g).filter((p) => !p.allIn).length >= 2) { g.turn = nextActor(g, g.dealer); return; }
  }
  awardShowdown(g);
}

// Неуравненную часть ставки возвращаем её хозяину до вскрытия.
function refundUncalled(g) {
  const sorted = g.players.slice().sort((a, b) => b.total - a.total);
  const [top, second] = sorted;
  const extra = top.total - second.total;
  if (extra > 0 && !top.folded) { top.chips += extra; top.total -= extra; }
}

function awardFold(g) {
  refundUncalled(g);
  const winner = live(g)[0];
  const amount = pot(g);
  winner.chips += amount;
  winner.win = amount;
  g.potWon = amount;
  g.over = true;
  g.showdown = false;
}

function awardShowdown(g) {
  refundUncalled(g);
  g.potWon = pot(g);
  g.showdown = true;
  const rank = new Map(live(g).map((p) => [p, evaluate(p.cards.concat(g.board))]));
  const levels = [...new Set(g.players.map((p) => p.total).filter((n) => n > 0))].sort((a, b) => a - b);
  let previous = 0, orphan = 0, lastWinners = [];
  const pay = (winners, amount) => {
    const share = Math.floor(amount / winners.length);
    let rest = amount - share * winners.length;
    for (const p of winners) {
      const n = share + (rest-- > 0 ? 1 : 0);
      p.chips += n;
      p.win += n;
    }
  };
  for (const level of levels) {
    const contributors = g.players.filter((p) => p.total >= level);
    const amount = (level - previous) * contributors.length;
    previous = level;
    const contenders = contributors.filter((p) => !p.folded);
    if (!contenders.length) { orphan += amount; continue; }
    const best = Math.max(...contenders.map((p) => rank.get(p).value));
    lastWinners = contenders.filter((p) => rank.get(p).value === best);
    pay(lastWinners, amount);
  }
  // Слой, в котором остались только сбросившие, достаётся победителям предыдущего.
  if (orphan > 0 && lastWinners.length) pay(lastWinners, orphan);
  for (const [p, r] of rank) if (p.win > 0) { p.cat = r.cat; p.royal = r.royal; }
  g.over = true;
}

function applyAction(g, i, type, to) {
  const p = g.players[i];
  const need = Math.max(0, g.cur - p.bet);
  let amount = 0;

  if (type === 'allin') {
    if (p.bet + p.chips <= g.cur) type = 'call';
    else to = p.bet + p.chips;
  }
  if (type === 'call' && !need) type = 'check';

  if (type === 'fold') {
    p.folded = true;
  } else if (type === 'check') {
    if (need > 0) throw new Error('Нельзя сделать чек: есть ставка');
  } else if (type === 'call') {
    amount = put(p, need);
  } else if (type === 'raise' || type === 'allin') {
    const target = Math.floor(Number(to));
    const max = p.bet + p.chips;
    if (p.acted) throw new Error('Повышать сейчас нельзя');
    if (!Number.isSafeInteger(target) || target <= g.cur) throw new Error('Некорректная ставка');
    if (target > max) throw new Error('Недостаточно фишек');
    if (target < g.cur + g.minRaise && target !== max) {
      throw new Error('Минимальное повышение: ' + (g.cur + g.minRaise));
    }
    const increase = target - g.cur;
    amount = put(p, target - p.bet);
    g.cur = target;
    // Неполный олл-ин не открывает торговлю заново.
    if (increase >= g.minRaise) {
      g.minRaise = increase;
      for (const x of g.players) if (x !== p && !x.folded && !x.allIn) x.acted = false;
    }
  } else {
    throw new Error('Неизвестный ход');
  }

  p.acted = true;
  p.last = [type, type === 'raise' ? p.bet : amount];
  g.history.push([i, g.street, type, p.last[1]]);
  g.seq++;
}

/* ================= БОТЫ ================= */

// Сила руки 0..1. Бот смотрит только в свои карты и на стол.
function preflopStrength([a, b]) {
  const hi = Math.max(a.r, b.r), lo = Math.min(a.r, b.r);
  let s = hi === 14 ? 10 : hi === 13 ? 8 : hi === 12 ? 7 : hi === 11 ? 6 : hi / 2;
  if (hi === lo) s = Math.max(5, s * 2);
  else {
    if (a.s === b.s) s += 2;
    const gap = hi - lo - 1;
    s -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
    if (gap <= 1 && hi < 12) s += 1;
  }
  return Math.max(0, Math.min(1, s / 14 + .08));
}

export function handStrength(hole, board) {
  if (!board.length) return preflopStrength(hole);
  const all = hole.concat(board);
  const cat = evaluate(all).cat;
  const count = (cards, r) => cards.filter((c) => c.r === r).length;
  const paired = [...new Set(hole.map((c) => c.r))].filter((r) => count(all, r) >= 2);
  const boardTop = Math.max(...board.map((c) => c.r));
  const kicker = Math.max(hole[0].r, hole[1].r) / 140;
  let s;

  if (cat >= 4) s = [0, 0, 0, 0, .88, .92, .96, .99, 1][cat];
  else if (cat === 3) s = paired.length ? .85 : .3 + kicker;
  else if (cat === 2) s = paired.length >= 2 ? .8 : paired.length ? (paired[0] >= boardTop ? .65 : .45) : .25 + kicker;
  else if (cat === 1) s = !paired.length ? .15 + kicker : paired[0] >= boardTop ? .65 : paired[0] >= 8 ? .48 : .38;
  else s = .08 + kicker;

  if (board.length === 5) {
    // Если рука целиком лежит на столе, она ничего не стоит.
    if (evaluate(all).value === evaluate(board).value) s = Math.min(s, .25);
    return s;
  }
  if (cat < 4) {
    const suited = [0, 1, 2, 3].some((x) => all.filter((c) => c.s === x).length === 4 && hole.some((c) => c.s === x));
    if (suited) s += .2;
    const ranks = new Set(all.map((c) => c.r));
    for (let low = 2; low <= 10; low++) {
      const run = [low, low + 1, low + 2, low + 3];
      if (run.every((r) => ranks.has(r)) && hole.some((c) => run.includes(c.r))) { s += .12; break; }
    }
  }
  return Math.min(1, s);
}

function botAction(g, i) {
  const p = g.players[i];
  const bot = (p.boss && BOSSES.find((b) => b.id === p.id)) || BOTS[p.id] || BOTS.slots;
  const need = Math.max(0, g.cur - p.bet);
  const rivals = live(g).length - 1;
  const s = handStrength(p.cards, g.board) + (bot.loose - .5) * .12 + (chance() - .5) * .1
    - (g.board.length ? .025 * (rivals - 1) : 0);
  const canRaise = !p.acted && p.chips > need;
  const raise = () => {
    const size = Math.max(g.minRaise, Math.round(pot(g) * (.35 + bot.aggr * .5)));
    applyAction(g, i, 'raise', Math.min(p.bet + p.chips, g.cur + size));
  };

  if (!need) {
    if (canRaise && (s > .82 - bot.aggr * .25 || chance() < bot.bluff * .3)) return raise();
    return applyAction(g, i, 'check');
  }

  const potOdds = need / (pot(g) + need);
  const risk = Math.min(1, need / p.chips);       // какая часть стека на кону
  const required = .2 + potOdds * .45 + risk * .45;

  if (s < required) {
    if (canRaise && risk < .15 && chance() < bot.bluff * .15) return raise();
    if (need <= g.bb && s > .25 && chance() < bot.loose) return applyAction(g, i, 'call');
    return applyAction(g, i, 'fold');
  }
  if (canRaise && s > .9 - bot.aggr * .2 && chance() < bot.aggr) return raise();
  return applyAction(g, i, 'call');
}

/* ================= ЧТО ВИДИТ ИГРОК ================= */

function publicGame(g) {
  const { deck, startChips, potWon, settled, ...rest } = g;
  const out = clone(rest);
  out.players.forEach((p) => {
    // Чужие карты видны только при вскрытии и только у тех, кто не сбросил.
    if (!p.human && !(g.over && g.showdown && !p.folded)) p.cards = [];
  });
  return out;
}

function turnLeft(s) {
  if (!s.timer || s.g.over || s.g.turn !== 0) return 0;
  if (!s.deadline) return TURN_SECONDS;
  const left = Math.ceil((s.deadline - TURN_GRACE_MS - Date.now()) / 1000);
  return Math.max(1, Math.min(TURN_SECONDS, left));
}

function sessionView(s) {
  if (!s || !s.g) return null;
  return { stake: s.stake, timer: s.timer, boss: s.boss, inTotal: s.inTotal,
    g: { ...publicGame(s.g), turnLeft: turnLeft(s) } };
}

const frame = (g, k, i) => ({ ev: { k, i }, g: publicGame(g) });
const balances = (p) => ({ main: bal(p, 'main'), demo: bal(p, 'demo') });

function runBots(g, frames) {
  let safety = 0;
  while (!g.over && g.turn !== 0 && safety++ < 200) {
    const i = g.turn;
    botAction(g, i);
    frames.push(frame(g, g.players[i].last[0], i));
    progress(g, i);
  }
}

/* ================= ПРОГРЕСС ================= */

function xpLevel(profile, fx) {
  let need = 50 + profile.lvl * 5;
  while (profile.xp >= need) {
    profile.xp -= need;
    profile.lvl++;
    fx.push({ k: 'lvl', lvl: profile.lvl });
    need = 50 + profile.lvl * 5;
  }
}

// Один раз после окончания раздачи: статистика, опыт, досье, история, боссы, достижения.
function settle(R, p, s, profile, fx) {
  const g = s.g;
  if (!g.over || g.settled) return false;
  g.settled = true;

  const me = g.players[0];
  const st = profile.stats;
  // У столов, открытых до обновления, startChips нет.
  const net = g.startChips === undefined ? me.win - me.total : me.chips - g.startChips;
  const won = me.win > 0 && net > 0;
  const mine = (i) => g.history.filter((h) => h[0] === i);

  st.played++;
  if (me.folded) st.folds++;
  const foldedPreflop = me.folded && !mine(0).some((h) => h[1] > 0);
  let xp = foldedPreflop ? 2 : 5;

  if (won) {
    st.wins++;
    xp += 10;
    st.biggest = Math.max(st.biggest, g.potWon);
    if (g.showdown) {
      st.best = Math.max(st.best, me.cat || 0);
      if (me.cat === 0) st.trash++;
    } else if (mine(0).some((h) => h[2] === 'raise' || h[2] === 'allin') &&
               handStrength(me.cards, g.board) < .4) {
      st.steals++;
    }
    if (g.showdown) {
      const bluffer = g.players.findIndex((x, i) => i && !x.folded && !x.win &&
        mine(i).some((h) => (h[2] === 'raise' || h[2] === 'allin') && h[1] > 0) &&
        evaluate(x.cards.concat(g.board)).cat === 0);
      if (bluffer > 0) {
        st.caught++;
        g.note = { k: 'bluffed', id: g.players[bluffer].id };
      }
    }
  }

  g.players.forEach((x, i) => {
    if (!i) return;
    const d = profile.dossier[x.id] || { hands: 0, raises: 0, folds: 0 };
    d.hands++;
    d.raises += mine(i).filter((h) => h[2] === 'raise').length;
    if (x.folded) d.folds++;
    profile.dossier[x.id] = d;
  });

  profile.hands = [{ hid: g.hid, pot: g.potWon, net, ts: Date.now() }, ...profile.hands].slice(0, HANDS_KEPT);

  if (s.boss && g.players[1] && g.players[1].chips <= 0) {
    const boss = BOSSES.find((b) => b.id === s.boss);
    if (boss) {
      // Приз платится только за первую победу над боссом.
      let prize = 0;
      if (!profile.beaten.includes(boss.lvl)) {
        profile.beaten.push(boss.lvl);
        prize = boss.prize;
        setBal(p, 'demo', bal(p, 'demo') + prize);
        R.tx.journal(p, 'demo', 'выигрыш', prize, 'Покер: победа над боссом');
      }
      st.bosses++;
      xp += 100;
      fx.push({ k: 'boss', prize });
    }
  }

  profile.xp += xp;
  xpLevel(profile, fx);

  for (const [id, ok] of ACH) {
    if (!profile.ach.includes(id) && ok(st)) {
      profile.ach.push(id);
      fx.push({ k: 'ach', id });
    }
  }

  // Чтобы акции «давно не играл» не уходили тем, кто играет в покер.
  p.v.last_play = Date.now();
  p.dirty = true;
  return true;
}

// Общий финал любого хода: прогресс, таймер, запись, ответ.
function finish(R, p, uid, s, raw, pr, frames, extra = {}) {
  const fx = [];
  if (settle(R, p, s, pr.profile, fx)) saveProfile(R, uid, pr);
  s.deadline = s.timer && !s.g.over
    ? Date.now() + TURN_SECONDS * 1000 + TURN_GRACE_MS + frames.length * FRAME_MS
    : 0;
  saveTable(R, uid, raw, s);
  return { ...extra, frames, fx, session: sessionView(s), profile: pr.profile,
    hands: pr.profile.hands, bal: balances(p) };
}

const expired = (s) => s.timer && s.deadline && !s.g.over && s.g.turn === 0 && Date.now() > s.deadline;

// Время вышло: чек, если можно, иначе пас.
function autoMove(g, frames) {
  const type = g.cur > g.players[0].bet ? 'fold' : 'check';
  applyAction(g, 0, type);
  frames.push(frame(g, type, 0));
  progress(g, 0);
  runBots(g, frames);
}

/* ================= ДЕЙСТВИЯ ================= */

export async function Poker_state(R, p) {
  const uid = String(p.v.uid);
  const pr = await loadProfile(R, uid);
  const t = await loadTable(R, uid);
  const info = { stakes: STAKES, bosses: BOSSES.filter((b) => pr.profile.lvl >= b.lvl), turnSeconds: TURN_SECONDS };

  if (t && t.s.g && expired(t.s)) {
    const frames = [];
    autoMove(t.s.g, frames);
    return { ...info, ...finish(R, p, uid, t.s, t.raw, pr, frames) };
  }
  return { ...info, profile: pr.profile, hands: pr.profile.hands, session: sessionView(t && t.s) };
}

export async function Poker_sit(R, p, b) {
  const uid = String(p.v.uid);
  if (await loadTable(R, uid)) throw new Error('Ты уже сидишь за столом');

  const stake = STAKES[Math.max(0, Math.min(STAKES.length - 1, Math.floor(Number(b.stake)) || 0))];
  const amount = Math.floor(Number(b.buyin));
  const count = Math.max(1, Math.min(7, Math.floor(Number(b.bots)) || 1));

  if (!Number.isSafeInteger(amount) || amount < stake.min || amount > stake.max) {
    throw new Error('Некорректный размер стека');
  }
  if (amount > bal(p, 'demo')) throw new Error('Недостаточно демо-фишек');

  const pr = await loadProfile(R, uid);
  let boss = null;
  if (b.boss !== null && b.boss !== undefined) {
    boss = BOSSES[Number(b.boss)];
    if (!boss || pr.profile.lvl < boss.lvl) throw new Error('Босс ещё не открыт');
  }

  setBal(p, 'demo', bal(p, 'demo') - amount);
  R.tx.journal(p, 'demo', 'ставка', -amount, 'Покер: вход за стол');

  const players = [makePlayer('player', amount, true, false)];
  if (boss) players.push(makePlayer(boss.id, boss.stack, false, true));
  else shuffle(Object.keys(BOTS)).slice(0, count).forEach((id) => players.push(makePlayer(id, amount, false, false)));

  const s = { stake, timer: !!b.timer, boss: boss ? boss.id : null, inTotal: amount, started: Date.now(),
    g: { players, dealer: -1, sb: stake.sb, bb: stake.bb, hid: 0 } };

  startHand(s.g);
  const frames = [frame(s.g, 'deal')];
  runBots(s.g, frames);
  return finish(R, p, uid, s, undefined, pr, frames);
}

export async function Poker_act(R, p, b) {
  const uid = String(p.v.uid);
  const t = await loadTable(R, uid);
  if (!t || !t.s.g) throw new Error('Покерная сессия не найдена');
  const { s, raw } = t;
  const g = s.g;
  const pr = await loadProfile(R, uid);

  if (Number(b.seq) !== g.seq) return { stale: true, profile: pr.profile, session: sessionView(s) };
  if (g.over) throw new Error('Раздача уже завершена');
  if (g.turn !== 0) throw new Error('Сейчас ход другого игрока');

  const frames = [];
  if (expired(s)) {
    autoMove(g, frames);
    return finish(R, p, uid, s, raw, pr, frames, { late: true });
  }

  const type = String(b.type || '');
  if (!['fold', 'check', 'call', 'raise', 'allin'].includes(type)) throw new Error('Недопустимый ход');
  applyAction(g, 0, type, b.to);
  frames.push(frame(g, g.players[0].last[0], 0));
  progress(g, 0);
  runBots(g, frames);
  return finish(R, p, uid, s, raw, pr, frames);
}

export async function Poker_next(R, p) {
  const uid = String(p.v.uid);
  const t = await loadTable(R, uid);
  if (!t || !t.s.g) throw new Error('Покерная сессия не найдена');
  const { s, raw } = t;
  const g = s.g;
  const pr = await loadProfile(R, uid);

  if (!g.over) return { stale: true, profile: pr.profile, session: sessionView(s) };
  if (g.players[0].chips <= 0) throw new Error('Фишки закончились: докупи или выйди из-за стола');

  const dealer = g.players[g.dealer];
  const before = g.players.slice(0, g.dealer).filter((x) => x.human || x.chips > 0).length;
  const keep = g.players.filter((x) => x.human || x.chips > 0);
  if (keep.length < 2) throw new Error('Все соперники выбыли. Выйди из-за стола');
  g.players = keep;
  // Если дилер выбыл, кнопка переходит к следующему за ним.
  g.dealer = keep.includes(dealer) ? keep.indexOf(dealer) : (before - 1 + keep.length) % keep.length;

  startHand(g);
  const frames = [frame(g, 'deal')];
  runBots(g, frames);
  return finish(R, p, uid, s, raw, pr, frames);
}

export async function Poker_leave(R, p) {
  const uid = String(p.v.uid);
  const t = await loadTable(R, uid);
  if (!t || !t.s.g) throw new Error('Покерная сессия не найдена');
  const { s, raw } = t;
  const fx = [];
  const pr = await loadProfile(R, uid);

  if (!s.g.over) {
    if (!expired(s)) throw new Error('Сначала заверши раздачу');
    autoMove(s.g, []);
    if (!s.g.over) throw new Error('Сначала заверши раздачу');
  }
  if (settle(R, p, s, pr.profile, fx)) saveProfile(R, uid, pr);

  const returned = Math.max(0, Math.floor(s.g.players[0].chips));
  if (returned > 0) {
    setBal(p, 'demo', bal(p, 'demo') + returned);
    R.tx.journal(p, 'demo', 'выигрыш', returned, 'Покер: возврат остатка');
  }
  saveTable(R, uid, raw, null);
  return { returned, fx };
}

export async function Poker_rebuy(R, p, b) {
  const uid = String(p.v.uid);
  const t = await loadTable(R, uid);
  if (!t || !t.s.g || !t.s.g.over) throw new Error('Пополнение доступно после раздачи');
  const { s, raw } = t;

  const amount = Math.floor(Number(b.amount));
  if (!Number.isSafeInteger(amount) || amount < s.stake.min || amount > s.stake.max) {
    throw new Error('Некорректная сумма пополнения');
  }
  if (amount > bal(p, 'demo')) throw new Error('Недостаточно демо-фишек');

  setBal(p, 'demo', bal(p, 'demo') - amount);
  R.tx.journal(p, 'demo', 'ставка', -amount, 'Покер: пополнение стека');
  s.g.players[0].chips += amount;
  s.inTotal += amount;
  saveTable(R, uid, raw, s);

  const pr = await loadProfile(R, uid);
  return { profile: pr.profile, session: sessionView(s), bal: balances(p) };
}

export async function Poker_show(R, p) {
  const t = await loadTable(R, String(p.v.uid));
  if (!t || !t.s.g || !t.s.g.over) throw new Error('Раздача ещё не завершена');
  return { ok: true };
}

export async function Poker_buy(R, p, b) {
  const uid = String(p.v.uid);
  const pr = await loadProfile(R, uid);
  const kind = String(b.kind || '');
  const id = String(b.id || '');
  const prices = kind === 'back' ? BACKS : kind === 'table' ? TABLES : null;

  if (!prices || !Object.hasOwn(prices, id)) throw new Error('Предмет не найден');
  const price = prices[id];
  if (!price || pr.profile.owned.includes(id)) throw new Error('Предмет уже куплен');
  if (price > bal(p, 'demo')) throw new Error('Недостаточно демо-фишек');

  setBal(p, 'demo', bal(p, 'demo') - price);
  R.tx.journal(p, 'demo', 'покупка', -price, 'Покер: ' + id);
  pr.profile.owned.push(id);
  pr.profile[kind] = id;
  saveProfile(R, uid, pr);
  return { profile: pr.profile };
}

export async function Poker_use(R, p, b) {
  const uid = String(p.v.uid);
  const pr = await loadProfile(R, uid);
  const { profile } = pr;
  const kind = String(b.kind || '');
  const id = String(b.id || '');

  if (kind === 'avatar') {
    if (!Object.hasOwn(BOTS, id)) throw new Error('Неизвестный персонаж');
    profile.avatar = id;
  } else if (kind === 'back' || kind === 'table') {
    const prices = kind === 'back' ? BACKS : TABLES;
    const levels = kind === 'back' ? LVL_BACKS : LVL_TABLES;
    const owned = Object.hasOwn(levels, id)
      ? profile.lvl >= levels[id]
      : Object.hasOwn(prices, id) && (prices[id] === 0 || profile.owned.includes(id));
    if (!owned) throw new Error('Предмет не открыт');
    profile[kind] = id;
  } else if (kind === 'frame' || kind === 'title') {
    const levels = kind === 'frame' ? FRAME_LVL : TITLE_LVL;
    const value = Number(id);
    if (!Number.isInteger(value) || value < 0 || value >= levels.length) throw new Error('Неверное оформление');
    if (profile.lvl < levels[value]) throw new Error('Недостаточный уровень');
    profile[kind] = value;
  } else {
    throw new Error('Неизвестный тип оформления');
  }

  saveProfile(R, uid, pr);
  return { profile };
}
