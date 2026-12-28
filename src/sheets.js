// Google Таблица: чтение настроек, запись копий, создание листов.
// Доступ через сервисный аккаунт Google (секрет GOOGLE_SA).
import { SHEETS, DEFAULT_SETTINGS, num, dateStr } from './util.js';
import { IMAGES } from './images.js';
import { kvGet, kvSet } from './db.js';

let tokenCache = { t: '', exp: 0 };
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function accessToken(env) {
  if (tokenCache.t && Date.now() < tokenCache.exp - 60000) return tokenCache.t;
  if (!env.GOOGLE_SA) throw new Error('Не задан секрет GOOGLE_SA');
  const sa = JSON.parse(env.GOOGLE_SA), now = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = b64u(enc.encode(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + claim));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + b64u(sig)
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('Google не дал доступ: ' + (j.error_description || j.error || r.status));
  tokenCache = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tokenCache.t;
}
async function gfetch(env, path, opt) {
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + env.SHEET_ID + path, {
    ...(opt || {}), headers: { authorization: 'Bearer ' + (await accessToken(env)), 'content-type': 'application/json' }
  });
  const txt = await r.text();
  if (!r.ok) throw new Error('Google Sheets ' + r.status + ': ' + txt.slice(0, 300));
  return txt ? JSON.parse(txt) : {};
}
const q = (name, rng) => "'" + name + "'!" + rng;

// Возвращает массив «наборов строк» по списку диапазонов
export async function sheetValues(env, ranges) {
  if (!Array.isArray(ranges)) {
    throw new Error('Некорректный список диапазонов Google Sheets');
  }

  const qs = ranges.map(function (range) {
    return 'ranges=' + encodeURIComponent(range);
  }).join('&');

  const result = await gfetch(
    env,
    '/values:batchGet?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE&' + qs
  );

  const valueRanges = result.valueRanges || [];
  const output = [];

  for (let i = 0; i < ranges.length; i++) {
    const item = valueRanges[i];
    output.push(item && Array.isArray(item.values) ? item.values : []);
  }

  return output;
}

export const sheetWrite = (env, range, values, mode) =>
  gfetch(env, '/values/' + encodeURIComponent(range) + '?valueInputOption=' + (mode || 'RAW'), { method: 'PUT', body: JSON.stringify({ range, majorDimension: 'ROWS', values }) });
export const sheetAppend = (env, range, values) =>
  gfetch(env, '/values/' + encodeURIComponent(range) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: JSON.stringify({ values }) });
export const sheetTitles = async (env) => {
  const j = await gfetch(env, '?fields=sheets.properties.title');

  return Array.isArray(j.sheets)
    ? j.sheets.map((s) => s.properties.title)
    : [];
};
// ---------- настройки из таблицы ----------
const pad = (r, n) => { const o = []; for (let i = 0; i < n; i++) o.push(r[i] === undefined ? '' : r[i]); return o; };
const rowsOf = (vals, n) => {
  if (!Array.isArray(vals)) vals = [];

  return vals
    .map((r, i) => ({ r: pad(r, n), row: i + 2 }))
    .filter((x) => String(x.r[0]) !== '');
};
const yes = (v) => String(v).toLowerCase() === 'да';

