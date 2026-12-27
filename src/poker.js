
import { bal, setBal, finishRound } from './wallet.js';
import { sessGet } from './db.js';

const GAME = 'poker';
const PROFILE_KEY = uid => 'poker_profile:' + uid;
const TURN_SECONDS = 20;

const STAKES = [
  { sb: 10, bb: 20, min: 400, max: 20000 },
  { sb: 25, bb: 50, min: 1000, max: 50000 },
  { sb: 50, bb: 100, min: 2000, max: 100000 },
  { sb: 100, bb: 200, min: 4000, max: 200000 }
];

const BOTS = {
  rocket: { name: 'Банан', emoji: '🍌', aggr: .8, bluff: .32, loose: .7 },
  wheel: { name: 'Лимон', emoji: '🍋', aggr: .5, bluff: .18, loose: .45 },
  slots: { name: 'Томат', emoji: '🍅', aggr: .75, bluff: .22, loose: .6 },
  mines: { name: 'Огурец', emoji: '🥒', aggr: .3, bluff: .05, loose: .2 },
  plinko: { name: 'Баклажан', emoji: '🍆', aggr: .6, bluff: .2, loose: .5 },
  scratch: { name: 'Редис', emoji: '🌶️', aggr: .55, bluff: .25, loose: .65 },
  blackjack: { name: 'Лук', emoji: '🧅', aggr: .5, bluff: .16, loose: .4 }
};

const BOSSES = [
  { lvl: 25, id: 'mines', stack: 3000, prize: 1000 },
  { lvl: 50, id: 'wheel', stack: 4000, prize: 2000 },
  { lvl: 75, id: 'slots', stack: 5000, prize: 3500 },
  { lvl: 100, id: 'rocket', stack: 8000, prize: 7000 }
];

const DEFAULT_PROFILE = {
  xp: 0,
  lvl: 1,
  back: 'red',
  table: 'green',
  frame: 0,
  title: 0,
  avatar: 'blackjack',
  owned: ['red', 'green'],
  stats: {
    played: 0, wins: 0, caught: 0, trash: 0,
    steals: 0, best: 0, biggest: 0,
    bosses: 0, folds: 0
  },
  ach: [],
  beaten: [],
  dossier: {},
  hands: []
};

const clone = x => JSON.parse(JSON.stringify(x));
const rand = n => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
};
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

async function getProfile(R, uid) {
  const raw = await R.env.DB.prepare(
    'SELECT v FROM kv WHERE k=?'
  ).bind(PROFILE_KEY(uid)).first();

  if (!raw) return clone(DEFAULT_PROFILE);

  try {
    return { ...clone(DEFAULT_PROFILE), ...JSON.parse(raw.v) };
  } catch {
    return clone(DEFAULT_PROFILE);
  }
}

function saveProfile(R, uid, profile) {
  R.tx.add(
    `INSERT INTO kv(k,v,ts) VALUES(?,?,?)
     ON CONFLICT(k) DO UPDATE SET v=excluded.v,ts=excluded.ts`,
    PROFILE_KEY(uid),
    JSON.stringify(profile),
    Date.now()
  );
}

function deckNew() {
  const d = [];
  for (let r = 2; r <= 14; r++) {
    for (let s = 0; s < 4; s++) d.push({ r, s });
  }
  return shuffle(d);
}

function straightHigh(ranks) {
  const a = [...new Set(ranks)].sort((x, y) => y - x);
  if (a.includes(14)) a.push(1);

  for (let i = 0; i <= a.length - 5; i++) {
    if (a[i] - a[i + 4] === 4) return a[i];
  }
  return 0;
}

