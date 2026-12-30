
// Работа с базой D1: игроки, транзакции (Tx), сессии раундов.
// Картинки меняются в src/images.js или в листе «Картинки».
import { num } from './util.js';

export async function kvGet(env, k) {
  const r = await env.DB.prepare(
    'SELECT v FROM kv WHERE k=?'
  ).bind(k).first();

  return r ? r.v : null;
}

export const kvSet = (env, k, v) =>
  env.DB.prepare(
    'INSERT INTO kv(k,v,ts) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, ts=excluded.ts'
  ).bind(k, String(v), Date.now()).run();

const mk = (row) => ({
  v: row,
  dirty: false,
  ver: row.ver,
  newAch: []
});

export async function loadPlayer(env, uid) {
  const r = await env.DB.prepare(
    'SELECT * FROM players WHERE uid=?'
  ).bind(String(uid)).first();

  return r ? mk(r) : null;
}

export async function resolvePlayer(env, q) {
  q = String(q || '').trim();

  if (!q) return null;

  let p = await loadPlayer(env, q);
  if (p) return p;

  const un = (
    q.charAt(0) === '@' ? q : '@' + q
  ).toLowerCase();

  const rows = (
    await env.DB.prepare(
      "SELECT * FROM players WHERE username<>''"
    ).all()
  ).results;

  const r = rows.find(
    (x) => String(x.username).toLowerCase() === un
  );

  return r ? mk(r) : null;
}

export async function ensurePlayer(R, user) {
  const env = R.env;
  const uid = String(user.id);

  const name =
    [user.first_name, user.last_name].filter(String).join(' ') || uid;

  const un = user.username ? '@' + user.username : '';

  let p = await loadPlayer(env, uid);

  if (!p) {
    const now = Date.now();

    await env.DB.prepare(
      'INSERT OR IGNORE INTO players(uid,username,name,main,demo,created,upd) VALUES(?,?,?,0,?,?,?)'
    ).bind(
      uid,
      un,
      name,
      num(R.C.settings.demo_start, 10000),
      now,
      now
    ).run();

    p = await loadPlayer(env, uid);

    if (!p) {
      throw new Error('Не удалось создать игрока');
    }
  }

  if (p.v.name !== name) {
    p.v.name = name;
    p.dirty = true;
  }

  if (un && p.v.username !== un) {
    p.v.username = un;
    p.dirty = true;
  }

  // blocked — только статус блокировки бота в Telegram.
  // banned и blocked_until здесь не сбрасываем.
  if (p.v.blocked) {
    p.v.blocked = 0;
    p.dirty = true;
  }

  R.tx.track(p);

  return p;
}

export async function sessGet(env, uid, game) {
  const r = await env.DB.prepare(
    'SELECT data FROM sessions WHERE key=?'
  ).bind(uid + ':' + game).first();

  if (!r) return null;

  try {
    return JSON.parse(r.data);
  } catch (e) {
    return null;
  }
}

// =====================================
// ТРАНЗАКЦИИ
// =====================================

export class Tx {
  constructor(env) {
    this.env = env;
    this.players = [];
    this.stmts = [];
  }

  track(p) {
    if (!this.players.includes(p)) {
      this.players.push(p);
    }

    return p;
  }

  add(sql, ...args) {
    this.stmts.push(
      this.env.DB.prepare(sql).bind(...args)
    );
  }

  journal(p, acct, type, amount, note) {
    this.add(
      'INSERT INTO journal(ts,uid,name,acct,type,amount,bal,note) VALUES(?,?,?,?,?,?,?,?)',
      Date.now(),
      p.v.uid,
      p.v.name,
      acct,
      type,
      amount,
      p.v[acct],
      note || ''
    );
  }

  stat(game, acct, bet, win) {
    this.add(
      'INSERT INTO stats(game,acct,rounds,bets,wins,upd) VALUES(?,?,1,?,?,?) ON CONFLICT(game,acct) DO UPDATE SET rounds=rounds+1, bets=bets+excluded.bets, wins=wins+excluded.wins, upd=excluded.upd',
      game,
      acct,
      bet,
      win,
      Date.now()
    );
  }

