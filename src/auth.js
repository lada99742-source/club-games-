
// Проверка подписи Telegram Mini App (initData)

const enc = new TextEncoder();

async function hmac(keyBytes, msg) {
  const k = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  return new Uint8Array(
    await crypto.subtle.sign('HMAC', k, enc.encode(msg))
  );
}

const hex = (u8) =>
  [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

// Правильная проверка подписи Telegram
export async function signDcs(dcs, botToken) {
  // ВАЖНО: ключ — BOT_TOKEN, сообщение — WebAppData
  const secret = await hmac(enc.encode(botToken), 'WebAppData');

  return hex(await hmac(secret, dcs));
}

export async function verifyInitData(env, initData) {
  if (!initData) {
    throw new Error('Нет данных авторизации');
  }

  if (!env.BOT_TOKEN) {
    throw new Error('На сервере не задан BOT_TOKEN');
  }

  const sp = new URLSearchParams(String(initData));
  const hash = sp.get('hash');

  if (!hash) {
    throw new Error('В данных Telegram отсутствует подпись');
  }

  sp.delete('hash');

  const dcs = [...sp.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => k + '=' + v)
    .join('\n');

  const sig = await signDcs(dcs, env.BOT_TOKEN);

  if (sig !== hash.toLowerCase()) {
    throw new Error('Ошибка авторизации. Откройте игру через бота.');
  }

  const authDate = Number(sp.get('auth_date'));

  if (!Number.isFinite(authDate)) {
    throw new Error('Некорректная дата авторизации');
  }

  if (Date.now() / 1000 - authDate > 86400 * 2) {
    throw new Error('Сессия устарела. Откройте игру заново.');
  }

  const user = sp.get('user');

  if (!user) {
    throw new Error('Не найден пользователь Telegram');
  }

  return JSON.parse(user);
}
