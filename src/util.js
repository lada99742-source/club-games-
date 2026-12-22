// Общие константы и утилиты.
// Картинки меняются в файле src/images.js или в листе «Картинки» таблицы.
export const BUILD = 'cf-2026-12-21-a';
export const TZ = 'Europe/Kiev';

export const SHEETS = {
  PLAYERS: 'Игроки', JOURNAL: 'Журнал', SETTINGS: 'Настройки', STATS: 'Статистика',
  CONTACTS: 'Контакты', SLOTS: 'Слоты', WHEEL: 'Колесо', SCRATCH: 'Скретч',
  SHOP: 'Магазин', ORDERS: 'Заявки', TOURS: 'Турниры', TSCORES: 'ТурнирОчки',
  ACH: 'Достижения', PROMO: 'Акции', PROMOLOG: 'РассылкиЛог', SESSIONS: 'Сессии', IMAGES: 'Картинки'
};
export const GAMES = ['slots', 'rocket', 'blackjack', 'mines', 'plinko', 'wheel', 'scratch'];
export const GAME_NAMES = {
  slots: 'Слоты', rocket: 'Ракета', blackjack: 'Блэкджек', mines: 'Мины',
  plinko: 'Plinko', wheel: 'Колесо', scratch: 'Скретч'
};
export const ACCTS = ['main', 'demo'];

export const DEFAULT_SETTINGS = [
  ['app_name', 'CLUB GAMES', 'Название в приложении'],
  ['disclaimer', 'Игра на виртуальных фишках. Вывод денег невозможен.', 'Предупреждение внизу приложения'],
  ['welcome_text', 'Добро пожаловать! Нажми «Играть».', 'Текст ответа на /start'],
  ['topup_text', 'Напишите нам, и мы начислим фишки.', 'Текст на экране «Пополнение»'],
  ['demo_start', 10000, 'Стартовые демо-фишки новому игроку'],
  ['demo_refill_amount', 10000, 'Сколько демо-фишек даёт пополнение демо'],
  ['demo_refill_below', 100, 'Пополнить демо можно, если демо-баланс меньше этого'],
  ['demo_refill_per_day', 3, 'Сколько раз в день можно пополнять демо'],
  ['bet_min', 10, 'Минимальная ставка'],
  ['bet_max', 5000, 'Максимальная ставка (основной счёт)'],
  ['demo_bet_max', 50000, 'Максимальная ставка (демо)'],
  ['rocket_rtp', 96, 'Возврат ракеты, %'],
  ['rocket_speed', 0.15, 'Скорость роста множителя ракеты (больше = быстрее)'],
  ['rocket_grace', 1.2, 'Поблажка на задержку связи, секунды (на Cloudflare можно уменьшить до 0.3–0.5)'],
  ['rocket_max', 1000, 'Максимальный множитель ракеты'],
  ['bj_pay', 1.3, 'Выплата за блэкджек: 1.5 = 3:2 (~98.8%), 1.3 (~98.1%), 1.2 = 6:5 (~97.7%)'],
  ['mines_rtp', 96, 'Возврат мин, %'],
  ['plinko_rtp', 96, 'Возврат Plinko, %'],
  ['promo_hour_from', 10, 'Рассылки не раньше (час, Киев)'],
  ['promo_hour_to', 21, 'Рассылки не позже (час, Киев)'],
  ['promo_min_gap_days', 3, 'Минимум дней между акциями одному игроку'],
  ['promo_max_per_run', 150, 'Максимум сообщений за один запуск рассылки']
];

// ---------- числа и текст ----------
export function num(v, def) {
  const n = Number(v);
  return (v === '' || v === null || v === undefined || isNaN(n)) ? (def === undefined ? 0 : def) : n;
}
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// Случайное число [0,1) из криптографического генератора
export function rnd() {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return (a[0] * 2097152 + (a[1] >>> 11)) / 9007199254740992;
}
export const randInt = (n) => Math.floor(rnd() * n);

// ---------- время (Киев) ----------
const dtf = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
function parts(ms) { const o = {}; for (const p of dtf.formatToParts(ms)) o[p.type] = p.value; return o; }
export function fmtTs(ms) {
  if (ms === undefined) ms = Date.now();
  if (!ms) return '';
  const o = parts(ms);
  return o.year + '-' + o.month + '-' + o.day + ' ' + o.hour + ':' + o.minute + ':' + o.second;
}
export const todayStr = () => fmtTs(Date.now()).slice(0, 10);
export const kyivHour = () => Number(parts(Date.now()).hour);
export function weekKey() {
  const [y, m, d] = todayStr().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - (dow - 1));
  return dt.toISOString().slice(0, 10);
}
function tzOffset(ms) {
  const o = parts(ms);
  return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute, +o.second) - Math.floor(ms / 1000) * 1000;
}
// 'yyyy-MM-dd HH:mm:ss' (время по Киеву) -> миллисекунды; 0, если не похоже на дату
export function parseTs(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || ''));
  if (!m) return 0;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  let ms = asUtc - tzOffset(asUtc);
  return asUtc - tzOffset(ms);
}
// число из Google Таблицы (дата-серийный номер) -> 'yyyy-MM-dd HH:mm:ss'
export const serialToTs = (n) => new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000)).toISOString().slice(0, 19).replace('T', ' ');
// значение ячейки (строка или серийный номер) -> миллисекунды
export function cellToMs(v) {
  if (v === '' || v === null || v === undefined) return 0;
  if (typeof v === 'number') return v > 20000 && v < 100000 ? parseTs(serialToTs(v)) : 0;
  return parseTs(v);
}
// значение ячейки -> 'yyyy-MM-dd'
export function dateStr(v) {
  if (typeof v === 'number') return v > 20000 && v < 100000 ? serialToTs(v).slice(0, 10) : '';
  return String(v || '').slice(0, 10);
}
export const daysSince = (ms) => (!ms ? 9999 : (Date.now() - ms) / 86400000);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const isAdmin = (env, uid) => String(env.ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(String).includes(String(uid));
export const adminIds = (env) => String(env.ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(String);