const CONFIG_SHEETS = [
  [SHEETS.SETTINGS, 'A2:C'], [SHEETS.CONTACTS, 'A2:E'], [SHEETS.SLOTS, 'A2:I'], [SHEETS.WHEEL, 'A2:D'], [SHEETS.SCRATCH, 'A2:B'],
  [SHEETS.SHOP, 'A2:F'], [SHEETS.TOURS, 'A2:G'], [SHEETS.ACH, 'A2:E'], [SHEETS.PROMO, 'A2:K'], [SHEETS.IMAGES, 'A2:C']
];
export async function loadConfigFromSheets(env) {
  let sets;
  try { sets = await sheetValues(env, CONFIG_SHEETS.map(([n, r]) => q(n, r))); }
  catch (e) { // не хватает какого-то листа: читаем по одному
    sets = await Promise.all(CONFIG_SHEETS.map(([n, r]) => sheetValues(env, [q(n, r)]).then((x) => x[0]).catch(() => [])));
  }
  const [st, ct, sl, wh, sc, sh, to, ac, pr, im] = sets;
  const settings = {};
  DEFAULT_SETTINGS.forEach((r) => { settings[r[0]] = r[1]; });
  rowsOf(st, 3).forEach((x) => { if (x.r[1] !== '') settings[String(x.r[0])] = x.r[1]; });
  const images = {};
  IMAGES.forEach((r) => { if (r[1]) images[r[0]] = r[1]; });
  rowsOf(im, 3).forEach((x) => { if (String(x.r[1]).trim()) images[String(x.r[0])] = String(x.r[1]).trim(); });
  return {
    ts: Date.now(), settings, images,
    contacts: rowsOf(ct, 5).filter((x) => yes(x.r[4])).map((x) => ({ name: String(x.r[0]), tg: String(x.r[1]).replace(/^@/, ''), desc: String(x.r[2]), img: String(x.r[3]) })),
slots: rowsOf(sl, 9).map((x) => ({
  name: String(x.r[0]),
  img: String(x.r[1]),
  mult: num(x.r[2]),
  chance: num(x.r[3]),
  code: String(x.r[4]),
  mult4: num(x.r[5]),
  mult5: num(x.r[6]),
  type: String(x.r[7] || 'normal').toLowerCase().trim(),
  wildMult: num(x.r[8])
})),
    wheel: rowsOf(wh, 4).map((x) => ({ label: String(x.r[0]), mult: num(x.r[1]), weight: num(x.r[2]), color: String(x.r[3]) })),
    scratch: rowsOf(sc, 2).map((x) => ({ mult: num(x.r[0]), chance: num(x.r[1]) })),
    shop: rowsOf(sh, 6).map((x) => ({ id: String(x.r[0]), name: String(x.r[1]), price: num(x.r[2]), img: String(x.r[3]), stock: x.r[4] === '' ? null : num(x.r[4]), active: yes(x.r[5]), row: x.row })),
    tours: rowsOf(to, 7).map((x) => ({ id: String(x.r[0]), name: String(x.r[1]), from: dateStr(x.r[2]), to: dateStr(x.r[3]), metric: String(x.r[4]), prize: String(x.r[5]), active: yes(x.r[6]) })),
    ach: rowsOf(ac, 5).map((x) => ({ id: String(x.r[0]), name: String(x.r[1]), desc: String(x.r[2]), type: String(x.r[3]), thr: num(x.r[4]) })),
    promos: rowsOf(pr, 11).map((x) => ({ id: String(x.r[0]), name: String(x.r[1]), segment: String(x.r[2]).toLowerCase().trim(), text: String(x.r[3]), img: String(x.r[4]),
      btn: String(x.r[5]), go: String(x.r[6]).toLowerCase().trim(), from: dateStr(x.r[7]), to: dateStr(x.r[8]), status: String(x.r[9]).toLowerCase().trim(), sent: num(x.r[10]), row: x.row }))
  };
}
let MEM = { c: null, t: 0 };
export async function refreshConfig(env) {
  const c = await loadConfigFromSheets(env);
  await kvSet(env, 'config', JSON.stringify(c));
  MEM = { c, t: Date.now() };
  return c;
}
// В запросах игроков настройки берутся из базы (быстро); из таблицы их обновляет cron раз в минуту.
export async function getConfig(env) {
  if (MEM.c && Date.now() - MEM.t < 20000) return MEM.c;
  const v = await kvGet(env, 'config');
  if (v) { MEM = { c: JSON.parse(v), t: Date.now() }; return MEM.c; }
  return refreshConfig(env);
}

