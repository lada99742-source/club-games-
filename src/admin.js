// Админка Mini App (доступна только ID из ADMIN_IDS).
import { GAMES, ACCTS, GAME_NAMES, fmtTs } from './util.js';
import { loadPlayer } from './db.js';
import { adminChange } from './wallet.js';

export async function adminFind(env, qq) {
  const q = String(qq || '').trim().toLowerCase();
  if (!q) return { rows: [] };
  const all = (await env.DB.prepare('SELECT uid,username,name,main,demo,last_play FROM players ORDER BY rowid DESC').all()).results;
  const out = [];
  for (const r of all) {
    if (out.length >= 6) break;
    if (r.uid === q || String(r.username).toLowerCase().includes(q) || String(r.name).toLowerCase().includes(q))
      out.push({ uid: r.uid, name: r.name, username: r.username, main: r.main, demo: r.demo, last_play: fmtTs(r.last_play) });
  }
  return { rows: out };
}
export const Admin_find = (R, p, b) => adminFind(R.env, b.q);
async function target(R, p, uid) {
  if (String(uid) === String(p.v.uid)) return p;
  const t = await loadPlayer(R.env, String(uid));
  if (!t) throw new Error('Игрок не найден');
  return t;
}
async function change(R, p, b, sign) {
  const amount = Math.floor(Number(b.amount));
  if (!(amount > 0)) throw new Error('Введите сумму больше нуля');
  const t = await target(R, p, b.uid);
  const bl = adminChange(R, t, sign * amount, 'через приложение');
  return { uid: String(t.v.uid), name: t.v.name, main: bl };
}
export const Admin_give = (R, p, b) => change(R, p, b, 1);
export const Admin_take = (R, p, b) => change(R, p, b, -1);
export async function Admin_orders(R) {
  const rows = (await R.env.DB.prepare("SELECT * FROM orders WHERE status='новая' ORDER BY id DESC LIMIT 30").all()).results;
  return { rows: rows.map((r) => ({ id: String(r.id), ts: fmtTs(r.ts), uid: r.uid, name: r.name, type: r.type, detail: r.detail })) };
}
export function Admin_orderDone(R, p, b) {
  R.tx.add("UPDATE orders SET status='готово', upd=? WHERE id=?", Date.now(), Number(b.id));
  return {};
}
export async function adminStats(env) {
  const D = env.DB, rows = (await D.prepare('SELECT game,acct,rounds,bets,wins FROM stats').all()).results;
  const games = [];
  GAMES.forEach((g) => ACCTS.forEach((a) => {
    const r = rows.find((x) => x.game === g && x.acct === a) || { rounds: 0, bets: 0, wins: 0 };
    games.push({ game: g, acct: a, rounds: r.rounds, bets: r.bets, wins: r.wins, rtp: r.bets > 0 ? r.wins / r.bets : null });
  }));
  const w = Date.now() - 7 * 86400000;
  const t = await D.prepare('SELECT COUNT(*) total, COALESCE(SUM(last_play>=?),0) active7, COALESCE(SUM(created>=?),0) new7, COALESCE(SUM(main>0),0) withMain, COALESCE(SUM(CASE WHEN main>0 THEN main ELSE 0 END),0) sumMain FROM players').bind(w, w).first();
  return { games, names: GAME_NAMES, players: t };
}
export const Admin_stats = (R) => adminStats(R.env);