function scoreFive(cards) {
  const ranks = cards.map(c => c.r).sort((a, b) => b - a);
  const counts = {};

  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;

  const groups = Object.keys(counts).map(Number)
    .sort((a, b) => counts[b] - counts[a] || b - a);

  const flush = cards.every(c => c.s === cards[0].s);
  const straight = straightHigh(ranks);

  let cat, kickers;

  if (flush && straight) {
    cat = 8;
    kickers = [straight];
  } else if (counts[groups[0]] === 4) {
    cat = 7;
    kickers = [groups[0], groups[1]];
  } else if (
    counts[groups[0]] === 3 &&
    counts[groups[1]] >= 2
  ) {
    cat = 6;
    kickers = [groups[0], groups[1]];
  } else if (flush) {
    cat = 5;
    kickers = ranks;
  } else if (straight) {
    cat = 4;
    kickers = [straight];
  } else if (counts[groups[0]] === 3) {
    cat = 3;
    kickers = [
      groups[0],
      ...groups.slice(1).sort((a, b) => b - a)
    ];
  } else if (
    counts[groups[0]] === 2 &&
    counts[groups[1]] === 2
  ) {
    cat = 2;
    kickers = [
      Math.max(groups[0], groups[1]),
      Math.min(groups[0], groups[1]),
      ...groups.filter(r => counts[r] === 1)
    ];
  } else if (counts[groups[0]] === 2) {
    cat = 1;
    kickers = [
      groups[0],
      ...groups.filter(r => r !== groups[0]).sort((a, b) => b - a)
    ];
  } else {
    cat = 0;
    kickers = ranks;
  }

  let value = cat;
  for (let i = 0; i < 5; i++) {
    value = value * 15 + (kickers[i] || 0);
  }
  return { value, cat };
}

function evaluate(cards) {
  let best = { value: -1, cat: 0 };

  for (let a = 0; a < cards.length - 4; a++)
  for (let b = a + 1; b < cards.length - 3; b++)
  for (let c = b + 1; c < cards.length - 2; c++)
  for (let d = c + 1; d < cards.length - 1; d++)
  for (let e = d + 1; e < cards.length; e++) {
    const v = scoreFive([
      cards[a], cards[b], cards[c], cards[d], cards[e]
    ]);
    if (v.value > best.value) best = v;
  }

  return best;
}

const pot = g => g.players.reduce((n, p) => n + p.total, 0);

function publicGame(g) {
  const out = clone(g);

  out.players.forEach((p, i) => {
    // Карты самого игрока оставляем видимыми.
    if (p.human) return;

    // Карты сбросивших игроков никогда не показываем.
    if (p.folded) {
      p.cards = [];
      return;
    }

    // Во время игры скрываем карты остальных игроков.
    if (!g.over) {
      p.cards = [];
    }
  });

  return out;
}

function sessionView(s) {
  if (!s) return null;
  return {
    stake: s.stake,
    timer: s.timer,
    boss: s.boss,
    inTotal: s.inTotal,
    g: publicGame(s.g)
  };
}

function profileView(p) {
  return clone(p);
}

function snapshot(s, ev) {
  return {
    ev: ev || {},
    g: publicGame(s.g)
  };
}

function nextActive(g, from) {
  for (let n = 1; n <= g.players.length; n++) {
    const i = (from + n) % g.players.length;
    const p = g.players[i];
    if (!p.folded && !p.allIn && p.chips > 0) return i;
  }
  return -1;
}

function activePlayers(g) {
  return g.players.filter(p => !p.folded);
}

function resetStreet(g) {
  g.players.forEach(p => {
    p.bet = 0;
    p.acted = false;
    p.last = null;
  });
  g.cur = 0;
  g.minRaise = g.bb;
}

function dealStreet(g) {
  if (g.street === 0) {
    g.board.push(g.deck.pop(), g.deck.pop(), g.deck.pop());
  } else if (g.street === 1 || g.street === 2) {
    g.board.push(g.deck.pop());
  }
  g.street++;
  resetStreet(g);
}

function makePlayer(id, chips, human, boss) {
  return {
    id,
    human: !!human,
    boss: !!boss,
    chips,
    bet: 0,
    total: 0,
    cards: [],
    folded: false,
    allIn: false,
    acted: false,
    last: null,
    win: 0,
    cat: null,
    royal: false
  };
}

