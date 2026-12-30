// Тесты покера через настоящий вход Worker'а, с базой SQLite вместо D1. Запуск: npm test (Node 22+).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { signDcs } from '../src/auth.js';
import { cleanSessions } from '../src/promo.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    exec: () => db.prepare(sql).run(...args)
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try { list.forEach((s) => s.exec()); db.exec('COMMIT'); }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
}

async function setup() {
  const env = { DB: fakeD1(), BOT_TOKEN: 'test:token', ADMIN_IDS: '1' };
  const config = { settings: { demo_start: 100000 }, shop: [], ach: [], tours: [], contacts: [] };
  env.DB.db.prepare('INSERT INTO kv(k,v,ts) VALUES(?,?,?)').run('config', JSON.stringify(config), Date.now());
  const user = JSON.stringify({ id: 7, first_name: 'T' });
  const auth = String(Math.floor(Date.now() / 1000));
  const hash = await signDcs(`auth_date=${auth}\nuser=${user}`, env.BOT_TOKEN);
  const initData = new URLSearchParams({ user, auth_date: auth, hash }).toString();
  const api = async (a, extra = {}) => {
    const req = new Request('https://x/', { method: 'POST', body: JSON.stringify({ a, initData, ...extra }) });
    return (await worker.fetch(req, env, { waitUntil() {} })).json();
  };
  const demo = () => env.DB.db.prepare("SELECT demo FROM players WHERE uid='7'").get().demo;
  const table = () => JSON.parse(env.DB.db.prepare("SELECT data FROM sessions WHERE key='7:poker'").get().data);
  const ok = async (a, extra) => { const r = await api(a, extra); assert.equal(r.ok, true, a + ': ' + r.err); return r; };
  return { env, api, ok, demo, table };
}

const sit = (bots = 3, extra = {}) => ({ bots, stake: 0, buyin: 2000, boss: null, timer: false, ...extra });

// Случайный, но допустимый ход игрока.
function move(g) {
  const me = g.players[0], need = g.cur - me.bet, r = Math.random();
  if (r < .15) return { type: 'fold', seq: g.seq };
  if (r < .25) return { type: 'allin', seq: g.seq };
  if (r < .4 && !me.acted && me.chips > need) {
    return { type: 'raise', to: Math.min(me.bet + me.chips, g.cur + g.minRaise), seq: g.seq };
  }
  return { type: 'call', seq: g.seq };
}

const sum = (g) => g.players.reduce((n, p) => n + p.chips + (g.over ? 0 : p.total), 0);

test('много раздач: фишки не появляются и не пропадают, колода и чужие карты скрыты', async () => {
  const t = await setup();
  await t.ok('poker_state');
  let hands = 0;
  for (let round = 0; round < 60; round++) {
    const bots = 1 + (round % 7);
    if (t.demo() < 2000) break;
    const before = t.demo();
    let r = await t.ok('poker_sit', sit(bots));
    const inPlay = 2000 * (bots + 1);
    let atTable = r.session.g.players.reduce((n, p) => n + p.chips + (r.session.g.over ? 0 : p.total), 0);
    let gone = 0; // фишки выбывших ботов
    assert.equal(atTable, inPlay);
    for (let h = 0; h < 25; h++) {
      let g = r.session.g, guard = 0;
      while (!g.over && guard++ < 100) {
        r = await t.ok('poker_act', move(g));
        g = r.session.g;
      }
      assert.ok(g.over, 'раздача должна заканчиваться');
      hands++;
      for (const f of r.frames) {
        assert.equal(f.g.deck, undefined);
        if (!f.g.over) f.g.players.slice(1).forEach((p) => assert.equal(p.cards.length, 0));
      }
      if (!g.showdown) g.players.slice(1).forEach((p) => assert.equal(p.cards.length, 0));
      assert.equal(sum(g) + gone, inPlay);
      if (g.players[0].chips <= 0 || g.players.filter((p, i) => i && p.chips > 0).length === 0) break;
      gone += g.players.slice(1).filter((p) => p.chips <= 0).reduce((n, p) => n + p.chips, 0);
      r = await t.ok('poker_next');
    }
    const stack = r.session.g.players[0].chips;
    const wasOver = r.session.g.over;
    if (!wasOver) { while (!r.session.g.over) r = await t.ok('poker_act', move(r.session.g)); }
    const left = await t.ok('poker_leave');
    if (wasOver) assert.equal(left.returned, stack);
    assert.equal(t.demo(), before - 2000 + left.returned);
  }
  assert.ok(hands > 100, 'сыграно раздач: ' + hands);
});

