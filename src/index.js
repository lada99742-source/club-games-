
// Точка входа Cloudflare Worker.
// POST /     — запросы Mini App
// POST /tg   — webhook Telegram
// GET  /     — проверка OK
// GET  /setup /webhook /import /check /refresh — служебные адреса

import { BUILD, isAdmin } from './util.js';
import { verifyInitData } from './auth.js';
import { Tx, ensurePlayer, sessGet, kvGet } from './db.js';
import {
  getConfig,
  refreshConfig,
  ensureSheets,
  sheetTitles
} from './sheets.js';
import { syncAll, importFromSheets } from './sync.js';
import { tg, notifyAdmins } from './tg.js';
import { handleUpdate } from './bot.js';
import { runPromos, cleanSessions } from './promo.js';
import * as G from './games.js';
import * as S from './social.js';
import * as A from './admin.js';
import * as P from './poker.js';
import { checkGameMaintenance } from './maintenance.js';

// =====================================
// УВЕДОМЛЕНИЯ ОБ ОШИБКАХ
// =====================================

function notifyServerError(env, where, error) {
  const message = String(
    error && error.message ? error.message : error
  );

  // Обычные ошибки пользователей не отправляем администратору.
  if (
    /Неверный запрос|Неизвестное действие|Нет доступа|Недостаточно средств|Недостаточно фишек|Неверная ставка|Ставка слишком|Временная блокировка|аккаунт заблокирован|техническое обслуживание|Раунд не найден|Клетка уже открыта/i.test(message)
  ) {
    return Promise.resolve();
  }

  const safe = message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return notifyAdmins(
    env,
    '🚨 <b>Ошибка сервера CHIPALINO GAMES</b>\n\n' +
    'Место: <b>' + where + '</b>\n' +
    'Ошибка: <code>' + safe.slice(0, 1500) + '</code>\n' +
    'Время: ' +
    new Date().toLocaleString('ru-RU', {
      timeZone: 'Europe/Kyiv'
    })
  );
}

// =====================================
// ДЕЙСТВИЯ MINI APP
// =====================================

async function handleApi(env, ctx, b) {
  const user = await verifyInitData(env, b.initData);
  const C = await getConfig(env);
  const act = String(b.a || '');

  const fn = ROUTES[act];

  if (!fn) {
    throw new Error('Неизвестное действие');
  }

  const R = {
    env,
    C,
    tx: new Tx(env),
    after: []
  };

  const p = await ensurePlayer(R, user);

  // Постоянный бан.
  if (Number(p.v.banned) === 1) {
    throw new Error('Ваш аккаунт заблокирован администрацией.');
  }

  // Быстрый опрос ракеты.
  // При временной блокировке активная ракета продолжает работать.
  if (act === 'rocket_poll') {
    await R.tx.commit();
    return G.Rocket_pollFast(env, C, String(user.id));
  }

  // Проверка доступа администратора.
  if (act.startsWith('admin_') && !isAdmin(env, p.v.uid)) {
    throw new Error('Нет доступа');
  }

  // Действия, начинающие новые раунды.
  const NEW_ROUND_ACTIONS = [
    'slots_spin',
    'slots_buy',
    'wheel_spin',
    'scratch_buy',
    'plinko_drop',
    'rocket_start',
    'bj_start',
    'mines_start',

    // Новые покерные раунды и вход за стол.
    'poker_sit',
    'poker_next',
    'poker_rebuy'
  ];

  const blockedUntil = Number(p.v.blocked_until || 0);

  // Временная блокировка после крупного выигрыша.
  if (
    blockedUntil > Date.now() &&
    NEW_ROUND_ACTIONS.includes(act)
  ) {
    let allowFreeSpin = false;

    // Уже начатые бесплатные вращения можно доиграть.
    if (act === 'slots_spin') {
      const acct =
        b.acct === 'main' || b.acct === 'demo'
          ? b.acct
          : null;

      if (acct) {
        let saved = await sessGet(
          env,
          String(user.id),
          'slots_free_' + acct
        );

        // Поддержка старого формата сессии.
        if (!saved) {
          const legacy = await sessGet(
            env,
            String(user.id),
            'slots_free'
          );

          if (legacy && legacy.acct === acct) {
            saved = legacy;
          }
        }

        allowFreeSpin = !!(
          saved &&
          saved.acct === acct &&
          Number(saved.remaining) > 0
        );
      }
    }

    if (!allowFreeSpin) {
      const minutes = Math.ceil(
        (blockedUntil - Date.now()) / 60000
      );

      throw new Error(
        'Временная блокировка после крупного выигрыша. ' +
        'Попробуйте снова через ' + minutes + ' мин.'
      );
    }
  }

  // Проверка технического обслуживания.
  await checkGameMaintenance(env, act, b, p.v.uid);

  // Выполнение действия.
  const res = (await fn(R, p, b)) || {};

  await R.tx.commit();

  res.ok = true;

  res.bal = {
    main: p.v.main,
    demo: p.v.demo
  };

  if (p.newAch.length) {
    res.ach_new = p.newAch;
  }

  if (R.after.length) {
    ctx.waitUntil(
      Promise.allSettled(R.after.map((f) => f()))
    );
  }

  return res;
}

