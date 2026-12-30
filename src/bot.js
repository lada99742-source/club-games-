// Команды бота в Telegram.
import { esc, fmt, isAdmin, GAME_NAMES } from './util.js';
import { Tx, ensurePlayer, resolvePlayer } from './db.js';
import { bal, adminChange } from './wallet.js';
import { tgSend, openAppKeyboard, markBlocked } from './tg.js';
import { adminFind, adminStats } from './admin.js';
import { topRows } from './social.js';
import { runPromos, promoTestTo } from './promo.js';
import { refreshConfig } from './sheets.js';
import { syncAll } from './sync.js';
import {
  MAINTENANCE_GAMES,
  maintenanceStatus,
  setGameMaintenance,
  broadcastMaintenance
} from './maintenance.js';

export async function handleUpdate(env, C, u, ctx) {
  if (u.my_chat_member && u.my_chat_member.chat && u.my_chat_member.chat.type === 'private') {
    const st = u.my_chat_member.new_chat_member.status;
    await markBlocked(env, u.my_chat_member.from.id, st === 'kicked' || st === 'left');
    return;
  }
  const m = u.message;
  if (!m || !m.text || !m.from) return;
  const uid = String(m.from.id), parts = m.text.trim().split(/\s+/);
  const cmd = parts[0].split('@')[0].toLowerCase(), admin = isAdmin(env, uid), s = C.settings;
  const R = { env, C, tx: new Tx(env), after: [] };
const say = (t, kb) => tgSend(env, uid, t, kb || null);


  // ---------- СПИСОК КОМАНД ----------
  if (cmd === '/commands' || cmd === '/команды') {
    if (!admin) {
      await say('Эта команда доступна только администраторам.');
      return;
    }

    const gameCommands = Object.entries(MAINTENANCE_GAMES)
      .map(([id, name]) =>
        '/close ' + id + ' — закрыть ' + name + '\n' +
        '/open ' + id + ' — открыть ' + name
      )
      .join('\n\n');

    const msg =
      '🛠 <b>КОМАНДЫ АДМИНИСТРАТОРА</b>\n\n' +

      '<b>👤 Игроки и балансы</b>\n' +
      '/give ID сумма — начислить фишки\n' +
      '/take ID сумма — списать фишки\n' +
      '/balance ID — посмотреть баланс\n' +
      '/find текст — найти игрока\n' +
      '/ban ID — заблокировать игрока\n' +
      '/unban ID — снять блокировку\n\n' +

      '<b>📊 Статистика</b>\n' +
      '/top — рейтинг недели\n' +
      '/stats — статистика игр и игроков\n\n' +

      '<b>🔧 Техническое обслуживание</b>\n' +
      '/close slots — закрыть игру\n' +
      '/open slots — открыть игру\n' +
      '/close all — закрыть все игры\n' +
      '/open all — открыть все игры\n' +
      '/status — состояние всех игр\n\n' +

      gameCommands + '\n\n' +

      '<b>📢 Рассылки</b>\n' +
      '/promo — запустить рассылки\n' +
      '/promotest ID — тест акции игроку\n\n' +

      '<b>⚙️ Управление</b>\n' +
      '/refresh — обновить настройки из таблицы\n' +
      '/commands — показать все команды\n\n' +

      '<b>👤 Пользовательские</b>\n' +
      '/start — открыть игру\n' +
      '/help — помощь\n' +
      '/balance — свой баланс\n' +
      '/stop — отписаться от акций';

    await say(msg);
    return;
  }

  
  if (cmd === '/start' || cmd === '/help') {
    const p = await ensurePlayer(R, m.from);

if (Number(p.v.banned) === 1 && !admin) {
  await R.tx.commit();
  await say('🚫 Ваш аккаунт заблокирован администрацией.');
  return;
}

if (p.v.unsub) {
  p.v.unsub = 0;
  p.dirty = true;
}
    await R.tx.commit();
    let msg = esc(String(s.welcome_text));
if (admin) msg += '\n\n<b>Команды админа</b>\n/give ID сумма — начислить\n/take ID сумма — списать\n/ban ID — заблокировать игрока\n/unban ID — разблокировать игрока\n/balance ID — баланс игрока\n/find текст — найти игрока\n/top — рейтинг недели\n/stats — статистика\n/promo — запустить рассылки сейчас\n/promotest ID — тест акции\n/refresh — применить правки из таблицы сразу';    msg += '\n\n/stop — отписаться от акций';
    await say(msg, openAppKeyboard(env, 'Играть', ''));
    return;
  }
  if (cmd === '/stop') {
    const p = await ensurePlayer(R, m.from);
    p.v.unsub = 1; p.dirty = true;
    await R.tx.commit();
    await say('Вы отписались от акций. Вернуть рассылки: /start');
    return;
  }
  if (cmd === '/balance' && !admin) {
    const p = await ensurePlayer(R, m.from);
    await R.tx.commit();
    await say('Основной счёт: <b>' + fmt(bal(p, 'main')) + '</b>\nДемо-счёт: <b>' + fmt(bal(p, 'demo')) + '</b>', openAppKeyboard(env, 'Играть', ''));
    return;
  }
  if (!admin) return;

  
  // ---------- ПОСТОЯННАЯ БЛОКИРОВКА ИГРОКОВ ----------

  if (cmd === '/ban' || cmd === '/unban') {
    const targetId = parts[1];

    if (!targetId) {
      await say(
        'Формат:\n' +
        '/ban ID_или_@ник\n' +
        '/unban ID_или_@ник'
      );
      return;
    }

    const target = await resolvePlayer(env, targetId);

    if (!target) {
      await say('Игрок не найден. Он должен хотя бы раз открыть бота.');
      return;
    }

    const banned = cmd === '/ban';

    target.v.banned = banned ? 1 : 0;

    // При разблокировке снимаем и временную блокировку.
    if (!banned) target.v.blocked_until = 0;

    target.dirty = true;
    R.tx.track(target);

    await R.tx.commit();

    await say(
      (banned ? '🚫 Игрок заблокирован.' : '✅ Блокировка снята.') +
      '\n\nИгрок: <b>' + esc(target.v.name) + '</b>' +
      '\nID: <code>' + esc(target.v.uid) + '</code>' +
      '\nСтатус: <b>' + (banned ? 'Заблокирован' : 'Разблокирован') + '</b>'
    );

    return;
  }

  // ---------- ТЕХНИЧЕСКОЕ ОБСЛУЖИВАНИЕ ----------

  if (cmd === '/close' || cmd === '/open') {
    const target = String(parts[1] || '').toLowerCase();
    const closed = cmd === '/close';

    if (target !== 'all' && !MAINTENANCE_GAMES[target]) {
      await say(
        'Укажи игру:\n' +
        Object.entries(MAINTENANCE_GAMES)
          .map(([id, name]) => '/' + (closed ? 'close' : 'open') + ' ' + id + ' — ' + name)
          .join('\n') +
        '\n\nТакже доступны: /close all и /open all'
      );
      return;
    }

    const games = target === 'all'
      ? Object.keys(MAINTENANCE_GAMES)
      : [target];

    const changed = [];

    for (const game of games) {
      const updated = await setGameMaintenance(env, game, closed);
      if (updated) changed.push(game);
    }

    if (!changed.length) {
      await say(closed
        ? 'Выбранные игры уже закрыты.'
        : 'Выбранные игры уже открыты.'
      );
      return;
    }

    await say(
      (closed ? '🔧 Игры закрыты: ' : '✅ Игры открыты: ') +
      changed.map(g => MAINTENANCE_GAMES[g]).join(', ') +
      '\n\nУведомление пользователям отправляется.'
    );

    if (ctx) {
      ctx.waitUntil(
        broadcastMaintenance(env, changed, closed)
          .catch(e => console.log('maintenance broadcast error', e.message))
      );
    } else {
      await broadcastMaintenance(env, changed, closed);
    }

    return;
  }

  if (cmd === '/status') {
    const status = await maintenanceStatus(env);

    const lines = Object.entries(MAINTENANCE_GAMES).map(([id, name]) =>
      (status[id] ? '🔴 Закрыта' : '🟢 Открыта') + ' — ' + name +
      ' (' + id + ')'
    );

    await say('<b>Состояние игр</b>\n\n' + lines.join('\n'));
    return;
  }
  
  
  if (cmd === '/give' || cmd === '/take') {
    const amount = Math.floor(Number(parts[2]));
    if (!parts[1] || !(amount > 0)) return void (await say('Формат: ' + cmd + ' ID_или_@ник сумма'));
    const t = await resolvePlayer(env, parts[1]);
    if (!t) return void (await say('Игрок не найден. Он должен хотя бы раз открыть бота.'));
    try {
      const nb = adminChange(R, t, cmd === '/give' ? amount : -amount, 'команда ' + cmd);
      await R.tx.commit();
      await say('Готово. ' + esc(t.v.name) + ': <b>' + fmt(nb) + '</b> фишек.');
      await Promise.all(R.after.map((f) => f()));
    } catch (err) { await say(esc(err.message)); }
    return;
  }
  if (cmd === '/balance') {
    const t = await resolvePlayer(env, parts[1] || '');
    if (!t) return void (await say('Игрок не найден'));
    await say(esc(t.v.name) + ' ' + esc(t.v.username) + '\nID <code>' + t.v.uid + '</code>\nОсновной: <b>' + fmt(bal(t, 'main')) + '</b>\nДемо: <b>' + fmt(bal(t, 'demo')) + '</b>');
    return;
  }
  if (cmd === '/find') {
    const r = (await adminFind(env, parts.slice(1).join(' '))).rows;
    if (!r.length) return void (await say('Никого не нашёл'));
    await say(r.map((x) => esc(x.name) + ' ' + esc(x.username) + '\n<code>' + x.uid + '</code> · осн. ' + fmt(x.main) + ' · демо ' + fmt(x.demo)).join('\n\n'));
    return;
  }
  if (cmd === '/top') {
    const top = await topRows(env, uid);
    await say('<b>Рейтинг недели</b>\n' + (top.rows.length ? top.rows.map((x) => x.rank + '. ' + esc(x.name) + ' — ' + fmt(x.score)).join('\n') : 'Пока пусто'));
    return;
  }
  if (cmd === '/stats') {
    const a = await adminStats(env);
    const lines = ['<b>Игроков:</b> ' + a.players.total + ' (активных за 7 дней: ' + a.players.active7 + ', новых: ' + a.players.new7 + ')',
      '<b>С фишками на основном счёте:</b> ' + a.players.withMain + ' (всего ' + fmt(a.players.sumMain) + ')', '', '<b>Возврат по играм (основной счёт)</b>'];
    a.games.forEach((g) => { if (g.acct === 'main') lines.push(GAME_NAMES[g.game] + ': ' + (g.rtp === null ? '—' : (g.rtp * 100).toFixed(1) + '%') + ' · раундов ' + g.rounds); });
    await say(lines.join('\n'));
    return;
  }
  if (cmd === '/promo') { await say('Рассылки запущены, отправлено: ' + (await runPromos(env, C, true))); return; }
  if (cmd === '/promotest') { await say(await promoTestTo(env, C, parts[1] || '', uid)); return; }
  if (cmd === '/refresh') {
    try { await refreshConfig(env); const e = await syncAll(env); await say('Настройки из таблицы обновлены.' + (e.length ? '\nПредупреждение при копировании в таблицу: ' + esc(e[0]) : '')); }
    catch (err) { await say('Ошибка: ' + esc(err.message)); }
  }
}
