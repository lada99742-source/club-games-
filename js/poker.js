/* ChipalinoGames — Покер (техасский холдем, демо-фишки)
   Подключение: <script src="poker.js"></script> перед </body> */
(function () {
'use strict';
const CONFIG = {
  navSelector: '.bottom-nav',   // CSS-селектор твоей нижней панели
  imgPath: 'img/',              // папка с картинками персонажей
  smallBlind: 10, bigBlind: 20,
  startChips: 2000,
  turnSeconds: 20,
  botDelay: 900
};

/* ================= ДВИЖОК ================= */
const RANKS = '23456789TJQKA', SUITS = '♠♥♦♣';
const newDeck = () => { const d = []; for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) d.push({ r, s }); return d; };
function shuffle(d) { for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; }
function straightHigh(ranks) {
  const u = [...new Set(ranks)].sort((a, b) => b - a);
  if (u.includes(14)) u.push(1);
  for (let i = 0; i + 4 < u.length; i++) if (u[i] - u[i + 4] === 4) return u[i];
  return 0;
}
function evaluate(cards) {
  const score = (cat, k) => { let v = cat; for (let i = 0; i < 5; i++) v = v * 15 + (k[i] || 0); return v; };
  const bySuit = [[], [], [], []], cnt = {};
  for (const c of cards) { bySuit[c.s].push(c.r); cnt[c.r] = (cnt[c.r] || 0) + 1; }
  const flush = bySuit.find(a => a.length >= 5);
  if (flush) { const h = straightHigh(flush); if (h) return score(8, [h]); }
  const g = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a] || b - a);
  const rest = (...used) => g.filter(r => !used.includes(r)).sort((a, b) => b - a);
  if (cnt[g[0]] === 4) return score(7, [g[0], rest(g[0])[0]]);
  if (cnt[g[0]] === 3 && cnt[g[1]] >= 2) return score(6, [g[0], g[1]]);
  if (flush) return score(5, flush.sort((a, b) => b - a));
  const st = straightHigh(g);
  if (st) return score(4, [st]);
  if (cnt[g[0]] === 3) return score(3, [g[0], ...rest(g[0])]);
  if (cnt[g[0]] === 2 && cnt[g[1]] === 2) return score(2, [g[0], g[1], rest(g[0], g[1])[0]]);
  if (cnt[g[0]] === 2) return score(1, [g[0], ...rest(g[0])]);
  return score(0, rest());
}
const category = v => Math.floor(v / Math.pow(15, 5));
function createGame(players) { return { players, dealer: -1, board: [], deck: [], street: 0, cur: 0, minRaise: 0, turn: -1, over: true, history: [] }; }
const pot = g => g.players.reduce((a, p) => a + p.total, 0);
const nextIdx = (g, i, ok) => { for (let k = 1; k <= g.players.length; k++) { const j = (i + k) % g.players.length; if (ok(g.players[j])) return j; } return -1; };
function put(p, amount) { const a = Math.min(amount, p.chips); p.chips -= a; p.bet += a; p.total += a; if (!p.chips) p.allIn = true; }
function startHand(g) {
  for (const p of g.players) Object.assign(p, { cards: [], bet: 0, total: 0, folded: p.chips <= 0, allIn: false, acted: false, last: null, win: 0, score: 0, bluff: false, show: false });
  const live = p => !p.folded;
  g.dealer = nextIdx(g, g.dealer, live);
  g.deck = shuffle(newDeck()); g.board = []; g.street = 0; g.over = false; g.history = [];
  for (const p of g.players) if (live(p)) p.cards = [g.deck.pop(), g.deck.pop()];
  const n = g.players.filter(live).length;
  const sb = n === 2 ? g.dealer : nextIdx(g, g.dealer, live), bb = nextIdx(g, sb, live);
  put(g.players[sb], CONFIG.smallBlind); put(g.players[bb], CONFIG.bigBlind);
  g.cur = CONFIG.bigBlind; g.minRaise = CONFIG.bigBlind;
  advance(g, bb);
}
function advance(g, from) {
  const inHand = g.players.filter(p => !p.folded);
  if (inHand.length === 1) return finish(g);
  const able = inHand.filter(p => !p.allIn);
  const lonely = able.length === 1 && able[0].bet >= g.cur;
  const i = lonely ? -1 : nextIdx(g, from, p => !p.folded && !p.allIn && (!p.acted || p.bet < g.cur));
  if (i >= 0) { g.turn = i; return; }
  if (g.street === 3) return finish(g);
  g.street++;
  for (let k = 0; k < (g.street === 1 ? 3 : 1); k++) g.board.push(g.deck.pop());
  for (const p of g.players) { p.bet = 0; p.acted = false; if (!p.folded && !p.allIn) p.last = null; }
  g.cur = 0; g.minRaise = CONFIG.bigBlind;
  advance(g, g.dealer);
}
function act(g, type, to) {
  if (g.over) return;
  const i = g.turn, p = g.players[i], need = g.cur - p.bet;
  if (type === 'fold') { p.folded = true; p.last = ['fold']; }
  else if (type === 'raise' && !p.acted && p.chips > need) {
    to = Math.min(p.bet + p.chips, Math.max(Math.round(to), g.cur + g.minRaise));
    const inc = to - g.cur;
    put(p, to - p.bet); g.cur = to;
    if (inc >= g.minRaise) { g.minRaise = inc; g.players.forEach(o => { o.acted = false; }); }
    p.last = p.allIn ? ['allin'] : ['raise', to];
  } else { put(p, need); p.last = p.allIn ? ['allin'] : need > 0 ? ['call'] : ['check']; }
  p.acted = true;
  g.history.push([i, g.street, p.last[0], p.last[1] || 0]);
  advance(g, i);
}
function finish(g) {
  g.over = true; g.turn = -1;
  const inHand = g.players.filter(p => !p.folded);
  g.showdown = inHand.length > 1;
  if (g.showdown) for (const p of inHand) p.score = evaluate(p.cards.concat(g.board));
  let prev = 0;
  for (const lvl of [...new Set(g.players.map(p => p.total).filter(Boolean))].sort((a, b) => a - b)) {
    const payers = g.players.filter(p => p.total >= lvl), amount = (lvl - prev) * payers.length, can = payers.filter(p => !p.folded);
    prev = lvl;
    if (!can.length) { inHand[0].chips += amount; inHand[0].win += amount; continue; }
    const best = g.showdown ? Math.max(...can.map(p => p.score)) : 0;
    const winners = g.showdown ? can.filter(p => p.score === best) : can;
    if (payers.length === 1) { winners[0].chips += amount; continue; }
    winners.forEach((w, k) => { const share = Math.floor(amount / winners.length) + (k < amount % winners.length ? 1 : 0); w.chips += share; w.win += share; });
  }
}
/* Шансы на победу против случайных рук (чужие карты не используются) */
function equity(cards, board, opp, N) {
  const known = new Set(cards.concat(board).map(c => c.r * 4 + c.s));
  const deck = newDeck().filter(c => !known.has(c.r * 4 + c.s));
  let win = 0;
  for (let t = 0; t < N; t++) {
    shuffle(deck); let k = 0; const b = board.slice();
    while (b.length < 5) b.push(deck[k++]);
    const mine = evaluate(cards.concat(b)); let best = 0;
    for (let o = 0; o < opp; o++) best = Math.max(best, evaluate([deck[k++], deck[k++], ...b]));
    win += mine > best ? 1 : mine === best ? 0.5 : 0;
  }
  return win / N;
}
function hasDraw(cards, board) {
  if (board.length < 3 || board.length > 4) return false;
  const all = cards.concat(board);
  if ([0, 1, 2, 3].some(s => all.filter(c => c.s === s).length === 4 && cards.some(c => c.s === s))) return true;
  const have = new Set(all.map(c => c.r)); if (have.has(14)) have.add(1);
  for (let lo = 1; lo <= 10; lo++) if ([0, 1, 2, 3, 4].filter(k => have.has(lo + k)).length === 4) return true;
  return false;
}
/* style: aggr — агрессия, bluff — блеф, trap — ловушки, loose — широта игры (0..1) */
function botMove(g, style, ctx) {
  const p = g.players[g.turn], opp = g.players.filter(o => !o.folded && o !== p).length;
  const win = equity(p.cards, g.board, opp, 130);
  const power = win * (opp + 1) + (Math.random() - 0.5) * 0.45;
  const need = g.cur - p.bet, bank = pot(g), odds = need / (bank + need || 1);
  const size = f => g.cur + Math.max(g.minRaise, Math.round(bank * f / 5) * 5);
  const sizing = () => size([0.33, 0.5, 0.75, 1][Math.floor(Math.random() * 4)]);
  const tilt = ctx.tilt || 0, foldy = ctx.playerFoldRate || 0.5;
  const bluffP = style.bluff * (0.6 + foldy) * (opp <= 2 ? 1.3 : 0.6) + tilt * 0.1;
  // не больше трёх повышений за круг, и без крупной игры на слабой руке
  const raises = g.history.filter(h => h[1] === g.street && (h[2] === 'raise' || h[2] === 'allin')).length;
  if (need > CONFIG.bigBlind * 12 && win < 0.6 && power < 2.3) return ['fold'];
  if (!p.acted && raises < 3 && (raises === 0 || power > 1.8 || Math.random() < 0.25)) {
    if (power > 1.6) {
      if (g.street < 3 && need === 0 && Math.random() < style.trap) { p.trap = true; return ['call']; }
      return ['raise', Math.random() < 0.015 + tilt * 0.05 ? p.bet + p.chips : sizing()];
    }
    if (hasDraw(p.cards, g.board) && Math.random() < bluffP + 0.2) { p.bluff = true; return ['raise', size(0.66)]; }
    const story = p.story && g.street > 0 && Math.random() < 0.55;
    if (need <= bank * 0.3 && (story || Math.random() < bluffP * (need ? 0.35 : 0.8))) { p.bluff = power < 1; p.story = true; return ['raise', sizing()]; }
    if (power > 1.2 && Math.random() < style.aggr * 0.6) { p.story = true; return ['raise', sizing()]; }
  }
  if (need === 0) return ['call'];
  const margin = 1.1 - style.loose * 0.6 - tilt * 0.2;
  if ((win >= odds && power > margin) || (need <= CONFIG.bigBlind && power > margin - 0.3)) return ['call'];
  return ['fold'];
}
if (typeof document === 'undefined') { module.exports = { createGame, startHand, act, botMove, evaluate, equity, category, CONFIG }; return; }