test('докупка попадает в стек за столом', async () => {
  const t = await setup();
  await t.ok('poker_state');
  let r = await t.ok('poker_sit', sit(1));
  r = await t.ok('poker_act', { type: 'fold', seq: r.session.g.seq });
  const stack = r.session.g.players[0].chips, before = t.demo();
  r = await t.ok('poker_rebuy', { amount: 1000 });
  assert.equal(r.session.g.players[0].chips, stack + 1000);
  r = await t.ok('poker_leave');
  assert.equal(r.returned, stack + 1000);
  assert.equal(t.demo(), before - 1000 + r.returned);
});

test('один на один малый блайнд ставит дилер и ходит первым', async () => {
  const t = await setup();
  await t.ok('poker_state');
  const r = await t.ok('poker_sit', sit(1));
  const first = r.frames[0].g;
  assert.equal(first.dealer, 0);
  assert.equal(first.players[0].bet, 10);
  assert.equal(first.players[1].bet, 20);
  assert.equal(first.turn, 0);
});

test('время вышло: пас или чек делает сервер', async () => {
  const t = await setup();
  await t.ok('poker_state');
  const r = await t.ok('poker_sit', sit(1, { timer: true }));
  assert.ok(r.session.g.turnLeft > 0);
  const s = t.table();
  s.deadline = 1;
  t.env.DB.db.prepare("UPDATE sessions SET data=? WHERE key='7:poker'").run(JSON.stringify(s));
  const late = await t.ok('poker_act', { type: 'allin', seq: s.g.seq });
  assert.equal(late.late, true);
  assert.ok(late.session.g.players[0].folded);
});

test('два одновременных запроса не проходят оба', async () => {
  const t = await setup();
  await t.ok('poker_state');
  const r = await t.ok('poker_sit', sit(3));
  let g = r.session.g;
  while (!g.over) g = (await t.ok('poker_act', { type: 'call', seq: g.seq })).session.g;
  const before = t.demo();
  const res = await Promise.all([t.api('poker_leave'), t.api('poker_leave'), t.api('poker_leave')]);
  const passed = res.filter((x) => x.ok);
  assert.equal(passed.length, 1);
  assert.equal(t.demo(), before + passed[0].returned);
});

test('чистка брошенного стола возвращает стек', async () => {
  const t = await setup();
  await t.ok('poker_state');
  await t.ok('poker_sit', sit(2));
  const chips = t.table().g.players[0].chips, before = t.demo();
  t.env.DB.db.exec('UPDATE sessions SET ts=0');
  await cleanSessions(t.env);
  await cleanSessions(t.env);
  assert.equal(t.demo(), before + chips);
  assert.equal(t.env.DB.db.prepare('SELECT COUNT(*) c FROM sessions').get().c, 0);
});

test('опыт, статистика и история растут; босс выбирается по номеру из приложения', async () => {
  const t = await setup();
  await t.ok('poker_state');
  let r = await t.ok('poker_sit', sit(1));
  r = await t.ok('poker_act', { type: 'fold', seq: r.session.g.seq });
  assert.equal(r.profile.stats.played, 1);
  assert.ok(r.profile.xp > 0);
  assert.equal(r.hands.length, 1);
  await t.ok('poker_leave');
  const locked = await t.api('poker_sit', sit(1, { boss: 0 }));
  assert.equal(locked.ok, false);
  t.env.DB.db.prepare("UPDATE kv SET v=json_set(v,'$.lvl',25) WHERE k='poker_profile:7'").run();
  r = await t.ok('poker_sit', sit(1, { boss: 0 }));
  assert.equal(r.session.boss, 'mines');
});

test('названия действий совпадают с приложением', async () => {
  const t = await setup();
  for (const a of ['shop_list', 'ach_list', 'topup_request']) await t.ok(a);
  const r = await t.api('shop_buy', { id: 'нет' });
  assert.equal(r.err, 'Приз не найден');
});