  tourScore(key, tid, uid, name, delta) {
    this.add(
      'INSERT INTO tscores(key,tid,uid,name,score,upd) VALUES(?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET name=excluded.name, score=score+excluded.score, upd=excluded.upd',
      key,
      tid,
      uid,
      name,
      delta,
      Date.now()
    );
  }

  sessSet(uid, game, data) {
    this.add(
      'INSERT INTO sessions(key,data,ts) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data, ts=excluded.ts',
      uid + ':' + game,
      JSON.stringify(data),
      Date.now()
    );
  }

  // Запись только если данные не изменились с момента чтения.
  cas(table, keyCol, valCol, key, old, data) {
    const now = Date.now();

    if (old === undefined || old === null) {
      this.add(
        `INSERT OR IGNORE INTO ${table}(${keyCol},${valCol},ts) VALUES(?,?,?)`,
        key,
        data,
        now
      );
    } else if (data === null) {
      this.add(
        `DELETE FROM ${table} WHERE ${keyCol}=? AND ${valCol}=?`,
        key,
        old
      );
    } else {
      this.add(
        `UPDATE ${table} SET ${valCol}=?, ts=? WHERE ${keyCol}=? AND ${valCol}=?`,
        data,
        now,
        key,
        old
      );
    }

    this.add(
      'INSERT INTO _guard(ok) SELECT CASE WHEN changes()=1 THEN 1 END'
    );
  }

  sessCas(uid, game, old, data) {
    this.cas(
      'sessions',
      'key',
      'data',
      uid + ':' + game,
      old,
      data
    );
  }

  kvCas(key, old, data) {
    this.cas('kv', 'k', 'v', key, old, data);
  }

  sessDel(uid, game) {
    this.add(
      'DELETE FROM sessions WHERE key=?',
      uid + ':' + game
    );
  }

  order(uid, name, type, detail) {
    this.add(
      "INSERT INTO orders(ts,uid,name,type,detail,status,upd) VALUES(?,?,?,?,?,'новая',?)",
      Date.now(),
      uid,
      name,
      type,
      detail,
      Date.now()
    );
  }

  // =====================================
  // СОХРАНЕНИЕ ИЗМЕНЕНИЙ
  // =====================================

  async commit() {
    const D = this.env.DB;
    const now = Date.now();

    const b = [];
    const done = [];

    for (const p of this.players) {
      if (!p.dirty) continue;

      const v = p.v;

      b.push(
        D.prepare(
          'UPDATE players SET username=?,name=?,main=?,demo=?,last_play=?,last_topup=?,games=?,wagered=?,week_key=?,week_won=?,ach=?,blocked=?,unsub=?,refill=?,banned=?,blocked_until=?,ver=ver+1,upd=? WHERE uid=? AND ver=?'
        ).bind(
          v.username,
          v.name,
          v.main,
          v.demo,
          v.last_play,
          v.last_topup,
          v.games,
          v.wagered,
          v.week_key,
          v.week_won,
          v.ach,
          v.blocked ? 1 : 0,
          v.unsub ? 1 : 0,
          v.refill,
          v.banned ? 1 : 0,
          num(v.blocked_until, 0),
          now,
          v.uid,
          p.ver
        )
      );

      b.push(
        D.prepare(
          'INSERT INTO _guard(ok) SELECT CASE WHEN changes()=1 THEN 1 END'
        )
      );

      done.push(p);
    }

    b.push(...this.stmts);
    this.stmts = [];

    if (!b.length) return;

    b.push(
      D.prepare('DELETE FROM _guard')
    );

    try {
      await D.batch(b);
    } catch (e) {
      if (/_guard|NOT NULL/i.test(String(e.message))) {
        throw new Error(
          'Сервер был занят. Повторите действие.'
        );
      }

      throw e;
    }

    for (const p of done) {
      p.ver += 1;
      p.dirty = false;
    }
  }
}