/* ================= ДАННЫЕ ================= */
const L = () => ['ru', 'uk', 'en'].indexOf(S.set.lang);
const T = {
 poker:['Покер','Покер','Poker'], play:['Сколько ботов за столом?','Скільки ботів за столом?','How many bots?'],
 resume:['Продолжить игру','Продовжити гру','Resume game'], bosses:['Боссы','Боси','Bosses'], tour:['Турниры — скоро','Турніри — скоро','Tournaments — soon'],
 online:['Онлайн — скоро','Онлайн — скоро','Online — soon'], profile:['Профиль','Профіль','Profile'], shop:['Магазин','Магазин','Shop'],
 settings:['Настройки','Налаштування','Settings'], learn:['Обучение','Навчання','Tutorial'], dossier:['Досье','Досьє','Dossier'],
 hands:['Комбинации','Комбінації','Hand ranks'], history:['История','Історія','History'], back:['Назад','Назад','Back'], level:['Уровень','Рівень','Level'],
 fold:['Пас','Пас','Fold'], check:['Чек','Чек','Check'], call:['Колл','Кол','Call'], raise:['Рейз','Рейз','Raise'], allin:['ALL IN','ALL IN','ALL IN'],
 pre:['Чек/Пас','Чек/Пас','Check/Fold'], half:['½ банка','½ банку','½ pot'], potb:['Банк','Банк','Pot'], sure:['Точно ва-банк?','Точно ва-банк?','Go all in?'],
 bank:['Банк','Банк','Pot'], you:['Вы','Ви','You'], yourTurn:['Ваш ход','Ваш хід','Your turn'], next:['Следующая раздача','Наступна роздача','Next hand'],
 leave:['Выйти из-за стола','Вийти з-за столу','Leave table'], showc:['Показать карты','Показати карти','Show cards'], say:['Сказать','Сказати','Chat'],
 odds:['Шанс победы','Шанс перемоги','Win chance'], now:['У вас','У вас','You have'], got:['выиграл','виграв','won'],
 bluffed:['Это был блеф!','Це був блеф!','That was a bluff!'], newLvl:['Новый уровень','Новий рівень','Level up'], ach:['Достижения','Досягнення','Achievements'],
 stats:['Статистика','Статистика','Stats'], avatar:['Аватар','Аватар','Avatar'], frame:['Рамка','Рамка','Frame'], title:['Титул','Титул','Title'],
 trophies:['Зал трофеев','Зала трофеїв','Trophy hall'], backs:['Рубашки','Сорочки карт','Card backs'], tables:['Столы','Столи','Tables'],
 buy:['Купить','Купити','Buy'], use:['Выбрать','Обрати','Use'], used:['Выбрано','Обрано','Selected'], byLvl:['с уровня','з рівня','from level'],
 four:['4 цвета карт','4 кольори карт','Four-color deck'], big:['Крупные карты','Великі карти','Large cards'], left:['Кнопки слева','Кнопки зліва','Buttons on the left'],
 sound:['Звуки','Звуки','Sounds'], music:['Музыка','Музика','Music'], vibro:['Вибрация','Вібрація','Vibration'], vol:['Громкость','Гучність','Volume'],
 lang:['Язык','Мова','Language'], holiday:['Новогодний стол','Новорічний стіл','Holiday theme'], coach:['Калькулятор шансов','Калькулятор шансів','Odds calculator'],
 speed:['Скорость после паса','Швидкість після пасу','Speed after fold'], timer:['Таймер хода','Таймер ходу','Turn timer'],
 locked:['Откроется на уровне','Відкриється на рівні','Unlocks at level'], more:['Сыграйте ещё раздач','Зіграйте ще роздач','Play more hands'],
 bossWin:['Босс побеждён!','Боса переможено!','Boss defeated!'],
 played:['Раздач','Роздач','Hands'], wins:['Побед','Перемог','Wins'], biggest:['Крупнейший банк','Найбільший банк','Biggest pot'], caught:['Пойман блеф','Спіймано блеф','Bluffs caught']
};
const t = k => T[k][L()];
const HANDS = [['Старшая карта','Пара','Две пары','Тройка','Стрит','Флеш','Фулл-хаус','Каре','Стрит-флеш'],
 ['Старша карта','Пара','Дві пари','Трійка','Стрит','Флеш','Фул-хаус','Каре','Стрит-флеш'],
 ['High card','Pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush']];

/* ---------- боты ---------- */
const BOTS = {
  rocket:    { n:['Банан','Банан','Banana'], e:'🍌', st:{aggr:.8,bluff:.32,trap:.1,loose:.7} },
  wheel:     { n:['Лимон','Лимон','Lemon'], e:'🍋', st:{aggr:.5,bluff:.18,trap:.65,loose:.45} },
  slots:     { n:['Томат','Томат','Tomato'], e:'🍅', st:{aggr:.75,bluff:.22,trap:.05,loose:.6} },
  mines:     { n:['Огурец','Огірок','Cucumber'], e:'🥒', st:{aggr:.3,bluff:.05,trap:.25,loose:.2} },
  plinko:    { n:['Баклажан','Баклажан','Eggplant'], e:'🍆', st:{aggr:.6,bluff:.2,trap:.35,loose:.5} },
  scratch:   { n:['Редис','Редиска','Radish'], e:'🌶️', st:{aggr:.55,bluff:.25,trap:.15,loose:.65} },
  blackjack: { n:['Лук','Цибуля','Onion'], e:'🧅', st:{aggr:.5,bluff:.16,trap:.3,loose:.4} }
};
const BOSSES = [ {lvl:25,id:'mines',stack:3000,prize:1000,st:{aggr:.55,bluff:.1,trap:.5,loose:.4}},
  {lvl:50,id:'wheel',stack:4000,prize:2000,st:{aggr:.65,bluff:.25,trap:.7,loose:.55}},
  {lvl:75,id:'slots',stack:5000,prize:3500,st:{aggr:.9,bluff:.35,trap:.1,loose:.7}},
  {lvl:100,id:'rocket',stack:8000,prize:7000,st:{aggr:.85,bluff:.4,trap:.45,loose:.75}} ];