function startHand(s) {
  const g = s.g;
  const deck = deckNew();

  g.deck = deck;
  g.board = [];
  g.street = 0;
  g.over = false;
  g.showdown = false;
  g.history = [];
  g.hid = (g.hid || 0) + 1;
  g.seq = 0;
  g.cur = 0;
  g.minRaise = g.bb;
  g.players.forEach(p => {
    p.bet = 0;
    p.total = 0;
    p.cards = [deck.pop(), deck.pop()];
    p.folded = p.chips <= 0;
    p.allIn = false;
    p.acted = false;
    p.last = null;
    p.win = 0;
    p.cat = null;
  });

  const count = g.players.length;
  g.dealer = (g.dealer + 1) % count;

  const sbIndex = (g.dealer + 1) % count;
  const bbIndex = (g.dealer + 2) % count;

  postBlind(g, sbIndex, g.sb);
  postBlind(g, bbIndex, g.bb);

  g.turn = nextActive(g, bbIndex);
  if (g.turn < 0) g.turn = 0;

  return snapshot(s, { k: 'deal' });
}

function postBlind(g, i, amount) {
  const p = g.players[i];
  const n = Math.min(amount, p.chips);
  p.chips -= n;
  p.bet += n;
  p.total += n;
  p.allIn = p.chips === 0;
  g.cur = Math.max(g.cur, p.bet);
}

function roundComplete(g) {
  const live = activePlayers(g);
  if (live.length <= 1) return true;

  const canAct = live.filter(p => !p.allIn);
  if (!canAct.length) return true;

  return canAct.every(p => p.acted && p.bet === g.cur);
}

function awardFoldWin(g) {
  const winner = activePlayers(g)[0];
  if (!winner) return;

  const amount = pot(g);
  winner.chips += amount;
  winner.win += amount;
  winner.total = 0;
  g.players.forEach(p => {
    if (p !== winner) p.total = 0;
  });
  g.over = true;
  g.showdown = false;
}

function awardShowdown(g) {
  g.showdown = true;

  const eligible = activePlayers(g);
  const levels = [...new Set(
    g.players.map(p => p.total).filter(n => n > 0)
  )].sort((a, b) => a - b);

  let previous = 0;

  for (const level of levels) {
    const contributors = g.players.filter(p => p.total >= level);
    const amount = (level - previous) * contributors.length;
    const contenders = contributors.filter(p => !p.folded);

    if (contenders.length && amount > 0) {
      const ranked = contenders.map(p => ({
        p,
        result: evaluate(p.cards.concat(g.board))
      })).sort((a, b) => b.result.value - a.result.value);

      const best = ranked[0].result.value;
      const winners = ranked.filter(x => x.result.value === best);
      const share = Math.floor(amount / winners.length);
      let remainder = amount - share * winners.length;

      winners.forEach(x => {
        const extra = remainder-- > 0 ? 1 : 0;
        x.p.chips += share + extra;
        x.p.win += share + extra;
        x.p.cat = x.result.cat;
      });
    }

    previous = level;
  }

  g.players.forEach(p => {
    if (!p.folded && p.win > 0) {
      const r = evaluate(p.cards.concat(g.board));
      p.cat = r.cat;
      p.royal = r.cat === 8 && p.cards.concat(g.board).some(c => c.r === 14);
    }
  });

  g.over = true;
}

function finishIfNeeded(s) {
  const g = s.g;

  if (activePlayers(g).length <= 1) {
    awardFoldWin(g);
    return;
  }

  if (roundComplete(g)) {
    if (g.street >= 3 || g.players.every(p => p.allIn || p.folded)) {
      while (g.board.length < 5) g.board.push(g.deck.pop());
      awardShowdown(g);
      return;
    }

    dealStreet(g);

    if (g.players.filter(p => !p.folded && !p.allIn).length <= 1) {
      while (g.board.length < 5) g.board.push(g.deck.pop());
      awardShowdown(g);
      return;
    }

    g.turn = nextActive(g, g.dealer);
    if (g.turn < 0) {
      while (g.board.length < 5) g.board.push(g.deck.pop());
      awardShowdown(g);
    }
  }
}

