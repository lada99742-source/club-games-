// Копия данных в Google Таблицу (раз в минуту) и разовый перенос старых данных из таблицы в базу.
import { SHEETS, GAMES, ACCTS, GAME_NAMES, fmtTs, cellToMs, dateStr } from './util.js';
import { kvGet, kvSet } from './db.js';
import { sheetWrite, sheetAppend, sheetValues } from './sheets.js';

const Q = (n, r) => "'" + n + "'!" + r;
const CH = 2000;

async function rewrite(env, key, sheet, cols, sql, toRow, stamp) {
  const s = await env.DB.prepare(stamp).first();
  const sig = s.m + ':' + s.c;
  if ((await kvGet(env, key)) === sig) return;
  const rows = (await env.DB.prepare(sql).all()).results.map(toRow);
  for (let i = 0; i < rows.length; i += CH) await sheetWrite(env, Q(sheet, 'A' + (2 + i) + ':' + cols + (1 + i + Math.min(CH, rows.length - i))), rows.slice(i, i + CH));
  await kvSet(env, key, sig);
}
async function append(env, key, sheet, cols, sql, toRow) {
  const last = Number(await kvGet(env, key)) || 0;
  const rs = (await env.DB.prepare(sql).bind(last).all()).results;
  if (!rs.length) return;
  await sheetAppend(env, Q(sheet, 'A:' + cols), rs.map(toRow));
  await kvSet(env, key, rs[rs.length - 1].id);
}
export async function syncAll(env) {
  const err = [];
  const run = async (f) => { try { await f(); } catch (e) { err.push(String(e.message || e).slice(0, 200)); } };
  await run(() => append(env, 'sync_journal', SHEETS.JOURNAL, 'H', 'SELECT * FROM journal WHERE id>? ORDER BY id LIMIT 500',
    (r) => [fmtTs(r.ts), r.uid, r.name, r.acct, r.type, r.amount, r.bal, r.note]));
  await run(() => rewrite(env, 'sync_players', SHEETS.PLAYERS, 'Q', 'SELECT * FROM players ORDER BY rowid',
    (r) => [r.uid, r.username, r.name, r.main, r.demo, fmtTs(r.created), fmtTs(r.last_play), fmtTs(r.last_topup), r.games, r.wagered, r.week_key, r.week_won, r.ach, r.blocked || '', r.unsub || '', '', r.refill],
    'SELECT COALESCE(MAX(upd),0) m, COUNT(*) c FROM players'));
  await run(() => rewrite(env, 'sync_stats', SHEETS.STATS, 'E', 'SELECT * FROM stats', (r) => [GAME_NAMES[r.game] || r.game, r.acct === 'main' ? 'основной' : 'демо', r.rounds, r.bets, r.wins],
    'SELECT COALESCE(MAX(upd),0) m, COUNT(*) c FROM stats'));
  await run(() => rewrite(env, 'sync_orders', SHEETS.ORDERS, 'G', 'SELECT * FROM orders ORDER BY id', (r) => [r.id, fmtTs(r.ts), r.uid, r.name, r.type, r.detail, r.status],
    'SELECT COALESCE(MAX(upd),0) m, COUNT(*) c FROM orders'));
  await run(() => rewrite(env, 'sync_tscores', SHEETS.TSCORES, 'E', 'SELECT * FROM tscores', (r) => [r.key, r.tid, r.uid, r.name, r.score],
    'SELECT COALESCE(MAX(upd),0) m, COUNT(*) c FROM tscores'));
  await run(() => append(env, 'sync_promolog', SHEETS.PROMOLOG, 'D', 'SELECT * FROM promo_log WHERE id>? ORDER BY id LIMIT 500', (r) => [r.key, fmtTs(r.ts), r.pid, r.uid]));
  await kvSet(env, 'sync_error', err.join(' | '));
  await kvSet(env, 'sync_last', Date.now());
  return err;
}