/* Реплики: общие по ситуациям + личные. Ни одна не повторяется, пока не кончится весь набор. */
const SAY = {
 raise:[['Поднимаем ставки!','Ну что, рискнёшь?','Мало. Добавлю.','Проверим твой карман','Я только разогреваюсь','Плати или беги','Дорого стало, да?','Мне нравится этот банк','Держи сюрприз','А так?','Смелые есть?','Подкину жару'],
        ['Піднімаємо ставки!','Ну що, ризикнеш?','Замало. Додам.','Плати або тікай','А отак?','Є сміливі?','Тримай сюрприз'],
        ['Raising!','Feeling lucky?','Not enough. More.','Pay or run','How about this?','Any heroes?','Surprise!']],
 call:[['Отвечаю','Посмотрим','Не напугал','Так и быть','Я в деле','Интересно...','Давай глянем','Просто так не уйду','Верю, но проверю','Ладно, держи','Любопытство дороже'],
       ['Відповідаю','Подивимось','Не налякав','Я в грі','Цікаво...','Гаразд'],['Call','Let us see','Not scared','I am in','Interesting...','Fine']],
 check:[['Пока помолчу','Чек','Твоя очередь','Не спешу','Жду','Тук-тук','Карты подумают за меня','Тишина перед бурей'],
        ['Поки помовчу','Твоя черга','Не поспішаю','Чекаю','Тук-тук'],['I wait','Your move','No rush','Knock knock']],
 fold:[['Не сегодня','Забирай','Я пас','Скучные карты','Живи пока','Отойду в сторонку','С такими только пасовать','В следующий раз','Даже не смешно','Берегу фишки'],
       ['Не сьогодні','Забирай','Я пас','Нудні карти','Наступного разу'],['Not today','Take it','I fold','Boring cards','Next time']],
 allin:[['ВСЁ в банк!','Пан или пропал!','Либо я, либо ты!','Ва-банк, дружок','Назад дороги нет','Смотри и учись','Всё или ничего'],
        ['УСЕ в банк!','Пан або пропав!','Або я, або ти!','Все або нічого'],['ALL IN!','All or nothing!','You or me!','No way back']],
 win:[['Это мой банк','Как по нотам','Спасибо за фишки','Учись, пока я добрый','Иначе и быть не могло','Приятно иметь дело','Ещё разок?','Моё!','Красиво вышло'],
      ['Це мій банк','Як по нотах','Дякую за фішки','Моє!','Ще разок?'],['My pot','Too easy','Thanks for the chips','Mine!','Again?']],
 lose:[['Повезло тебе','Я это запомню','В следующий раз отыграюсь','Ну и ну','Карты против меня','Наслаждайся, пока можешь','Это была разминка','Подозрительно...','Ладно, твоя взяла'],
       ['Пощастило тобі','Я це запам’ятаю','Відіграюся','Підозріло...'],['Lucky you','I will remember that','Revenge is coming','Suspicious...']]
};
const OWN = {
 rocket:['Скользкая ситуация, да?','Я бы на твоём месте сбежал','Банановый сюрприз!','Очищу тебя до кожуры','Жёлтый свет: тормози','Я сегодня спелый и дерзкий','Поскользнёшься же','Шкурку не жалко, а фишки?','Улыбка стоит денег','Боишься бананов?','Сочная раздача','Я не фрукт, я проблема'],
 wheel:['Улыбаюсь не просто так','Кисло тебе будет','Проверим твои нервы','Выжму всё до капли','С цедрой или без?','Я подожду... пока','Тихий омут, дружок','Витамин поражения','Морщишься уже?','Лимонад из твоих фишек','Сладко не обещал','Хитрость — мой сок'],
 slots:['Опять?! Ну держись!','Я уже красный от злости!','Не зли меня!','Сейчас будет соус','Кетчуп из тебя сделаю','Моё терпение лопнуло','Я спелый для драки','Ещё слово — и ва-банк','Горячий томат идёт','Ты это специально?!','Давить будешь не меня','Закипаю!'],
 mines:['Спешить некуда','Холодный расчёт, дружок','Свежо и спокойно','Я всё посчитал','Осторожность не порок','Хрустящее решение','Без паники','Маринуйся пока','Семь раз отмерь','Зелёный свет мне','Тише едешь — богаче будешь','Нервы в рассоле'],
 plinko:['Мне скучно. Повышаю','Интересный выбор…','Фиолетовое настроение','Я читал эту книгу','Как предсказуемо','Тень уже за спиной','Изысканный ход, не находишь?','Ты меня развлекаешь','Баклажаны не плачут','Театр одного овоща','Занавес скоро','Мрачно? Для тебя'],
 scratch:['Маленький, да удаленький!','А вот и сюрприз','Хрусть — и нет фишек','Остренько, да?','Ботва дыбом!','Не смотри свысока','Я быстрый, не уследишь','Корешки у меня крепкие','Щипать буду долго','Розовый, но опасный','Грядка моя!','Бойся мелких'],
 blackjack:['Слой за слоем раскусил','Я всё помню','Только не плачь потом','Глаза режет? Привыкай','Старый лук лучше двух','Я тебя насквозь вижу','Семь слоёв обороны','Горькая правда идёт','Без слёз не взглянешь','Наблюдаю за тобой','Ты повторяешься','Опыт не пропьёшь']
};
const MY = [['Ну и карты!','Блефуешь!','Красиво!','Боишься?','Удачи всем','Ха-ха!','Повезло…','Смотри сюда','😎','😂','🔥','🤔','😱','👏','🃏','🎄'],
 ['Оце карти!','Блефуєш!','Гарно!','Боїшся?','Всім удачі','Ха-ха!','Пощастило…','Дивись сюди','😎','😂','🔥','🤔','😱','👏','🃏','🎄'],
 ['What cards!','You are bluffing!','Nice!','Scared?','Good luck','Ha-ha!','Lucky…','Watch this','😎','😂','🔥','🤔','😱','👏','🃏','🎄']];

/* ---------- награды ---------- */
const BACKS = [
 {id:'red',n:'Классика',price:0,css:'repeating-linear-gradient(45deg,#a92c2c 0 4px,#d8483f 4px 8px)'},
 {id:'blue',n:'Синяя',price:500,css:'repeating-linear-gradient(45deg,#1d3f8f 0 4px,#3567c9 4px 8px)'},
 {id:'green',n:'Грядка',price:1200,css:'repeating-linear-gradient(90deg,#1f6b30 0 4px,#46a853 4px 8px)'},
 {id:'violet',n:'Баклажан',price:2500,css:'radial-gradient(circle,#c77dff 20%,#3c096c 22%) 0 0/10px 10px'},
 {id:'black',n:'Мафия',price:5000,css:'repeating-linear-gradient(45deg,#111 0 5px,#c8912a 5px 6px)'} ];
const LVL_BACKS = Array.from({length:10},(_, i)=>{ const lv=5+i*10, h=i*36;
  return {id:'l'+lv,n:'★ '+lv,lvl:lv,css:`conic-gradient(from 45deg,hsl(${h},80%,35%),hsl(${h+50},90%,62%),hsl(${h},80%,35%),hsl(${h+50},90%,62%),hsl(${h},80%,35%)) 0 0/18px 18px`}; });
