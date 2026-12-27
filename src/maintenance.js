import { kvGet, kvSet, sessGet } from './db.js';
import { tgSend } from './tg.js';

export const MAINTENANCE_GAMES = {
  slots: 'Слоты',
  poker: 'Покер',
  rocket: 'Ракета',
  blackjack: 'Блэкджек',
  mines: 'Мины',
  plinko: 'Plinko',
  wheel: 'Колесо',
  scratch: 'Скретч'
};

const key = game => 'maintenance:' + game;

export async function isGameClosed(env, game) {
  return (await kvGet(env, key(game))) === '1';
}

export async function maintenanceStatus(env) {
  const result = {};

  for (const game of Object.keys(MAINTENANCE_GAMES)) {
    result[game] = await isGameClosed(env, game);
  }

  return result;
}

export async function setGameMaintenance(env, game, closed) {
  if (!MAINTENANCE_GAMES[game]) {
    throw new Error('Неизвестная игра');
  }

  const old = await isGameClosed(env, game);
  if (old === closed) return false;

  await kvSet(env, key(game), closed ? '1' : '0');
  return true;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function broadcastMaintenance(env, games, closed) {
  if (!games.length) return;

  const users = await env.DB.prepare(
    'SELECT uid FROM players WHERE COALESCE(blocked, 0) = 0'
  ).all();

  const ids = (users.results || []).map(x => String(x.uid));
  if (!ids.length) return;

  const title = closed
    ? '🔧 <b>Техническое обслуживание</b>'
    : '✅ <b>Игры снова доступны</b>';

  const details = games.map(game =>
    '• <b>' + MAINTENANCE_GAMES[game] + '</b>'
  ).join('\n');

  const message = closed
    ? title + '\n\nВременно закрыты игры:\n' + details +
      '\n\nМы проводим технические работы. Попробуйте немного позже.'
    : title + '\n\nОткрыты игры:\n' + details +
      '\n\nТехнические работы завершены. Приятной игры!';

  // Не превышаем обычный лимит отправки сообщений Telegram.
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20);

    await Promise.all(
      batch.map(uid => tgSend(env, uid, message, null))
    );

    if (i + 20 < ids.length) await sleep(1100);
  }
}

export async function checkGameMaintenance(env, act, b, uid) {
  const rules = {
    slots_buy: 'slots',
    wheel_spin: 'wheel',
    scratch_buy: 'scratch',
    plinko_drop: 'plinko',
    rocket_start: 'rocket',
    bj_start: 'blackjack',
    mines_start: 'mines',
    poker_sit: 'poker',
    poker_next: 'poker'
  };

  let game = rules[act];

  // Платное вращение слотов блокируется,
  // но уже купленные Free Spins разрешены.
  if (act === 'slots_spin') {
    game = 'slots';

    if (await isGameClosed(env, game)) {
      const acct = String(b.acct || 'demo') === 'main'
        ? 'main'
        : 'demo';

      const saved = await sessGet(
        env,
        String(uid),
        'slots_free_' + acct
      );

      const legacy = saved
        ? null
        : await sessGet(env, String(uid), 'slots_free');

      const free = saved || (
        legacy && legacy.acct === acct ? legacy : null
      );

      if (!free || Number(free.remaining) <= 0) {
        throw new Error('Слоты временно закрыты на техническое обслуживание');
      }

      return;
    }
  }

  if (game && await isGameClosed(env, game)) {
    throw new Error(
      MAINTENANCE_GAMES[game] +
      ' временно закрыта на техническое обслуживание'
    );
  }
}