// =====================================
// МАРШРУТЫ MINI APP
// =====================================

const ROUTES = {
  init: S.api_init,
  demoRefill: S.api_demoRefill,
  history: S.api_history,
  top: S.api_top,
  tours: S.api_tours,

  shop_list: S.api_shopList,
  shop_buy: S.api_shopBuy,
  ach_list: S.api_achList,
  topup_request: S.api_topupRequest,

  slots_spin: G.Slots_spin,
  slots_buy: G.Slots_buy,
  slots_state: G.Slots_state,

  wheel_spin: G.Wheel_spin,
  scratch_buy: G.Scratch_buy,

  plinko_table: G.Plinko_table,
  plinko_drop: G.Plinko_drop,

  rocket_start: G.Rocket_start,
  rocket_poll: G.Rocket_poll,
  rocket_cashout: G.Rocket_cashout,

  bj_start: G.Bj_start,
  bj_hit: G.Bj_hit,
  bj_stand: G.Bj_stand,
  bj_double: G.Bj_double,
  bj_state: G.Bj_state,
  bj_split: G.Bj_split,

  poker_state: P.Poker_state,
  poker_sit: P.Poker_sit,
  poker_act: P.Poker_act,
  poker_next: P.Poker_next,
  poker_leave: P.Poker_leave,
  poker_rebuy: P.Poker_rebuy,
  poker_show: P.Poker_show,
  poker_buy: P.Poker_buy,
  poker_use: P.Poker_use,

  mines_start: G.Mines_start,
  mines_open: G.Mines_open,
  mines_cash: G.Mines_cash,
  mines_state: G.Mines_state,

  admin_find: A.Admin_find,
  admin_give: A.Admin_give,
  admin_take: A.Admin_take,
  admin_orders: A.Admin_orders,
  admin_order_done: A.Admin_orderDone,
  admin_stats: A.Admin_stats
};

// =====================================
// CORS И ОТВЕТЫ
// =====================================

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS'
};

const json = (o, status) => new Response(
  JSON.stringify(o),
  {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...CORS
    }
  }
);

const text = (t, status) => new Response(
  t,
  {
    status: status || 200,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      ...CORS
    }
  }
);

// =====================================
// СЛУЖЕБНАЯ АДМИНКА
// =====================================

