// Общие действия: старт приложения, история, рейтинг, турниры, магазин, достижения, заявки на пополнение.
import { num, fmt, esc, fmtTs, todayStr, weekKey, isAdmin } from './util.js';
import { kvGet, kvSet } from './db.js';
import { bal, setBal, activeTours } from './wallet.js';
import { Rocket_poll } from './games.js';
import { notifyAdmins, tgSend } from './tg.js';
import { sheetValues, sheetWrite } from './sheets.js';


export async function api_init(R, p) {
  const C = R.C || {};
  const s = C.settings || {};
  const uid = String(p.v.uid);

  // Проверяем, что игровые настройки действительно являются массивами
  const slots = Array.isArray(C.slots) ? C.slots : [];
  const wheel = Array.isArray(C.wheel) ? C.wheel : [];
  const scratch = Array.isArray(C.scratch) ? C.scratch : [];
  const contacts = Array.isArray(C.contacts) ? C.contacts : [];

  const rocket = (await Rocket_poll(R, p)).state === 'flying';

  const act = async (g) => !!(
    await R.env.DB.prepare('SELECT 1 x FROM sessions WHERE key=?')
      .bind(uid + ':' + g)
      .first()
  );

  return {
    me: {
      uid,
      name: p.v.name,
      username: p.v.username,
      admin: isAdmin(R.env, uid)
    },

    cfg: {
      app_name: s.app_name,
      disclaimer: s.disclaimer,
      topup_text: s.topup_text,
      bet_min: num(s.bet_min, 10),
      bet_max: num(s.bet_max, 5000),
      demo_bet_max: num(s.demo_bet_max, 50000),
      demo_refill_amount: num(s.demo_refill_amount, 10000),
      demo_refill_below: num(s.demo_refill_below, 100),
      bj_pay: num(s.bj_pay, 1.3),
      rocket_speed: num(s.rocket_speed, 0.15),
      rocket_max: num(s.rocket_max, 1000)
    },

    images: C.images || {},
    contacts,

    slots: slots.map((r) => ({
      name: r.name || '',
      img: r.img || '',
      mult: num(r.mult),
      code: r.code || '',
      mult4: num(r.mult4),
      mult5: num(r.mult5),
      type: r.type || 'normal'
    })),

    wheel: wheel.map((r) => ({
      label: r.label || '',
      mult: num(r.mult),
      color: r.color || ''
    })),

    scratch: scratch.map((r) => num(r.mult)),

    active: {
      blackjack: await act('blackjack'),
      mines: await act('mines'),
      rocket
    }
  };
}

export function api_demoRefill(R, p) {
  const s = R.C.settings, below = num(s.demo_refill_below, 100), amount = num(s.demo_refill_amount, 10000), perDay = num(s.demo_refill_per_day, 3);
  if (bal(p, 'demo') >= below) throw new Error('Пополнить демо можно, когда фишек меньше ' + below);
  const parts = String(p.v.refill || '').split(':'), today = todayStr();
  const count = parts[0] === today ? num(parts[1]) : 0;
  if (count >= perDay) throw new Error('Лимит пополнений демо на сегодня: ' + perDay);
  setBal(p, 'demo', bal(p, 'demo') + amount);
  p.v.refill = today + ':' + (count + 1);
  R.tx.journal(p, 'demo', 'пополнение демо', amount, '');
  return { added: amount };
}
export async function api_history(R, p) {
  const rows = (await R.env.DB.prepare('SELECT * FROM journal WHERE uid=? ORDER BY id DESC LIMIT 40').bind(String(p.v.uid)).all()).results;
  return { rows: rows.map((r) => ({ ts: fmtTs(r.ts), acct: r.acct, type: r.type, amount: r.amount, bal: r.bal, note: r.note })) };
}
const shortName = (n) => { n = String(n || 'Игрок'); return n.length > 18 ? n.slice(0, 17) + '…' : n; };