const TABLES = [ {id:'green',n:'Двор',price:0,c:['#2f8a4c','#124225']}, {id:'bar',n:'Бар',price:1500,c:['#8a4b22','#3a1c0a']},
 {id:'castle',n:'Замок',price:4000,c:['#5a3b8f','#211238']} ];
const LVL_TABLES = Array.from({length:10},(_, i)=>{ const lv=(i+1)*10, h=190+i*33;
  return {id:'t'+lv,n:'★ '+lv,lvl:lv,c:[`hsl(${h},55%,40%)`,`hsl(${h},60%,14%)`]}; });
const FRAMES = [[1,'#6b4a14'],[10,'#cd7f32'],[20,'#c0c0c0'],[30,'#ffd24a'],[40,'#3ddc84'],[50,'#36c5ff'],[60,'#c77dff'],[70,'#ff5d8f'],[80,'#ff3b30'],[90,'#fff'],[100,'#00ffe0']];
const TITLES = [[1,['Новичок','Новачок','Rookie']],[10,['Игрок','Гравець','Player']],[20,['Хитрец','Хитрун','Trickster']],[35,['Мастер блефа','Майстер блефу','Bluff master']],
 [50,['Гроза квартала','Гроза кварталу','Terror of the block']],[75,['Дон грядки','Дон грядки','Garden don']],[100,['Легенда','Легенда','Legend']]];
const ACH = [
 ['first',['Первая победа','Перша перемога','First win'],s=>s.wins>=1],
 ['w25',['25 побед','25 перемог','25 wins'],s=>s.wins>=25],
 ['w100',['100 побед','100 перемог','100 wins'],s=>s.wins>=100],
 ['h100',['100 раздач','100 роздач','100 hands'],s=>s.played>=100],
 ['catch',['Поймал блеф','Спіймав блеф','Bluff caught'],s=>s.caught>=1],
 ['catch10',['Детектор лжи','Детектор брехні','Lie detector'],s=>s.caught>=10],
 ['trash',['Победа со старшей картой','Перемога зі старшою картою','Won with high card'],s=>s.trash>=1],
 ['steal',['Забрал банк блефом','Забрав банк блефом','Stole a pot'],s=>s.steals>=1],
 ['flush',['Флеш или выше','Флеш або вище','Flush or better'],s=>s.best>=5],
 ['boat',['Фулл-хаус или выше','Фул-хаус або вище','Full house or better'],s=>s.best>=6],
 ['big',['Банк 3000+','Банк 3000+','Pot 3000+'],s=>s.biggest>=3000],
 ['boss',['Победитель босса','Переможець боса','Boss slayer'],s=>s.bosses>=1] ];
const LESSONS = [
 [['Цель','Собери лучшую комбинацию из 5 карт или заставь всех сбросить. У тебя 2 свои карты и до 5 общих.'],['Блайнды и дилер','Ⓓ отмечает дилера. Двое после него ставят обязательные ставки 10 и 20.'],['Четыре круга','Префлоп (только свои карты), флоп (3 общие), тёрн (4-я), ривер (5-я). Потом вскрытие.'],['Действия','Пас: сбросить карты. Чек: пропустить, если ставки нет. Колл: уравнять. Рейз: повысить. ALL IN: всё.'],['Комбинации','Список по старшинству открывается кнопкой «Комбинации».'],['Позиция','Чем позже ты ходишь, тем больше знаешь о соперниках.'],['Блеф','Ставь на слабой руке, когда соперников мало и все проявляют слабость. Не слишком часто.'],['Шансы банка','Колл выгоден, если шанс победы больше доли колла в банке после него. Включи калькулятор в настройках.']],
 [['Мета','Збери найкращу комбінацію з 5 карт або змусь усіх скинути. У тебе 2 свої карти й до 5 спільних.'],['Блайнди та дилер','Ⓓ позначає дилера. Двоє після нього ставлять 10 і 20.'],['Чотири кола','Префлоп, флоп (3 карти), терн (4-та), рівер (5-та). Потім розкриття.'],['Дії','Пас: скинути. Чек: пропустити без ставки. Кол: зрівняти. Рейз: підняти. ALL IN: усе.'],['Комбінації','Список за старшинством під кнопкою «Комбінації».'],['Позиція','Що пізніше ходиш, то більше знаєш.'],['Блеф','Став на слабкій руці, коли суперників мало. Не надто часто.'],['Шанси банку','Кол вигідний, якщо шанс перемоги більший за частку колу в банку.']],
 [['Goal','Make the best five-card hand or make everyone fold. You have 2 cards plus up to 5 shared ones.'],['Blinds and dealer','Ⓓ marks the dealer. The next two players post 10 and 20.'],['Four rounds','Preflop, flop (3 cards), turn (4th), river (5th), then showdown.'],['Actions','Fold, check, call, raise, or all in.'],['Hand ranks','Open the hand ranks button to see the order.'],['Position','Acting later gives you more information.'],['Bluffing','Bet a weak hand when few opponents remain. Not too often.'],['Pot odds','Call when your win chance beats the call share of the final pot.']]
];

/* ================= СОСТОЯНИЕ ================= */
const month = new Date().getMonth();
const DEF = { chips: CONFIG.startChips, xp: 0, lvl: 1, back: 'red', table: 'green', frame: 0, title: 0, avatar: 'blackjack', owned: ['red','green'],
  stats: { played:0, wins:0, caught:0, trash:0, steals:0, best:0, biggest:0, bosses:0, folds:0 }, ach: [], beaten: [], dossier: {}, g: null,
  set: { lang:'ru', four:false, big:false, left:false, sound:true, music:false, vibro:true, vol:50, holiday: month === 11 || month === 0, coach:false, speed:2, timer:true } };
const KEY = 'chipalino_poker_v2';
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
S = S ? Object.assign({}, DEF, S, { set: Object.assign({}, DEF.set, S.set), stats: Object.assign({}, DEF.stats, S.stats) }) : JSON.parse(JSON.stringify(DEF));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const need = () => 50 + S.lvl * 5;

let root, view = 'menu', timer = 0, clock = 0, left = 0, pre = false, toast = '', toastT = 0, boardSeen = 0, chat = false, open_ = false, lesson = 0;
const G = () => S.g;
const rnd = a => a[Math.floor(Math.random() * a.length)];
const el = h => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };

/* ---------- звук ---------- */
let ac, musicT;
function tone(f, dur, type, vol, when) {
  if (!ac) return;
  const o = ac.createOscillator(), v = ac.createGain(), at = ac.currentTime + (when || 0);
  o.type = type || 'sine'; o.frequency.value = f;
  v.gain.setValueAtTime(Math.max(0.0001, vol * S.set.vol / 100), at); v.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(v).connect(ac.destination); o.start(at); o.stop(at + dur);
}
function sfx(k) {
  if (!S.set.sound || !open_) return;
  ({ card:()=>tone(900,.05,'triangle',.25), chip:()=>{tone(1600,.06,'square',.08);tone(2100,.08,'square',.06,.05);},
     fold:()=>tone(180,.12,'sine',.25), turn:()=>{tone(660,.1,'sine',.25);tone(880,.14,'sine',.25,.09);},
     win:()=>[523,659,784,1046].forEach((f,i)=>tone(f,.2,'triangle',.3,i*.1)) }[k] || (()=>{}))();
}
/* музыка бара: простая басовая петля */
function music() {
  clearInterval(musicT);
  if (!S.set.music || !open_) return;
  let i = 0; const bass = [110,0,131,147,165,0,147,131,98,0,117,131,147,0,131,117], lead = [440,523,494,392];
  musicT = setInterval(() => { const f = bass[i % 16]; if (f) tone(f, .35, 'triangle', .18); if (i % 8 === 4) tone(lead[(i >> 3) % 4], .7, 'sine', .07); i++; }, 330);
}
const buzz = ms => { if (S.set.vibro && navigator.vibrate) navigator.vibrate(ms); };

