// Проверка подписи Telegram (initData). Без неё подделать ID игрока нельзя.
const enc = new TextEncoder();
async function hmac(keyBytes, msg) {
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

// secret = HMAC(ключ 'WebAppData', сообщение BOT_TOKEN); подпись = HMAC(ключ secret, строка dcs)
export async function signDcs(dcs, botToken) {
  const secret = await hmac(enc.encode('WebAppData'), botToken);
  return hex(await hmac(secret, dcs));
}

export async function verifyInitData(env, initData) {
  if (!initData) throw new Error('Нет данных авторизации');
  if (!env.BOT_TOKEN) throw new Error('На сервере не задан BOT_TOKEN');
  const sp = new URLSearchParams(String(initData));
  const hash = sp.get('hash');
  sp.delete('hash');
  const dcs = [...sp.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, v]) => k + '=' + v).join('\n');
  const sig = await signDcs(dcs, env.BOT_TOKEN);
  if (!hash || sig !== hash) throw new Error('Ошибка авторизации. Откройте игру через бота.');
  if (Date.now() / 1000 - Number(sp.get('auth_date')) > 86400 * 2) throw new Error('Сессия устарела. Откройте игру заново.');
  return JSON.parse(sp.get('user'));
}