export async function topRows(env, uid) {
  const wk = weekKey();
  const list = (await env.DB.prepare('SELECT uid,name,week_won FROM players WHERE week_key=? AND week_won>0 ORDER BY week_won DESC').bind(wk).all()).results;
  let me = null;
  list.forEach((x, i) => { if (x.uid === uid) me = { rank: i + 1, score: x.week_won }; });
  return { week: wk, me, total: list.length, rows: list.slice(0, 10).map((x, i) => ({ rank: i + 1, name: shortName(x.name), score: x.week_won, me: x.uid === uid })) };
}
export const api_top = (R, p) => topRows(R.env, String(p.v.uid));

export async function api_tours(R, p) {
  const uid = String(p.v.uid), tours = activeTours(R.C);
  if (!tours.length) return { tours: [] };
  const out = [];
  for (const t of tours) {
    const list = (await R.env.DB.prepare('SELECT uid,name,score FROM tscores WHERE tid=? ORDER BY score DESC').bind(t.id).all()).results;
    let me = null;
    list.forEach((x, i) => { if (x.uid === uid) me = { rank: i + 1, score: x.score }; });
    out.push({ id: t.id, name: t.name, from: t.from, to: t.to, metric: t.metric, prize: t.prize, me,
      rows: list.slice(0, 10).map((x, i) => ({ rank: i + 1, name: shortName(x.name), score: x.score, me: x.uid === uid })) });
  }
  return { tours: out };
}
export const api_shopList = (R) => ({ items: R.C.shop.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name, price: x.price, img: x.img, stock: x.stock })) });
export async function api_shopBuy(R, p, b) {
  const item = R.C.shop.find((x) => x.id === String(b.id));
  if (!item) throw new Error('Приз не найден');
  // свежее значение из таблицы (остаток мог измениться)
  const row = (await sheetValues(R.env, ["'Магазин'!A" + item.row + ':F' + item.row]))[0][0] || [];
  if (String(row[5]).toLowerCase() !== 'да') throw new Error('Приз недоступен');
  const price = num(row[2]), stockRaw = row[4] === undefined ? '' : row[4];
  if (stockRaw !== '' && num(stockRaw) <= 0) throw new Error('Приз закончился');
  if (bal(p, 'main') < price) throw new Error('Не хватает фишек: нужно ' + fmt(price));
  setBal(p, 'main', bal(p, 'main') - price);
  R.tx.journal(p, 'main', 'покупка', -price, item.name);
  R.tx.order(String(p.v.uid), p.v.name, 'магазин', item.name + ' (' + price + ')');
  R.after.push(async () => {
    if (stockRaw !== '') await sheetWrite(R.env, "'Магазин'!E" + item.row, [[num(stockRaw) - 1]]);
    await notifyAdmins(R.env, '<b>Заказ из магазина</b>\n' + esc(item.name) + ' за ' + fmt(price) + ' фишек\nИгрок: ' + esc(p.v.name) + ' ' + esc(p.v.username) + '\nID: <code>' + p.v.uid + '</code>');
  });
  return { item: item.name, price };
}
export function api_achList(R, p) {
  const have = String(p.v.ach || '').split(',').filter(String);
  return { list: R.C.ach.map((a) => ({ name: a.name, desc: a.desc, done: have.includes(a.id) })) };
}
export async function api_topupRequest(R, p, b) {
  const uid = String(p.v.uid), k = 'topup:' + uid, last = Number(await kvGet(R.env, k)) || 0;
  if (Date.now() - last < 600000) return { throttled: true };
  await kvSet(R.env, k, Date.now());
  const who = String(b.contact || '');
  R.tx.order(uid, p.v.name, 'пополнение', who);
  R.after.push(() => notifyAdmins(R.env, '<b>Запрос на пополнение</b>\nИгрок: ' + esc(p.v.name) + ' ' + esc(p.v.username) + '\nID: <code>' + uid + '</code>\nНажал «Написать»: ' + esc(who) + '\n\nНачислить: <code>/give ' + uid + ' 1000</code>'));
  return {};
}