/* ================= ИГРА ================= */
const botName = p => p.boss ? '👑 ' + BOTS[p.id].n[L()] : BOTS[p.id].n[L()];
const pname = p => p.human ? t('you') : botName(p);
function speak(p, kind, chance) {
  if (p.human || Math.random() > chance) return;
  const g = G();
  g.used = g.used || {};
  let pool = SAY[kind][L()].slice();
  if (L() === 0 && kind !== 'fold' && kind !== 'lose') pool = pool.concat(OWN[p.id]);
  const used = g.used[p.id] = g.used[p.id] || [];
  let free = pool.filter(x => !used.includes(x));
  if (!free.length) { g.used[p.id] = []; free = pool; }
  p.say = rnd(free); g.used[p.id].push(p.say); p.sayAt = Date.now();
}
function newBot(id, stack, st, boss) {
  const mood = () => (Math.random() - 0.5) * 0.25, c = v => Math.max(0.02, Math.min(0.95, v));
  return { id, chips: stack, start: stack, boss, tilt: 0,
    st: { aggr: c(st.aggr + mood()), bluff: c(st.bluff + mood() / 2), trap: c(st.trap + mood()), loose: c(st.loose + mood()) } };
}
function refill(p) { if (p.chips < CONFIG.bigBlind) p.chips = p.human ? CONFIG.startChips : p.start; }
function sit(n, boss) {
  if (G()) S.chips = G().players[0].chips;
  const me = { human: true, chips: S.chips };
  refill(me);
  const ids = shuffle(Object.keys(BOTS)).slice(0, n);
  const bots = boss ? [Object.assign(newBot(boss.id, boss.stack, boss.st, boss.lvl), { prize: boss.prize })] : ids.map(id => newBot(id, CONFIG.startChips, BOTS[id].st));
  S.g = createGame([me, ...bots]);
  view = 'table'; deal();
}
function deal() {
  const g = G(); g.players.forEach(refill); g.players.forEach(p => { p.story = false; p.say = ''; });
  g.done = false; g.note = ''; pre = false; boardSeen = 0;
  startHand(g); sfx('card'); step();
}
function move(type, to) {
  const g = G(), i = g.turn, p = g.players[i], before = g.board.length;
  clearTimeout(timer); clearInterval(clock); left = 0;
  act(g, type, to);
  const k = g.history[g.history.length - 1][2];
  if (k === 'fold') { sfx('fold'); if (p.human) S.stats.folds++; } else if (k !== 'check') sfx('chip');
  speak(p, k, k === 'allin' ? 1 : k === 'raise' ? .7 : .25);
  if (g.board.length > before) sfx('card');
  step();
}
function step() {
  const g = G();
  clearTimeout(timer); clearInterval(clock); left = 0;
  if (g.over && !g.done) settle();
  save(); render();
  if (!open_ || view !== 'table' || g.over) return;
  const me = g.players[0];
  if (g.turn === 0) {
    if (pre) { pre = false; return move(g.cur > me.bet ? 'fold' : 'call'); }
    sfx('turn'); buzz(60); startClock(CONFIG.turnSeconds);
  } else {
    const b = g.players[g.turn];
    const fast = me.folded ? S.set.speed : 1;
    timer = setTimeout(() => {
      const [a, to] = botMove(g, b.st, { tilt: b.tilt, playerFoldRate: S.stats.played ? S.stats.folds / S.stats.played : .5 });
      move(a, to);
    }, CONFIG.botDelay * (0.6 + Math.random() * 0.8) / fast);
  }
}
function startClock(sec) {
  if (!S.set.timer) return;
  left = sec; paintClock();
  clock = setInterval(() => {
    left--; paintClock();
    if (left <= 0) { const g = G(); move(g.cur > g.players[0].bet ? 'fold' : 'call'); }
  }, 1000);
}
function paintClock() { const b = root.querySelector('.clock i'); if (b) b.style.width = (100 * left / CONFIG.turnSeconds) + '%'; }
function notify(msg) { toast = msg; clearTimeout(toastT); toastT = setTimeout(() => { toast = ''; const n = root.querySelector('.toast'); if (n) n.remove(); }, 3500); }
function addXp(n) {
  S.xp += n;
  while (S.lvl < 100 && S.xp >= need()) {
    S.xp -= need(); S.lvl++;
    let msg = `⭐ ${t('newLvl')}: ${S.lvl}`;
    if (S.lvl % 5 === 0) { const gift = S.lvl * 20; G().players[0].chips += gift; msg += ` · +${gift} 🪙`; }
    notify(msg); sfx('win');
  }
}
function settle() {
  const g = G(), me = g.players[0], s = S.stats, total = pot(g);
  g.done = true;
  s.played++;
  g.players.slice(1).forEach(b => {
    const d = S.dossier[b.id] = S.dossier[b.id] || { hands:0, raises:0, folds:0, bluffs:0 };
    d.hands++; d.raises += g.history.filter(h => g.players[h[0]] === b && h[2] === 'raise').length;
    if (b.folded) d.folds++;
    if (b.bluff && !b.folded && g.showdown) d.bluffs++;
    b.tilt = b.win ? 0 : b.total > 300 ? 1 : b.tilt * 0.6;
    if (b.win) speak(b, 'win', .8); else if (b.total > 100 && !b.folded) speak(b, 'lose', .7);
  });
  if (me.win) {
    s.wins++; sfx('win'); buzz([60, 60, 120]);
    s.biggest = Math.max(s.biggest, total);
    if (g.showdown) {
      s.best = Math.max(s.best, category(me.score));
      if (category(me.score) === 0) s.trash++;
      if (g.players.some(b => !b.human && !b.folded && b.bluff)) { s.caught++; g.note = t('bluffed'); }
    } else {
      if (me.cards.length && g.board.length >= 3 && category(evaluate(me.cards.concat(g.board))) === 0) s.steals++;
    }
  } else if (!g.showdown) {
    const w = g.players.find(p => p.win);
    if (w && w.bluff && Math.random() < 0.4) { w.show = true; g.note = `${botName(w)}: ${t('bluffed')}`; }
  }
  const boss = g.players[1];
  if (boss.boss && boss.chips < CONFIG.bigBlind && !g.beatBoss) {
    g.beatBoss = true; s.bosses++; S.beaten.push(boss.boss); me.chips += boss.prize; notify(`👑 ${t('bossWin')} +${boss.prize} 🪙`);
  }
  addXp(10 + (me.win ? 20 : 0));
  for (const [id, name, ok] of ACH) if (!S.ach.includes(id) && ok(s)) { S.ach.push(id); notify('🏆 ' + name[L()]); }
  S.chips = me.chips;
}

/* ================= ЭКРАНЫ ================= */
const allBacks = () => BACKS.concat(LVL_BACKS), allTables = () => TABLES.concat(LVL_TABLES);
const owns = x => x.lvl ? S.lvl >= x.lvl : S.owned.includes(x.id);
function cardHTML(c, cls) {
  if (!c) return `<div class="card back ${cls || ''}"></div>`;
  const color = S.set.four ? ['#151515','#d02b2b','#1f5fd6','#13863a'][c.s] : c.s === 1 || c.s === 2 ? '#d02b2b' : '#151515';
  return `<div class="card ${cls || ''}" style="color:${color}"><span>${c.r === 10 ? '10' : RANKS[c.r - 2]}</span><span>${SUITS[c.s]}</span></div>`;
}
const ava = id => `<div class="ava"><img src="${CONFIG.imgPath}${id}.png" alt="" onerror="this.parentNode.textContent='${BOTS[id].e}'"></div>`;
const actText = a => !a ? '' : a[0] === 'raise' ? `${t('raise')} ${a[1]}` : t(a[0]);
const btn = (a, label, cls, arg) => `<button data-a="${a}" data-v="${arg === undefined ? '' : arg}" class="${cls || ''}">${label}</button>`;
const head = title => `<div class="top">${btn('go', '‹', '', 'menu')}<span>${title}</span><span>🪙 ${S.chips}</span></div>`;

