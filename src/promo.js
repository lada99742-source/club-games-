// Рассылки акций по сегментам. Тексты и условия задаются в листе «Акции».
import { num, esc, fmt, fmtTs, kyivHour, daysSince, sleep } from './util.js';
import { tg, tgSend, markBlocked, openAppKeyboard } from './tg.js';
import { dateInRange } from './wallet.js';
import { sheetWrite } from './sheets.js';

const goParam = (go) => ({ 'игры': '', 'пополнить': 'topup', 'пополнение': 'topup', 'магазин': 'shop', 'турниры': 'tours', 'рейтинг': 'top' }[go] || '');
const fillText = (tpl, name, main, demo) => String(tpl).replace(/\{имя\}/g, esc(name)).replace(/\{баланс\}/g, fmt(main)).replace(/\{демо\}/g, fmt(demo));
const segDays = (seg) => { const m = /^(\d+)\s*(дн|день|дня|дней)/.exec(seg); return m && /без игры/.test(seg) ? Number(m[1]) : 0; };

export async function sendPromo(env, pr, uid, name, main, demo) {
  const text = fillText(pr.text, name, main, demo);
  const kb = pr.btn ? openAppKeyboard(env, pr.btn, goParam(pr.go)) : null;
  let r;
  if (pr.img) {
    const payload = { chat_id: String(uid), photo: pr.img, caption: text.slice(0, 1024), parse_mode: 'HTML' };
    if (kb) payload.reply_markup = kb;
    r = await tg(env, 'sendPhoto', payload);
    if (!r.ok && r.error_code === 403) await markBlocked(env, uid, true);
  } else r = await tgSend(env, uid, text, kb);
  return !!(r && r.ok);
}
export async function promoTestTo(env, C, id, uid) {
  const pr = C.promos.find((x) => x.id === String(id));
  if (!pr) return 'Акция с ID «' + id + '» не найдена в листе «Акции».';
  return (await sendPromo(env, pr, uid, 'Тест', 12500, 10000)) ? 'Тест отправлен.' : 'Не получилось отправить. Проверьте текст и ссылку на картинку.';
}
// force=true: игнорировать часовое окно (команда /promo)
export async function runPromos(env, C, force) {
  const started = Date.now(), s = C.settings, hour = kyivHour();
  if (!force && (hour < num(s.promo_hour_from, 10) || hour >= num(s.promo_hour_to, 21))) return 0;
  const promos = C.promos.filter((x) => x.status === 'активна' && dateInRange(x.from, x.to));
  if (!promos.length) return 0;
  const ns = promos.map((x) => segDays(x.segment)).filter(Boolean).sort((a, b) => a - b);
  const D = env.DB;
  const players = (await D.prepare('SELECT * FROM players').all()).results;
  const logs = (await D.prepare('SELECT key,ts,uid FROM promo_log').all()).results;
  const sent = {}, lastAny = {};
  logs.forEach((r) => { sent[r.key] = r.ts; if (!lastAny[r.uid] || r.ts > lastAny[r.uid]) lastAny[r.uid] = r.ts; });
  const gap = num(s.promo_min_gap_days, 3), maxRun = Math.min(num(s.promo_max_per_run, 150), 800);
  const counts = {}; let total = 0;
  outer:
  for (const pr of promos) {
    const n = segDays(pr.segment); let upper = Infinity;
    if (n) for (const x of ns) if (x > n) { upper = x; break; }
    for (const v of players) {
      if (total >= maxRun || Date.now() - started > 120000) break outer;
      if (v.blocked || v.unsub) continue;
      if (lastAny[v.uid] && daysSince(lastAny[v.uid]) < gap) continue;
      const key = pr.id + ':' + v.uid, prev = sent[key];
      let ok = false;
      if (n) {
        const d = daysSince(v.last_play || v.created);
        ok = d >= n && d < upper;
        if (ok && prev && !(v.last_play && v.last_play > prev)) ok = false;
      } else {
        if (prev) continue;
        if (pr.segment === 'не пополнял') ok = !v.last_topup && daysSince(v.created) >= 1;
        else if (pr.segment === 'нулевой баланс') ok = !!v.last_topup && v.main <= 0;
        else if (pr.segment === 'все') ok = true;
      }
      if (!ok) continue;
      if (await sendPromo(env, pr, v.uid, v.name, v.main, v.demo)) {
        const now = Date.now();
        await D.prepare('INSERT OR IGNORE INTO promo_log(key,ts,pid,uid) VALUES(?,?,?,?)').bind(key, now, pr.id, v.uid).run();
        sent[key] = now; lastAny[v.uid] = now; counts[pr.id] = (counts[pr.id] || 0) + 1; total++;
      }
      await sleep(40);
    }
  }
  for (const pr of promos) if (counts[pr.id]) { try { await sheetWrite(env, "'Акции'!K" + pr.row, [[pr.sent + counts[pr.id]]]); } catch (e) { /* не критично */ } }
  return total;
}
// Брошенный покерный стол: стек возвращаем на демо-баланс и только потом удаляем стол.
// Всё одной транзакцией; условие data=? не даёт вернуть фишки дважды.
function closePokerTable(D, r) {
  const d = JSON.parse(r.data), uid = r.key.split(':')[0];
  const chips = Math.max(0, Math.floor(Number(d.g.players[0].chips) || 0));
  const same = 'EXISTS(SELECT 1 FROM sessions WHERE key=? AND data=?)';
  const now = Date.now(), st = [];
  if (chips > 0) {
    st.push(D.prepare('UPDATE players SET demo=demo+?, ver=ver+1, upd=? WHERE uid=? AND ' + same).bind(chips, now, uid, r.key, r.data));
    st.push(D.prepare("INSERT INTO journal(ts,uid,name,acct,type,amount,bal,note) SELECT ?,uid,name,'demo','выигрыш',?,demo,'Покер: стол закрыт, стек возвращён' FROM players WHERE uid=? AND " + same).bind(now, chips, uid, r.key, r.data));
  }
  st.push(D.prepare('DELETE FROM sessions WHERE key=? AND data=?').bind(r.key, r.data));
  return D.batch(st);
}
// Брошенные раунды старше 2 дней: считаем проигрышем в статистике и удаляем.
// Покер — исключение: фишки за столом возвращаются игроку.
export async function cleanSessions(env) {
  const D = env.DB, old = (await D.prepare('SELECT key,data FROM sessions WHERE ts<?').bind(Date.now() - 2 * 86400000).all()).results;
  const st = [];
  for (const r of old) {
    if (r.key.endsWith(':poker')) {
      // Если стол не разобрать, оставляем его: удаление сожгло бы фишки.
      try { await closePokerTable(D, r); } catch (e) { console.log('poker cleanup', r.key, e && e.message); }
      continue;
    }
    try {
      const d = JSON.parse(r.data), game = r.key.split(':')[1];
      if (d.acct) st.push(D.prepare('INSERT INTO stats(game,acct,rounds,bets,wins,upd) VALUES(?,?,1,?,0,?) ON CONFLICT(game,acct) DO UPDATE SET rounds=rounds+1,bets=bets+excluded.bets,upd=excluded.upd').bind(game, d.acct, d.bet || 0, Date.now()));
    } catch (e) { /* пропускаем */ }
    st.push(D.prepare('DELETE FROM sessions WHERE key=?').bind(r.key));
  }
  for (let i = 0; i < st.length; i += 80) await D.batch(st.slice(i, i + 80));
  await D.prepare('DELETE FROM seen_updates WHERE ts<?').bind(Date.now() - 86400000).run();
  return old.length;
}