// ---------- создание недостающих листов ----------
const HDR = {
  [SHEETS.PLAYERS]: ['ID', 'Ник', 'Имя', 'Основной', 'Демо', 'Создан', 'Последняя игра', 'Последнее пополнение', 'Игр', 'Оборот', 'Неделя', 'Выигрыш недели', 'Достижения', 'Заблокировал бота', 'Отписан', 'Последняя акция', 'Демо-пополнения'],
  [SHEETS.JOURNAL]: ['Время', 'ID', 'Имя', 'Счёт', 'Тип', 'Сумма', 'Баланс после', 'Комментарий'],
  [SHEETS.SETTINGS]: ['Ключ', 'Значение', 'Описание'],
  [SHEETS.STATS]: ['Игра', 'Счёт', 'Раундов', 'Ставки', 'Выплаты', 'Возврат (RTP)'],
  [SHEETS.CONTACTS]: ['Имя', 'Telegram', 'Описание', 'Картинка (URL)', 'Активен'],
[SHEETS.SLOTS]: [
  'Символ',
  'Картинка (URL)',
  'Множитель за 3',
  'Вес выпадения',
  'Встроенный значок',
  'Множитель за 4',
  'Множитель за 5',
  'Тип (normal/wild/scatter)',
  'wildMult'
],
  [SHEETS.WHEEL]: ['Подпись сектора', 'Множитель', 'Вес (шанс)', 'Цвет (#hex)'],
  [SHEETS.SCRATCH]: ['Множитель приза', 'Шанс, %'],
  [SHEETS.SHOP]: ['ID', 'Название приза', 'Цена (фишки)', 'Картинка (URL)', 'Остаток (пусто = без лимита)', 'Активен'],
  [SHEETS.ORDERS]: ['№', 'Время', 'ID игрока', 'Имя', 'Тип', 'Детали', 'Статус'],
  [SHEETS.TOURS]: ['ID', 'Название', 'Старт (дата)', 'Конец (дата)', 'Метрика (выигрыш/оборот)', 'Приз (текст)', 'Активен'],
  [SHEETS.TSCORES]: ['Ключ', 'ID турнира', 'ID игрока', 'Имя', 'Очки'],
  [SHEETS.ACH]: ['ID', 'Название', 'Описание', 'Тип (games/wagered/bigwin)', 'Порог'],
  [SHEETS.PROMO]: ['ID', 'Название', 'Сегмент', 'Текст ({имя}, {баланс}, {демо}; можно <b>жирный</b>)', 'Картинка (URL)', 'Кнопка (текст)', 'Куда ведёт кнопка', 'С даты', 'По дату', 'Статус', 'Отправлено'],
  [SHEETS.PROMOLOG]: ['Ключ', 'Время', 'ID акции', 'ID игрока'],
  [SHEETS.IMAGES]: ['Ключ', 'Ссылка (URL)', 'Где используется']
};
const ROWS = {
  [SHEETS.SETTINGS]: DEFAULT_SETTINGS,
  [SHEETS.IMAGES]: IMAGES.map((r) => [r[0], '', r[2]]),
  [SHEETS.SLOTS]: [['Семёрка', '', 50, 0.30, 'seven'], ['Бриллиант', '', 20, 0.80, 'diamond'], ['Звезда', '', 10, 1.60, 'star'], ['BAR', '', 5, 3.20, 'bar'], ['Кольцо', '', 2, 8.10, 'ring'], ['Лимон', '', 1, 15.30, 'lemon']],
  [SHEETS.WHEEL]: [['x0', 0, 31.8, '#3A4180'], ['x0.5', 0.5, 21.5, '#4A5299'], ['x1', 1, 18, '#2B7A5E'], ['x1.5', 1.5, 12, '#6B4BF0'], ['x2', 2, 9.7, '#B7791F'], ['x3', 3, 4.5, '#C0443F'], ['x5', 5, 2, '#B83280'], ['x10', 10, 0.5, '#F6BE42']],
  [SHEETS.SCRATCH]: [[1, 14], [2, 9], [3, 3], [5, 4], [10, 1.5], [50, 0.25], [100, 0.06]],
  [SHEETS.CONTACTS]: [['Админ 1', '@your_username', 'Пополнение, вопросы', '', 'нет']]
};
export async function ensureSheets(env) {
  const have = new Set(await sheetTitles(env));
  const need = Object.keys(HDR).filter((n) => !have.has(n));
  if (!need.length) return [];
  await gfetch(env, ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: need.map((n) => ({ addSheet: { properties: { title: n } } })) }) });
  for (const n of need) await sheetWrite(env, q(n, 'A1'), [HDR[n], ...(ROWS[n] || [])]);
  return need;
}