function botAction(g, i) {
  const p = g.players[i];
  const bot = BOTS[p.id] || BOTS.slots;
  const need = Math.max(0, g.cur - p.bet);
  const roll = Math.random();

  if (need > p.chips) {
    applyAction(g, i, 'call');
    return;
  }

  if (need > 0 && roll < .12 + (1 - bot.loose) * .35) {
    applyAction(g, i, 'fold');
  } else if (
    p.chips > need + g.bb &&
    roll < bot.aggr * .45
  ) {
    const target = Math.min(
      p.bet + p.chips,
      Math.max(g.cur + g.minRaise, g.cur * 2 || g.bb * 2)
    );
    applyAction(g, i, 'raise', target);
  } else {
    applyAction(g, i, need ? 'call' : 'check');
  }
}

function applyAction(g, i, type, to) {
  const p = g.players[i];
  const need = Math.max(0, g.cur - p.bet);
  let amount = 0;

  if (type === 'fold') {
    p.folded = true;
    p.acted = true;
  } else if (type === 'check') {
    if (need > 0) throw new Error('Нельзя сделать чек: есть ставка');
    p.acted = true;
  } else if (type === 'call') {
    amount = Math.min(need, p.chips);
    p.chips -= amount;
    p.bet += amount;
    p.total += amount;
    p.allIn = p.chips === 0;
    p.acted = true;
  } else if (type === 'raise' || type === 'allin') {
    const target = type === 'allin'
      ? p.bet + p.chips
      : Math.floor(Number(to));

    if (!Number.isSafeInteger(target) || target <= g.cur) {
      throw new Error('Некорректная ставка');
    }

    if (target > p.bet + p.chips) {
      throw new Error('Недостаточно фишек');
    }

    if (type === 'raise' && target < g.cur + g.minRaise) {
      throw new Error('Минимальное повышение: ' + (g.cur + g.minRaise));
    }

    amount = target - p.bet;
    p.chips -= amount;
    p.bet += amount;
    p.total += amount;
    p.allIn = p.chips === 0;

    const increase = p.bet - g.cur;
    if (increase > 0) g.minRaise = Math.max(g.bb, increase);

    g.cur = p.bet;
    g.players.forEach((x, j) => {
      if (j !== i && !x.folded && !x.allIn) x.acted = false;
    });
    p.acted = true;
  } else {
    throw new Error('Неизвестный ход');
  }

  p.last = [type, type === 'raise' ? p.bet : amount];
  g.history.push([i, g.street, type, p.last[1]]);
  g.seq++;
}

function runBots(s, frames) {
  const g = s.g;
  let safety = 0;

  while (!g.over && g.turn !== 0 && safety++ < 100) {
    const i = g.turn;
    const p = g.players[i];

    if (!p || p.folded || p.allIn) {
      g.turn = nextActive(g, i);
      if (g.turn < 0) break;
      continue;
    }

    botAction(g, i);
    frames.push(snapshot(s, {
      k: p.last ? p.last[0] : 'check',
      i
    }));

    finishIfNeeded(s);
    if (g.over) break;

    g.turn = nextActive(g, i);
    if (g.turn < 0) {
      finishIfNeeded(s);
      break;
    }
  }
}

function makeGame(s, count, boss) {
  const g = {
    players: s.players,
    board: [],
    dealer: -1,
    turn: 0,
    cur: 0,
    minRaise: s.bb,
    sb: s.sb,
    bb: s.bb,
    street: 0,
    seq: 0,
    hid: 0,
    over: false,
    showdown: false,
    history: [],
    deck: []
  };

  s.g = g;
  const first = startHand(s);
  return [first];
}

function xpLevel(profile) {
  const need = 50 + profile.lvl * 5;
  while (profile.xp >= need) {
    profile.xp -= need;
    profile.lvl++;
  }
}

async function persist(R, p, s) {
  R.tx.sessSet(String(p.v.uid), GAME, s);
}

function result(R, p, s, profile, frames, extra = {}) {
  return {
    ...extra,
    frames: frames || [],
    session: sessionView(s),
    profile: profileView(profile),
    hands: profile.hands || [],
    bal: { main: bal(p, 'main'), demo: bal(p, 'demo') }
  };
}

