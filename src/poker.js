
import { bal, setBal } from './wallet.js';
import { sessGet } from './db.js';

const GAME = 'poker';
const BUY_IN = 2000;

export async function Poker_start(R, p) {
  const old = await sessGet(R.env, String(p.v.uid), GAME);

  if (old) {
    return { stack: old.stack, resumed: true };
  }

  const current = bal(p, 'demo');
  const amount = Math.min(BUY_IN, current);

  if (amount < 20) {
    throw new Error('Недостаточно демо-фишек для игры в покер');
  }

  setBal(p, 'demo', current - amount);
  R.tx.journal(p, 'demo', 'ставка', -amount, 'Покер: вход за стол');
  R.tx.sessSet(String(p.v.uid), GAME, {
    stack: amount,
    started: Date.now()
  });

  return { stack: amount };
}

export async function Poker_finish(R, p, b) {
  const session = await sessGet(R.env, String(p.v.uid), GAME);

  if (!session) {
    throw new Error('Активная покерная сессия не найдена');
  }

  const stack = Math.floor(Number(b.stack));

  if (!Number.isSafeInteger(stack) || stack < 0 || stack > 100000000) {
    throw new Error('Некорректный стек покера');
  }

  if (stack > 0) {
    const current = bal(p, 'demo');
    setBal(p, 'demo', current + stack);
    R.tx.journal(p, 'demo', 'выигрыш', stack, 'Покер: возврат фишек');
  }

  R.tx.sessDel(String(p.v.uid), GAME);

  return { returned: stack };
}
