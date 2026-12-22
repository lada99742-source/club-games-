-- Схема базы D1. Выполняется один раз (Cloudflare -> D1 -> ваша база -> Console -> вставить -> Execute).
CREATE TABLE IF NOT EXISTS players (
  uid TEXT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  main INTEGER NOT NULL DEFAULT 0,
  demo INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT 0,
  last_play INTEGER NOT NULL DEFAULT 0,
  last_topup INTEGER NOT NULL DEFAULT 0,
  games INTEGER NOT NULL DEFAULT 0,
  wagered INTEGER NOT NULL DEFAULT 0,
  week_key TEXT NOT NULL DEFAULT '',
  week_won INTEGER NOT NULL DEFAULT 0,
  ach TEXT NOT NULL DEFAULT '',
  blocked INTEGER NOT NULL DEFAULT 0,
  unsub INTEGER NOT NULL DEFAULT 0,
  refill TEXT NOT NULL DEFAULT '',
  ver INTEGER NOT NULL DEFAULT 0,
  upd INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_players_username ON players(username);
CREATE INDEX IF NOT EXISTS idx_players_week ON players(week_key, week_won);

CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
  acct TEXT NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, bal INTEGER NOT NULL, note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_journal_uid ON journal(uid, id);

CREATE TABLE IF NOT EXISTS stats (
  game TEXT NOT NULL, acct TEXT NOT NULL,
  rounds INTEGER NOT NULL DEFAULT 0, bets INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, upd INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (game, acct)
);
INSERT OR IGNORE INTO stats(game, acct) VALUES
 ('slots','main'),('slots','demo'),('rocket','main'),('rocket','demo'),('blackjack','main'),('blackjack','demo'),
 ('mines','main'),('mines','demo'),('plinko','main'),('plinko','demo'),('wheel','main'),('wheel','demo'),
 ('scratch','main'),('scratch','demo');

CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, data TEXT NOT NULL, ts INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', type TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'новая', upd INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tscores (
  key TEXT PRIMARY KEY, tid TEXT NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
  score INTEGER NOT NULL DEFAULT 0, upd INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS promo_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, ts INTEGER NOT NULL, pid TEXT NOT NULL, uid TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_promo_uid ON promo_log(uid);

CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS seen_updates (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL);
-- служебная таблица: защита от одновременных изменений баланса
CREATE TABLE IF NOT EXISTS _guard (ok INTEGER NOT NULL);