// ---------- разовый перенос из таблицы в базу ----------
const s = (v) => (v === undefined || v === null ? '' : String(v));
const n = (v) => { const x = Number(v); return isNaN(x) ? 0 : Math.round(x); };
export async function importFromSheets(env, force) {
  const D = env.DB;
  const have = (await D.prepare('SELECT COUNT(*) c FROM players').first()).c;
  if (have > 0 && !force) throw new Error('В базе уже есть игроки (' + have + '). Перенос отменён. Если это только тестовые данные, добавьте в адрес &force=1');
  if (force) for (const t of ['players', 'journal', 'orders', 'tscores', 'sessions', 'promo_log']) await D.prepare('DELETE FROM ' + t).run();
  const [pl, jr, st, od, ts, se, pg] = await sheetValues(env, [
    Q(SHEETS.PLAYERS, 'A2:Q'), Q(SHEETS.JOURNAL, 'A2:H'), Q(SHEETS.STATS, 'A2:E'), Q(SHEETS.ORDERS, 'A2:G'),
    Q(SHEETS.TSCORES, 'A2:E'), Q(SHEETS.SESSIONS, 'A2:C'), Q(SHEETS.PROMOLOG, 'A2:D')]);
  const now = Date.now(), out = {};
  const batch = async (stmts) => { for (let i = 0; i < stmts.length; i += 80) await D.batch(stmts.slice(i, i + 80)); };

  const P = pl.filter((r) => s(r[0]) !== '').map((r) => D.prepare(
    'INSERT OR REPLACE INTO players(uid,username,name,main,demo,created,last_play,last_topup,games,wagered,week_key,week_won,ach,blocked,unsub,refill,ver,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)')
    .bind(s(r[0]), s(r[1]), s(r[2]), n(r[3]), n(r[4]), cellToMs(r[5]), cellToMs(r[6]), cellToMs(r[7]), n(r[8]), n(r[9]), dateStr(r[10]), n(r[11]), s(r[12]), r[13] ? 1 : 0, r[14] ? 1 : 0, s(r[16]), now));
  await batch(P); out.players = P.length;

  const J = jr.filter((r) => s(r[1]) !== '').map((r) => D.prepare('INSERT INTO journal(ts,uid,name,acct,type,amount,bal,note) VALUES(?,?,?,?,?,?,?,?)')
    .bind(cellToMs(r[0]), s(r[1]), s(r[2]), s(r[3]), s(r[4]), n(r[5]), n(r[6]), s(r[7])));
  await batch(J); out.journal = J.length;
  const mj = (await D.prepare('SELECT COALESCE(MAX(id),0) m FROM journal').first()).m;
  await kvSet(env, 'sync_journal', mj);

  const S = []; st.slice(0, GAMES.length * 2).forEach((r, i) => {
    S.push(D.prepare('INSERT INTO stats(game,acct,rounds,bets,wins,upd) VALUES(?,?,?,?,?,?) ON CONFLICT(game,acct) DO UPDATE SET rounds=excluded.rounds,bets=excluded.bets,wins=excluded.wins,upd=excluded.upd')
      .bind(GAMES[Math.floor(i / 2)], ACCTS[i % 2], n(r[2]), n(r[3]), n(r[4]), now));
  });
  await batch(S); out.stats = S.length;

  const O = od.filter((r) => s(r[2]) !== '').map((r) => D.prepare('INSERT OR REPLACE INTO orders(id,ts,uid,name,type,detail,status,upd) VALUES(?,?,?,?,?,?,?,?)')
    .bind(n(r[0]) > 0 ? n(r[0]) : null, cellToMs(r[1]), s(r[2]), s(r[3]), s(r[4]), s(r[5]), s(r[6]) || 'новая', now));
  await batch(O); out.orders = O.length;

  const T = ts.filter((r) => s(r[0]) !== '').map((r) => D.prepare('INSERT OR REPLACE INTO tscores(key,tid,uid,name,score,upd) VALUES(?,?,?,?,?,?)').bind(s(r[0]), s(r[1]), s(r[2]), s(r[3]), n(r[4]), now));
  await batch(T); out.tscores = T.length;

  const E = se.filter((r) => s(r[0]) !== '').map((r) => D.prepare('INSERT OR REPLACE INTO sessions(key,data,ts) VALUES(?,?,?)').bind(s(r[0]), s(r[1]), cellToMs(r[2]) || now));
  await batch(E); out.sessions = E.length;

  const G = pg.filter((r) => s(r[0]) !== '').map((r) => D.prepare('INSERT OR IGNORE INTO promo_log(key,ts,pid,uid) VALUES(?,?,?,?)').bind(s(r[0]), cellToMs(r[1]), s(r[2]), s(r[3])));
  await batch(G); out.promo_log = G.length;
  const mp = (await D.prepare('SELECT COALESCE(MAX(id),0) m FROM promo_log').first()).m;
  await kvSet(env, 'sync_promolog', mp);
  for (const k of ['sync_players', 'sync_stats', 'sync_orders', 'sync_tscores']) await D.prepare('DELETE FROM kv WHERE k=?').bind(k).run();
  await kvSet(env, 'import_done', now);
  return out;
}
