// Кошелёк: ставки, выплаты, статистика, достижения, турнирные очки, админ-начисления.
import { GAME_NAMES, num, fmt, esc, todayStr, weekKey, dateStr } from './util.js';
import { sessGet } from './db.js';
import { tgSend, openAppKeyboard, notifyAdmins } from './tg.js';
const BIG_WIN_LIMIT = 50000;
const BIG_WIN_BLOCK_MS = 15 * 60 * 1000;

export const bal = (p, acct) => num(p.v[acct], 0);
export function checkAcct(a) { if (a !== 'main' && a !== 'demo') throw new Error('Неверный счёт'); return a; }
export function checkBet(R, bet, acct) {
  const s = R.C.settings;
  bet = Math.floor(Number(bet));
  if (!(bet > 0)) throw new Error('Неверная ставка');
  const min = num(s.bet_min, 10);
  const max = acct === 'main' ? num(s.bet_max, 5000) : num(s.demo_bet_max, 50000);
  if (bet < min) throw new Error('Минимальная ставка: ' + min);
  if (bet > max) throw new Error('Максимальная ставка: ' + max);
  return bet;
}
export function setBal(p, acct, val) { p.v[acct] = val; p.dirty = true; }
export function debit(R, p, acct, amount, game) {
  if (bal(p, acct) < amount) throw new Error('Недостаточно фишек');
  setBal(p, acct, bal(p, acct) - amount);
  R.tx.journal(p, acct, 'ставка', -amount, GAME_NAMES[game]);
}
export function credit(R, p, acct, win, game) {
  if (win > 0) { setBal(p, acct, bal(p, acct) + win); R.tx.journal(p, acct, 'выигрыш', win, GAME_NAMES[game]); }
}

export function dateInRange(from, to) {
  const t = todayStr(), f = dateStr(from), e = dateStr(to);
  return (!f || t >= f) && (!e || t <= e);
}
export const activeTours = (C) => C.tours.filter((t) => t.active && dateInRange(t.from, t.to));

function tourScore(R, p, bet, win) {
  activeTours(R.C).forEach((t) => {
    const delta = t.metric === 'оборот' ? bet : win;
    if (!(delta > 0)) return;
    R.tx.tourScore(t.id + ':' + p.v.uid, t.id, p.v.uid, p.v.name, delta);
  });
}
function checkAch(R, p, acct, bet, win) {
  const have = String(p.v.ach || '').split(',').filter(String), got = [];
  const games = num(p.v.games), wagered = num(p.v.wagered);
  R.C.ach.forEach((a) => {
    if (have.includes(a.id)) return;
    let ok = false;
    if (a.type === 'games') ok = games >= a.thr;
    else if (a.type === 'wagered') ok = acct === 'main' && wagered >= a.thr;
    else if (a.type === 'bigwin') ok = acct === 'main' && bet > 0 && win / bet >= a.thr;
    if (ok) { have.push(a.id); got.push(a.name); }
  });
  if (got.length) { p.v.ach = have.join(','); p.dirty = true; }
  return got;
}

// Завершение раунда: статистика, счётчики, рейтинг, турниры, достижения.
export function finishRound(R, p, acct, game, bet, win) {
  p.dirty = true;
  p.v.last_play = Date.now();
  p.v.games = num(p.v.games) + 1;
  R.tx.stat(game, acct, bet, win);

  if (acct === 'main') {
    p.v.wagered = num(p.v.wagered) + bet;
    const wk = weekKey();
    if (String(p.v.week_key) !== wk) {
      p.v.week_key = wk;
      p.v.week_won = 0;
    }
    p.v.week_won = num(p.v.week_won) + win;
    tourScore(R, p, bet, win);

    // Крупный выигрыш только на основном счёте.
if (win >= BIG_WIN_LIMIT && !(game === 'slots' && bet === 0)) {
  const now = Date.now();
      const until = Math.max(
        num(p.v.blocked_until, 0),
        now + BIG_WIN_BLOCK_MS
      );

      p.v.blocked_until = until;
      p.dirty = true;

      const uid = String(p.v.uid);
      const playerName = esc(p.v.name || p.v.username || uid);
      const gameName = esc(GAME_NAMES[game] || game);

      R.after.push(() => notifyAdmins(
        R.env,
        '⚠️ <b>Крупный выигрыш!</b>\n\n' +
        'Игрок: <b>' + playerName + '</b>\n' +
        'ID: <code>' + esc(uid) + '</code>\n' +
        'Игра: <b>' + gameName + '</b>\n' +
        'Выигрыш: <b>' + fmt(win) + '</b>\n' +
        'Ставка: <b>' + fmt(bet) + '</b>\n' +
        'Счёт: <b>Основной</b>\n' +
        'Временная блокировка до: <b>' +
        new Date(until).toLocaleString('ru-RU', { timeZone: 'Europe/Kyiv' }) +
        '</b>'
      ));
    }
  }

  p.newAch.push(...checkAch(R, p, acct, bet, win));
}

// ---------- сессии (незавершённые раунды) ----------
export const sessSet = (R, p, game, data) => { p.dirty = true; R.tx.sessSet(String(p.v.uid), game, data); };
export const sessDel = (R, p, game) => { R.tx.sessDel(String(p.v.uid), game); };
// Брошенный раунд считается проигранным (ставка уже списана).
export async function abandon(R, p, acct, game) {
  const d = await sessGet(R.env, String(p.v.uid), game);
  if (!d) return;
  finishRound(R, p, d.acct || acct, game, d.bet, 0);
  sessDel(R, p, game);
}

// ---------- действия администратора ----------
// target — игрок (loadPlayer), delta > 0 начислить, < 0 списать (основной счёт)
export function adminChange(R, target, delta, note) {
  const cur = bal(target, 'main');
  if (delta < 0 && cur + delta < 0) throw new Error('У игрока только ' + fmt(cur) + ' фишек');
  setBal(target, 'main', cur + delta);
  R.tx.track(target);
  R.tx.journal(target, 'main', delta > 0 ? 'начислено админом' : 'списано админом', delta, note || '');
  if (delta > 0) target.v.last_topup = Date.now();
  const uid = String(target.v.uid), nb = bal(target, 'main');
  R.after.push(() => delta > 0
    ? tgSend(R.env, uid, 'Вам начислено <b>' + fmt(delta) + '</b> фишек. Баланс: <b>' + fmt(nb) + '</b>.', openAppKeyboard(R.env, 'Играть', ''))
    : tgSend(R.env, uid, 'С вашего счёта списано <b>' + fmt(-delta) + '</b> фишек. Баланс: <b>' + fmt(nb) + '</b>.', null));
  return nb;
}