export async function Poker_state(R, p) {
  const uid = String(p.v.uid);
  const profile = await getProfile(R, uid);
  const s = await sessGet(R.env, uid, GAME);

  return {
    profile,
    session: sessionView(s),
    hands: profile.hands || [],
    stakes: STAKES,
    bosses: BOSSES.filter(b => profile.lvl >= b.lvl),
    turnSeconds: TURN_SECONDS
  };
}

export async function Poker_sit(R, p, b) {
  const uid = String(p.v.uid);
  if (await sessGet(R.env, uid, GAME)) {
    throw new Error('Ты уже сидишь за столом');
  }

  const stake = STAKES[Math.max(0, Math.min(STAKES.length - 1, Number(b.stake) || 0))];
  const amount = Math.floor(Number(b.buyin));
  const count = Math.max(1, Math.min(7, Number(b.bots) || 1));

  if (!Number.isSafeInteger(amount) || amount < stake.min || amount > stake.max) {
    throw new Error('Некорректный размер стека');
  }
  if (amount > bal(p, 'demo')) throw new Error('Недостаточно демо-фишек');

  const profile = await getProfile(R, uid);
  let boss = null;

  if (b.boss !== null && b.boss !== undefined) {
    boss = BOSSES.find(x => x.id === Object.keys(BOTS)[Number(b.boss)] || x.id === String(b.boss));
    if (!boss || profile.lvl < boss.lvl) throw new Error('Босс ещё не открыт');
  }

  setBal(p, 'demo', bal(p, 'demo') - amount);
  R.tx.journal(p, 'demo', 'ставка', -amount, 'Покер: вход за стол');

  const ids = shuffle(Object.keys(BOTS)).slice(0, count);
  const players = [makePlayer('player', amount, true, false)];

  if (boss) {
    players.push(makePlayer(boss.id, boss.stack, false, true));
  } else {
    ids.forEach(id => players.push(makePlayer(id, amount, false, false)));
  }

  const s = {
    players,
    sb: stake.sb,
    bb: stake.bb,
    stake,
    timer: !!b.timer,
    boss: boss ? boss.id : null,
    inTotal: amount,
    started: Date.now(),
    g: null
  };

  const frames = makeGame(s, count, boss);
  runBots(s, frames);
  await persist(R, p, s);

  return result(R, p, s, profile, frames);
}

export async function Poker_act(R, p, b) {
  const uid = String(p.v.uid);
  const s = await sessGet(R.env, uid, GAME);
  const profile = await getProfile(R, uid);

  if (!s || !s.g) throw new Error('Покерная сессия не найдена');
  const g = s.g;

  if (g.over) throw new Error('Раздача уже завершена');
  if (g.turn !== 0) throw new Error('Сейчас ход другого игрока');

  if (Number(b.seq) !== g.seq) {
    return { stale: true, profile, session: sessionView(s) };
  }

  const frames = [];
  const type = String(b.type || '');

  if (!['fold', 'call', 'raise', 'allin'].includes(type)) {
    throw new Error('Недопустимый ход');
  }

  applyAction(g, 0, type, b.to);
  frames.push(snapshot(s, { k: type, i: 0 }));

  finishIfNeeded(s);

  if (!g.over) {
    g.turn = nextActive(g, 0);
    runBots(s, frames);
  }

  await persist(R, p, s);
  return result(R, p, s, profile, frames);
}

export async function Poker_next(R, p) {
  const uid = String(p.v.uid);
  const s = await sessGet(R.env, uid, GAME);
  const profile = await getProfile(R, uid);

  if (!s || !s.g || !s.g.over) {
    throw new Error('Сначала заверши текущую раздачу');
  }

  s.players = s.players.filter(x => x.chips > 0 || x.human);
  if (s.players.length < 2) throw new Error('Недостаточно игроков за столом');

  s.players[0].win = 0;
  const frames = [startHand(s)];
  runBots(s, frames);

  await persist(R, p, s);
  return result(R, p, s, profile, frames);
}