async function admin(env, url) {
  const key = url.searchParams.get('key') || '';

  if (
    !env.WEBHOOK_SECRET ||
    key !== env.WEBHOOK_SECRET
  ) {
    return text(
      'Нет доступа. Добавьте в адрес ?key=ВАШ_СЕКРЕТ',
      403
    );
  }

  const path = url.pathname;

  try {
    if (path === '/setup') {
      const created = await ensureSheets(env);
      await refreshConfig(env);

      return text(
        'Готово. Созданы листы: ' +
        (created.join(', ') || 'нет (все уже были)') +
        '\nНастройки из таблицы прочитаны.\n' +
        'Дальше: /check, затем /import (перенос данных) и /webhook.'
      );
    }

    if (path === '/webhook') {
      const hook = url.origin + '/tg';

      const r = await tg(env, 'setWebhook', {
        url: hook,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ['message', 'my_chat_member'],
        drop_pending_updates: false
      });

      await tg(env, 'setMyCommands', {
        commands: [
          { command: 'start', description: 'Открыть игру' },
          { command: 'balance', description: 'Мой баланс' },
          { command: 'stop', description: 'Отписаться от акций' }
        ]
      });

      return text('Webhook: ' + JSON.stringify(r));
    }

    if (path === '/import') {
      const out = await importFromSheets(
        env,
        url.searchParams.get('force') === '1'
      );

      return text('Перенос выполнен: ' + JSON.stringify(out));
    }

    if (path === '/refresh') {
      await refreshConfig(env);
      const e = await syncAll(env);

      return text(
        'Настройки обновлены. Копирование в таблицу: ' +
        (e.length ? e.join(' | ') : 'без ошибок')
      );
    }

    if (path === '/check') {
      const o = { build: BUILD };

      o.secrets = {
        BOT_TOKEN: !!env.BOT_TOKEN,
        WEBHOOK_SECRET: !!env.WEBHOOK_SECRET,
        GOOGLE_SA: !!env.GOOGLE_SA,
        SHEET_ID: !!env.SHEET_ID && !/ВСТАВЬТЕ/.test(env.SHEET_ID)
      };

      try {
        o.players = (
          await env.DB.prepare(
            'SELECT COUNT(*) c FROM players'
          ).first()
        ).c;
      } catch (e) {
        o.players = 'ОШИБКА БАЗЫ: ' + e.message;
      }

      try {
        o.sheets = (await sheetTitles(env)).length +
          ' листов доступно';
      } catch (e) {
        o.sheets = 'ОШИБКА ТАБЛИЦЫ: ' + e.message;
      }

      try {
        const me = await tg(env, 'getMe', {});

        o.bot = me.ok
          ? '@' + me.result.username
          : me;

        const wh = await tg(env, 'getWebhookInfo', {});

        o.webhook = wh.result && {
          url: wh.result.url,
          pending: wh.result.pending_update_count,
          last_error: wh.result.last_error_message || ''
        };
      } catch (e) {
        o.bot = e.message;
      }

      o.last_sync = await kvGet(env, 'sync_last');
      o.sync_error = await kvGet(env, 'sync_error');
      o.import_done = await kvGet(env, 'import_done');

      return text(JSON.stringify(o, null, 2));
    }

  } catch (e) {
    return text(
      'Ошибка: ' + (e.message || e),
      500
    );
  }

  return text('Неизвестный адрес', 404);
}

// =====================================
// CLOUDFLARE WORKER
// =====================================

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: CORS
      });
    }

    if (req.method === 'GET') {
      return url.pathname === '/'
        ? text('OK ' + BUILD)
        : admin(env, url);
    }

    if (req.method !== 'POST') {
      return text('Method not allowed', 405);
    }

    // =================================
    // TELEGRAM WEBHOOK
    // =================================

    if (url.pathname === '/tg') {
      if (
        !env.WEBHOOK_SECRET ||
        req.headers.get(
          'x-telegram-bot-api-secret-token'
        ) !== env.WEBHOOK_SECRET
      ) {
        return text('forbidden', 403);
      }

      try {
        const u = await req.json();

        if (u.update_id !== undefined) {
          const ins = await env.DB.prepare(
            'INSERT OR IGNORE INTO seen_updates(id,ts) VALUES(?,?)'
          )
            .bind(u.update_id, Date.now())
            .run();

          if (ins.meta.changes === 1) {
            await handleUpdate(
              env,
              await getConfig(env),
              u,
              ctx
            );
          }
        }

      } catch (e) {
        console.log('tg error', e && e.message);

        ctx.waitUntil(
          Promise.resolve(
            notifyServerError(env, 'Telegram webhook', e)
          ).catch(() => {})
        );
      }

      return text('ok');
    }

    // =================================
    // MINI APP API
    // =================================

    try {
      let b;

      try {
        b = JSON.parse(await req.text());
      } catch (e) {
        throw new Error('Неверный запрос');
      }

      return json(
        await handleApi(env, ctx, b)
      );

    } catch (e) {
      ctx.waitUntil(
        Promise.resolve(
          notifyServerError(env, 'Mini App API', e)
        ).catch(() => {})
      );

      return json({
        ok: false,
        err: String(
          e && e.message ? e.message : e
        )
      });
    }
  },

  // ===================================
  // CRON
  // ===================================

  async scheduled(event, env, ctx) {
    const work = async () => {
      if (event.cron === '* * * * *') {
        await refreshConfig(env);
        await syncAll(env);

      } else if (event.cron === '0 * * * *') {
        await runPromos(
          env,
          await getConfig(env),
          false
        );

      } else if (event.cron === '0 2 * * *') {
        await cleanSessions(env);
      }
    };

    ctx.waitUntil(
      work().catch((e) => {
        console.log(
          'cron error',
          event.cron,
          e && e.message
        );

        return notifyServerError(
          env,
          'CRON ' + event.cron,
          e
        ).catch(() => {});
      })
    );
  }
};
