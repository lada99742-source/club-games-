// Telegram Bot API.
import { adminIds } from './util.js';

export async function tg(env, method, payload) {
  try {
    const r = await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
    });
    return await r.json();
  } catch (e) { return { ok: false, description: String(e.message || e) }; }
}
export async function markBlocked(env, uid, blocked) {
  try { await env.DB.prepare('UPDATE players SET blocked=?, upd=? WHERE uid=?').bind(blocked ? 1 : 0, Date.now(), String(uid)).run(); } catch (e) { /* не критично */ }
}
export async function tgSend(env, chatId, text, markup) {
  const payload = { chat_id: String(chatId), text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (markup) payload.reply_markup = markup;
  const r = await tg(env, 'sendMessage', payload);
  if (!r.ok && r.error_code === 403) await markBlocked(env, chatId, true);
  return r;
}
export const notifyAdmins = (env, text) => Promise.all(adminIds(env).map((id) => tgSend(env, id, text, null)));
export function openAppKeyboard(env, text, go) {
  let url = env.WEBAPP_URL;
  if (!url) return null;
  if (go) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'go=' + encodeURIComponent(go);
  return { inline_keyboard: [[{ text, web_app: { url } }]] };
}