export async function Poker_leave(R, p) {
  const uid = String(p.v.uid);
  const s = await sessGet(R.env, uid, GAME);

  if (!s) throw new Error('Покерная сессия не найдена');
  if (!s.g || !s.g.over) {
    throw new Error('Сначала заверши раздачу');
  }

  const player = s.g.players.find(x => x.human);

  if (!player) throw new Error('Игрок не найден');

  // Если игрок проиграл весь стек — возврат запрещён.
  const returned = s.g.busted
    ? 0
    : Math.max(0, Math.floor(player.chips));

  if (returned > 0) {
    setBal(p, 'demo', bal(p, 'demo') + returned);
    R.tx.journal(
      p,
      'demo',
      'выигрыш',
      returned,
      'Покер: возврат остатка'
    );
  }

  R.tx.sessDel(uid, GAME);

  return { returned };
}

export async function Poker_rebuy(R, p, b) {
  const uid = String(p.v.uid);
  const s = await sessGet(R.env, uid, GAME);

  if (!s || !s.g || !s.g.over) throw new Error('Пополнение доступно после раздачи');

  const amount = Math.floor(Number(b.amount));
  if (!Number.isSafeInteger(amount) || amount < s.stake.min || amount > s.stake.max) {
    throw new Error('Некорректная сумма пополнения');
  }
  if (amount > bal(p, 'demo')) throw new Error('Недостаточно демо-фишек');

  setBal(p, 'demo', bal(p, 'demo') - amount);
  R.tx.journal(p, 'demo', 'ставка', -amount, 'Покер: пополнение стека');

  s.players[0].chips += amount;
  s.g.busted = false;
  s.inTotal += amount;
  s.players[0].folded = false;

  await persist(R, p, s);
  const profile = await getProfile(R, uid);

  return {
    profile,
    session: sessionView(s),
    bal: { main: bal(p, 'main'), demo: bal(p, 'demo') }
  };
}

export async function Poker_show(R, p) {
  const s = await sessGet(R.env, String(p.v.uid), GAME);
  if (!s || !s.g || !s.g.over) throw new Error('Раздача ещё не завершена');
  return { ok: true };
}

const BACKS = {
  red: 0, blue: 500, green: 1200, violet: 2500, black: 5000
};
const TABLES = {
  green: 0, bar: 1500, castle: 4000
};

export async function Poker_buy(R, p, b) {
  const uid = String(p.v.uid);
  const profile = await getProfile(R, uid);
  const kind = String(b.kind || '');
  const id = String(b.id || '');
  const prices = kind === 'back' ? BACKS : kind === 'table' ? TABLES : null;

  if (!prices || prices[id] === undefined) throw new Error('Предмет не найден');
  if (profile.owned.includes(id)) throw new Error('Предмет уже куплен');

  const price = prices[id];
  if (price > bal(p, 'demo')) throw new Error('Недостаточно демо-фишек');

  setBal(p, 'demo', bal(p, 'demo') - price);
  R.tx.journal(p, 'demo', 'покупка', -price, 'Покер: ' + id);

  profile.owned.push(id);
  profile[kind] = id;
  saveProfile(R, uid, profile);

  return { profile };
}

export async function Poker_use(R, p, b) {
  const uid = String(p.v.uid);
  const profile = await getProfile(R, uid);
  const kind = String(b.kind || '');
  const id = String(b.id || '');

  if (kind === 'avatar') {
    if (!BOTS[id]) throw new Error('Неизвестный персонаж');
    profile.avatar = id;
  } else if (kind === 'back' || kind === 'table') {
    if (!profile.owned.includes(id)) throw new Error('Предмет не куплен');
    profile[kind] = id;
  } else if (kind === 'frame' || kind === 'title') {
    const value = Number(id);
    if (!Number.isInteger(value) || value < 0 || value > 10) {
      throw new Error('Неверное оформление');
    }
    if (profile.lvl < value * 10) throw new Error('Недостаточный уровень');
    profile[kind] = value;
  } else {
    throw new Error('Неизвестный тип оформления');
  }

  saveProfile(R, uid, profile);
  return { profile };
}