function menuView() {
  const xp = Math.round(100 * S.xp / need());
  return `<div class="top"><span>CHIPALINO POKER</span><span>🪙 ${S.chips}</span></div>
  <div class="box center"><div class="me-ava" style="border-color:${FRAMES[S.frame][1]}">${ava(S.avatar)}</div><b>${TITLES[S.title][1][L()]}</b><div>${t('level')} ${S.lvl}</div><div class="bar"><i style="width:${xp}%"></i></div></div>
  ${G() ? btn('resume', '▶ ' + t('resume'), 'go wide') : ''}
  <div class="center"><p>${t('play')}</p>${[1,2,3,4,5,6,7].map(n => btn('sit', n, 'num', n)).join('')}</div>
  <div class="grid">${[['bosses','👑'],['learn','🎓'],['profile','👤'],['shop','🛒'],['dossier','🗂'],['settings','⚙️']].map(([k, i]) => btn('go', i + ' ' + t(k), '', k)).join('')}
  <button class="soon" disabled>🏆 ${t('tour')}</button><button class="soon" disabled>🌐 ${t('online')}</button></div>`;
}
function tableView() {
  const g = G(), me = g.players[0], needCall = g.cur - me.bet, mine = !g.over && g.turn === 0;
  const table = allTables().find(x => x.id === S.table) || TABLES[0];
  const bots = g.players.slice(1).map((p, i) => `<div class="seat ${g.turn === i + 1 ? 'turn' : ''} ${p.folded ? 'out' : ''}">
    ${p.say && Date.now() - p.sayAt < 3500 ? `<div class="bubble">${p.say}</div>` : ''}${ava(p.id)}
    <div>${botName(p)}${g.dealer === i + 1 ? ' Ⓓ' : ''}</div><div>🪙 ${p.chips}</div>
    <div class="cards">${p.cards.map(c => cardHTML(p.show || (g.over && g.showdown && !p.folded) ? c : null)).join('')}</div>
    <div>${actText(p.last) || '&nbsp;'}</div></div>`).join('');
  const canRaise = mine && !me.acted && me.chips > needCall, max = me.bet + me.chips;
  const clamp = v => Math.min(max, Math.max(g.cur + g.minRaise, Math.round(v)));
  const bank = pot(g);
  const side = canRaise ? `<div class="side">${[['×2', g.cur * 2 || CONFIG.bigBlind * 2], ['×3', g.cur * 3 || CONFIG.bigBlind * 3], [t('half'), g.cur + (bank + needCall) / 2], [t('potb'), g.cur + bank + needCall]]
      .map(([l, v]) => btn('raise', `${l}<small>${clamp(v)}</small>`, '', clamp(v))).join('')}${btn('allin', 'ALL IN', 'red', max)}</div>` : '';
  let controls;
  if (g.over) controls = `${btn('next', t('next'), 'go')}${me.folded && !me.show ? btn('show', t('showc')) : ''}${btn('leave', t('leave'))}`;
  else if (mine) controls = btn('fold', t('fold')) + btn('call', needCall > 0 ? `${t('call')} ${Math.min(needCall, me.chips)}` : t('check'), 'go');
  else controls = me.folded || me.allIn ? '' : btn('pre', `${pre ? '☑' : '☐'} ${t('pre')}`);
  const winners = g.players.filter(p => p.win).map(p => `${pname(p)}: +${p.win}${g.showdown ? ` (${HANDS[L()][category(p.score)]})` : ''}`).join('<br>');
  let hint = '';
  if (!me.folded && me.cards.length) {
    hint = `${t('now')}: <b>${HANDS[L()][category(evaluate(me.cards.concat(g.board)))]}</b>`;
    if (S.set.coach && !g.over) {
      const key = g.board.length + ':' + g.players.filter(p => !p.folded).length + ':' + me.cards.map(c => c.r * 4 + c.s);
      if (g.oddsKey !== key) { g.oddsKey = key; g.odds = Math.round(100 * equity(me.cards, g.board, g.players.filter(p => !p.folded).length - 1, 600)); }
      hint += ` · ${t('odds')} ≈ ${g.odds}%`;
    }
  }
  const fresh = i => i >= boardSeen ? 'deal' : '';
  const board = g.board.map((c, i) => cardHTML(c, fresh(i))).join('');
  boardSeen = g.board.length;
  return `<div class="top">${btn('go', '‹', '', 'menu')}<span>${btn('go', '?', '', 'ranks')}${btn('go', '📜', '', 'history')}${btn('go', '⚙️', '', 'settings')}</span><span>🪙 ${me.chips}</span></div>
    <div class="bots">${bots}</div>
    <div class="table" style="background:radial-gradient(${table.c[0]},${table.c[1]})"><div class="${bank ? 'pot' : ''}">${t('bank')}: <b>${bank}</b> 🪙</div><div class="cards">${board}</div>
      <div>${g.over ? winners + (g.note ? `<div class="gold">${g.note}</div>` : '') : mine ? t('yourTurn') : '… ' + pname(g.players[g.turn])}</div></div>
    <div class="play ${S.set.left ? 'l' : ''}"><div class="hand">
      ${me.say && Date.now() - me.sayAt < 3500 ? `<div class="bubble static">${me.say}</div>` : ''}
      <div><span class="mini" style="border-color:${FRAMES[S.frame][1]}">${ava(S.avatar)}</span>${t('you')}${g.dealer === 0 ? ' Ⓓ' : ''} · ${actText(me.last)}</div>
      <div class="cards">${me.cards.map(c => cardHTML(c, g.board.length ? '' : 'deal')).join('')}</div>
      <div class="hint">${hint}</div>${mine && S.set.timer ? '<div class="bar clock"><i style="width:100%"></i></div>' : ''}
      <div class="btns">${controls}${btn('chat', '💬')}</div>
      ${chat ? `<div class="btns chat">${MY[L()].map(x => btn('tell', x, '', x)).join('')}</div>` : ''}</div>${side}</div>`;
}
function panel(title, body) {
  return `${head(title)}${body}${G() ? btn('resume', '▶ ' + t('resume'), 'go wide') : ''}${btn('go', t('back'), 'wide', 'menu')}`;
}
const VIEWS = {
  menu: menuView, table: tableView,
  bosses: () => panel(t('bosses'), BOSSES.map((b, i) => `<div class="row">${ava(b.id)}<div><b>👑 ${BOTS[b.id].n[L()]}</b>${S.beaten.includes(b.lvl) ? ' ✅' : ''}<br>🪙 ${b.stack} → +${b.prize}</div>
    ${S.lvl >= b.lvl ? btn('boss', '⚔️', 'go', i) : `<span>🔒 ${t('level')} ${b.lvl}</span>`}</div>`).join('')),
  learn: () => { const a = LESSONS[L()], s = a[lesson]; return panel(t('learn'), `<div class="box"><h3>${lesson + 1}/${a.length}. ${s[0]}</h3><p>${s[1]}</p></div>
    <div class="btns">${btn('lesson', '◀', '', -1)}${btn('lesson', '▶', 'go', 1)}${btn('go', t('hands'), '', 'ranks')}</div>`); },
  ranks: () => panel(t('hands'), ['A♠ K♠ Q♠ J♠ 10♠','9♣ 9♦ 9♥ 9♠ 2♦','K♠ K♦ K♣ 4♥ 4♠','A♥ J♥ 8♥ 5♥ 2♥','9♠ 8♦ 7♣ 6♥ 5♠','Q♠ Q♦ Q♣ 7♥ 2♠','J♠ J♦ 5♣ 5♥ A♠','10♠ 10♦ K♣ 7♥ 3♠','A♠ J♦ 8♣ 5♥ 2♠']
    .map((ex, i) => `<div class="row"><b>${i + 1}. ${HANDS[L()][8 - i]}</b><span>${ex}</span></div>`).join('')),
  history: () => { const g = G(); return panel(t('history'), g && g.history.length ? g.history.map(h => `<div class="row"><span>${['Preflop','Flop','Turn','River'][h[1]]} · ${pname(g.players[h[0]])}</span><b>${actText([h[2], h[3]])}</b></div>`).join('') : '<p class="center">—</p>'); },
  profile: () => panel(t('profile'), `
    <h3>${t('avatar')}</h3><div class="pick">${Object.keys(BOTS).map(id => btn('avatar', ava(id), S.avatar === id ? 'sel' : '', id)).join('')}</div>
    <h3>${t('frame')}</h3><div class="pick">${FRAMES.map(([lv, c], i) => S.lvl >= lv ? `<button data-a="frame" data-v="${i}" class="dot ${S.frame === i ? 'sel' : ''}" style="background:${c}"></button>` : `<span class="lock">🔒${lv}</span>`).join('')}</div>
    <h3>${t('title')}</h3><div class="pick">${TITLES.map(([lv, n], i) => S.lvl >= lv ? btn('title', n[L()], S.title === i ? 'sel' : '', i) : `<span class="lock">🔒${lv}</span>`).join('')}</div>
    <h3>${t('stats')}</h3>${[['played'],['wins'],['biggest'],['caught']].map(([k]) => `<div class="row"><span>${t(k)}</span><b>${S.stats[k]}</b></div>`).join('')}
    <h3>${t('ach')} ${S.ach.length}/${ACH.length}</h3>${ACH.map(([id, n]) => `<div class="row ${S.ach.includes(id) ? '' : 'dim'}"><span>${S.ach.includes(id) ? '🏆' : '🔒'} ${n[L()]}</span></div>`).join('')}
    <h3>${t('trophies')}</h3><div class="pick">${allBacks().filter(owns).map(b => `<div class="card" style="background:${b.css}"></div>`).join('')}${S.beaten.map(() => '<span style="font-size:36px">👑</span>').join('')}</div>`),
  shop: () => { const item = (x, kind, look) => `<div class="row">${look}<span>${x.n}</span>${owns(x)
      ? btn('use', S[kind] === x.id ? t('used') : t('use'), S[kind] === x.id ? 'sel' : '', kind + ':' + x.id)
      : x.lvl ? `<span>🔒 ${t('byLvl')} ${x.lvl}</span>` : btn('buy', `${t('buy')} ${x.price}`, 'go', kind + ':' + x.id)}</div>`;
    return panel(t('shop'), `<h3>${t('backs')}</h3>${allBacks().map(x => item(x, 'back', `<div class="card" style="background:${x.css}"></div>`)).join('')}
      <h3>${t('tables')}</h3>${allTables().map(x => item(x, 'table', `<div class="swatch" style="background:radial-gradient(${x.c[0]},${x.c[1]})"></div>`)).join('')}`); },
  dossier: () => panel(t('dossier'), Object.keys(BOTS).map(id => { const d = S.dossier[id] || { hands:0 }, st = BOTS[id].st;
    const style = [st.bluff > .24 ? ['часто блефует','часто блефує','bluffs a lot'] : st.bluff < .1 ? ['почти не блефует','майже не блефує','rarely bluffs'] : ['иногда блефует','інколи блефує','bluffs sometimes'],
      st.trap > .5 ? ['любит ловушки','любить пастки','loves traps'] : st.aggr > .7 ? ['давит ставками','тисне ставками','pushes hard'] : ['играет ровно','грає рівно','steady']].map(x => x[L()]).join(', ');
    return `<div class="row">${ava(id)}<div><b>${BOTS[id].n[L()]}</b><br>${d.hands < 10 ? `🔒 ${t('more')}: ${10 - d.hands}` : style}${d.hands >= 30 ? `<br>${t('raise')}: ${d.raises} · ${t('fold')}: ${d.folds}/${d.hands}` : ''}</div></div>`; }).join('')),
  settings: () => { const s = S.set, sw = (k, label) => `<div class="row"><span>${label}</span>${btn('toggle', s[k] ? 'ON' : 'OFF', s[k] ? 'go' : '', k)}</div>`;
    return panel(t('settings'), `<div class="row"><span>${t('lang')}</span><span>${['ru','uk','en'].map(x => btn('lang', x.toUpperCase(), s.lang === x ? 'sel' : '', x)).join('')}</span></div>
      ${['four','big','left','coach','timer','sound','music','vibro','holiday'].map(k => sw(k, t(k))).join('')}
      <div class="row"><span>${t('speed')}</span><span>${[1,2,3].map(x => btn('speed', '×' + x, s.speed === x ? 'sel' : '', x)).join('')}</span></div>
      <div class="row"><span>${t('vol')}</span><input type="range" min="0" max="100" value="${s.vol}"></div>`); }
};
function render() {
  if (!root || !open_) return;
  const back = allBacks().find(x => x.id === S.back) || BACKS[0], top = root.scrollTop;
  root.className = `${S.set.big ? 'big' : ''} ${S.set.holiday ? 'xmas' : ''}`;
  root.style.setProperty('--back', back.css);
  root.innerHTML = VIEWS[view]() + (toast ? `<div class="toast">${toast}</div>` : '') + (S.set.holiday ? '<div class="snow">' + Array.from({length:18}, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:-${(i * 13) % 9}s">❄</i>`).join('') + '</div>' : '');
  root.scrollTop = top;
  if (view === 'table' && left) paintClock();
}
function go(v) {
  clearTimeout(timer); clearInterval(clock); left = 0; chat = false; view = v; root.scrollTop = 0; render();
}
function onClick(e) {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (x) {} music(); }
  const b = e.target.closest('button'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, g = G(), mine = g && !g.over && g.turn === 0 && view === 'table';
  if (a === 'go') return go(v);
  if (a === 'sit') return sit(Number(v));
  if (a === 'boss') return sit(1, BOSSES[v]);
  if (a === 'resume') { view = 'table'; return step(); }
  if (a === 'next') return deal();
  if (a === 'leave') { S.chips = g.players[0].chips; S.g = null; save(); return go('menu'); }
  if (mine && a === 'fold') return move('fold');
  if (mine && a === 'call') return move('call');
  if (mine && a === 'raise') return move('raise', Number(v));
  if (mine && a === 'allin') { if (window.confirm(t('sure')) && G().turn === 0 && !G().over) move('raise', Number(v)); return; }
  if (a === 'pre') pre = !pre;
  if (a === 'show') { g.players[0].show = true; g.players[0].say = '👀'; g.players[0].sayAt = Date.now(); const bot = g.players.find((p, i) => i); speak(bot, 'call', 1); }
  if (a === 'chat') chat = !chat;
  if (a === 'tell') { chat = false; g.players[0].say = v; g.players[0].sayAt = Date.now(); if (Math.random() < .5) speak(rnd(g.players.slice(1)), rnd(['check','call']), 1); }
  if (a === 'show' && g.players[0].show) g.players[0].say = g.players[0].cards.map(c => (c.r === 10 ? '10' : RANKS[c.r - 2]) + SUITS[c.s]).join(' ');
  if (a === 'lesson') lesson = (lesson + Number(v) + LESSONS[0].length) % LESSONS[0].length;
  if (a === 'avatar') S.avatar = v;
  if (a === 'frame' || a === 'title') S[a] = Number(v);
  if (a === 'lang') { S.set.lang = v; if (g) g.used = {}; label(); }
  if (a === 'speed') S.set.speed = Number(v);
  if (a === 'toggle') { S.set[v] = !S.set[v]; music(); }
  if (a === 'use' || a === 'buy') {
    const [kind, id] = v.split(':'), x = (kind === 'back' ? allBacks() : allTables()).find(y => y.id === id);
    if (a === 'buy') {
      // во время раздачи покупки закрыты, чтобы не менять стек на столе
      if (g && !g.over) { notify('⏳ ' + t('next')); return render(); }
      if (S.chips < x.price) return;
      S.chips -= x.price; S.owned.push(id); if (g) g.players[0].chips = S.chips;
    }
    S[kind] = id;
  }
  save(); render();
}

const CSS = `
#pk{position:fixed;left:0;right:0;top:0;bottom:0;z-index:999;display:none;flex-direction:column;overflow-y:auto;overflow-x:hidden;background:radial-gradient(circle at 50% 30%,#3a2208,#070503 75%);color:#fff;font:14px/1.3 system-ui,sans-serif;padding:10px;box-sizing:border-box}
#pk.xmas{background:radial-gradient(circle at 50% 20%,#17406e,#050b1c 75%)}
#pk *{box-sizing:border-box}
#pk>*{flex-shrink:0}
#pk h3{margin:14px 0 6px;color:#ffd24a}
#pk .top{display:flex;justify-content:space-between;align-items:center;font-weight:800;color:#ffd24a;gap:6px}
#pk .top button{padding:7px 12px;margin:0 2px}
#pk button{border:2px solid #ffd24a;border-radius:12px;background:#5a3413;color:#fff;font-weight:800;padding:10px 12px;font-size:14px}
#pk button.go{background:#3da51f}#pk button.red{background:#c62020}#pk button.sel{background:#b8860b}
#pk .wide{margin-top:10px;width:100%}
#pk .center{text-align:center}
#pk .num{width:44px;margin:3px}
#pk .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
#pk .soon{opacity:.45}
#pk .box{background:#1c130b;border:2px solid #6b4a14;border-radius:14px;padding:12px;margin-top:10px}
#pk .row{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#1c130b;border-radius:10px;padding:8px;margin-top:6px}
#pk .row>div:not(.ava):not(.card):not(.swatch){flex:1}
#pk .dim{opacity:.45}
#pk .bar{height:8px;background:#000;border-radius:4px;overflow:hidden;margin:6px 0}
#pk .bar i{display:block;height:100%;background:#ffd24a;transition:width 1s linear}
#pk .ava{width:44px;height:44px;margin:auto;font-size:32px;line-height:44px;text-align:center;flex:none}
#pk .ava img{width:100%;height:100%;object-fit:contain}
#pk .me-ava{width:74px;height:74px;margin:auto;border:4px solid;border-radius:50%;padding:11px}
#pk .mini{display:inline-block;width:32px;height:32px;border:2px solid;border-radius:50%;vertical-align:middle;margin-right:6px;overflow:hidden}
#pk .mini .ava{width:28px;height:28px;font-size:20px;line-height:28px}
#pk .pick{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#pk .pick button{padding:6px 8px}
#pk .dot{width:36px;height:36px;border-radius:50%}#pk .dot.sel{outline:3px solid #3da51f}
#pk .lock{opacity:.5;padding:6px}
#pk .bots{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}
#pk .seat{position:relative;background:#1c130b;border:2px solid #6b4a14;border-radius:12px;padding:4px 2px;text-align:center;font-size:11px;min-width:0}
#pk .seat.turn{border-color:#ffd24a;box-shadow:0 0 12px #ffb300;animation:pkP 1s infinite alternate}
#pk .seat.out{opacity:.45}
#pk .bubble{position:absolute;left:0;right:0;top:-4px;z-index:5;background:#fff;color:#111;border-radius:10px;padding:4px;font-size:11px;font-weight:700;animation:pkIn .25s}
#pk .bubble.static{position:static;display:inline-block;margin-bottom:4px;font-size:14px;padding:5px 10px}
#pk .table{margin:8px 0;padding:10px 6px;border-radius:50px;border:5px solid #c8912a;text-align:center}
#pk.xmas .table{border-color:#d8362f;box-shadow:0 0 0 3px #1f7a3a}
#pk .pot{animation:pkIn .3s}
#pk .gold{color:#ffd24a;font-weight:800}
#pk .cards{display:flex;justify-content:center;gap:4px;min-height:52px;margin:5px 0}
#pk .card{flex:none;width:36px;height:52px;border-radius:6px;background:#fffaf0;font-weight:800;font-size:15px;display:flex;flex-direction:column;align-items:center;justify-content:center}
#pk .card.back{background:var(--back);border:2px solid #fff}
#pk .card.deal{animation:pkDeal .35s}
#pk .seat .cards{min-height:30px;margin:2px 0;gap:2px}
#pk .seat .card{width:21px;height:30px;font-size:10px;border-radius:4px}
#pk .hand .card{width:52px;height:74px;font-size:21px}
#pk.big .table .card{width:46px;height:66px;font-size:20px}
#pk.big .hand .card{width:68px;height:98px;font-size:30px}
#pk.big .seat .card{width:26px;height:38px;font-size:13px}
#pk .play{display:flex;gap:6px;align-items:flex-end}
#pk .play.l{flex-direction:row-reverse}
#pk .hand{flex:1;text-align:center;min-width:0}
#pk .side{display:flex;flex-direction:column;gap:5px;width:74px}
#pk .side button{padding:4px 2px;font-size:13px}
#pk .side small{display:block;font-weight:400;font-size:10px}
#pk .hint{min-height:18px;font-size:13px}
#pk .btns{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-top:6px}
#pk .chat button{padding:6px 8px;font-size:12px}
#pk .swatch{width:48px;height:30px;border-radius:15px;border:2px solid #c8912a}
#pk .toast{position:fixed;left:12px;right:12px;top:56px;z-index:1001;background:#ffd24a;color:#222;font-weight:800;text-align:center;padding:10px;border-radius:12px;animation:pkIn .3s}
#pk .snow{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1000}
#pk .snow i{position:absolute;top:-20px;font-style:normal;opacity:.55;animation:pkSnow 9s linear infinite}
@keyframes pkDeal{from{transform:translateY(-60px) rotate(-25deg);opacity:0}}
@keyframes pkIn{from{transform:scale(.6);opacity:0}}
@keyframes pkP{to{box-shadow:0 0 3px #ffb300}}
@keyframes pkSnow{to{transform:translateY(105vh) rotate(360deg)}}`;

let navBtn;
function label() { if (navBtn) navBtn.innerHTML = '<div style="font-size:22px">🃏</div><div>' + t('poker') + '</div>'; }
function open() {
  const nav = document.querySelector(CONFIG.navSelector);
  root.style.bottom = nav ? (window.innerHeight - nav.getBoundingClientRect().top) + 'px' : '0';
  root.style.display = 'flex'; open_ = true; music();
  if (view === 'table' && G()) step(); else render();
}
function close() { open_ = false; clearTimeout(timer); clearInterval(clock); clearInterval(musicT); left = 0; root.style.display = 'none'; }
function init() {
  document.head.appendChild(el('<style>' + CSS + '</style>'));
  root = document.body.appendChild(el('<div id="pk"></div>'));
  root.addEventListener('click', onClick);
  root.addEventListener('input', e => { if (e.target.type === 'range') { S.set.vol = Number(e.target.value); save(); } });
  const nav = document.querySelector(CONFIG.navSelector);
  if (nav && nav.lastElementChild) {
    navBtn = nav.lastElementChild.cloneNode(true);
    navBtn.removeAttribute('id'); navBtn.removeAttribute('href'); navBtn.classList.remove('active');
    nav.insertBefore(navBtn, nav.lastElementChild);
    nav.addEventListener('click', e => { if (navBtn.contains(e.target)) open(); else close(); });
  } else {
    navBtn = document.body.appendChild(el('<button style="position:fixed;right:12px;bottom:80px;z-index:998;padding:12px"></button>'));
    navBtn.onclick = open;
  }
  label();
  window.ChipalinoPoker = { open, close };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
