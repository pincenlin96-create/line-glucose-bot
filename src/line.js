// LINE Messaging API 的小工具

const enc = new TextEncoder();

export async function verifySignature(secret, body, signature) {
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

function apiBase(env) {
  return env.LINE_API_BASE || 'https://api.line.me';
}
function dataBase(env) {
  return env.LINE_DATA_API_BASE || env.LINE_API_BASE || 'https://api-data.line.me';
}

export async function lineFetch(env, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`, ...(init.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error(`LINE API ${res.status} ${url}: ${text}`);
  }
  return res;
}

function postJson(env, path, payload) {
  return lineFetch(env, apiBase(env) + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function reply(env, replyToken, messages) {
  return postJson(env, '/v2/bot/message/reply', { replyToken, messages: [].concat(messages) });
}

export function push(env, to, messages) {
  return postJson(env, '/v2/bot/message/push', { to, messages: [].concat(messages) });
}

export async function getProfile(env, userId) {
  const res = await lineFetch(env, `${apiBase(env)}/v2/bot/profile/${encodeURIComponent(userId)}`);
  return res.ok ? res.json() : null;
}

/** 建立圖文選單、上傳圖片、設成預設 */
export async function installRichMenu(env, menu, pngBytes) {
  const res = await postJson(env, '/v2/bot/richmenu', menu);
  if (!res.ok) return null;
  const { richMenuId } = await res.json();
  const up = await lineFetch(env, `${dataBase(env)}/v2/bot/richmenu/${richMenuId}/content`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: pngBytes,
  });
  if (!up.ok) return null;
  const def = await postJson(env, `/v2/bot/user/all/richmenu/${richMenuId}`, {});
  return def.ok ? richMenuId : null;
}

// ---- 訊息組裝 ----

/** 按鈕：label 顯示在按鈕上，按下後聊天室會出現 displayText，程式收到 data */
export function btn(label, data, displayText = label) {
  return { type: 'action', action: { type: 'postback', label: label.slice(0, 20), data, displayText } };
}

export function text(t, buttons) {
  const msg = { type: 'text', text: t.slice(0, 5000) };
  if (buttons && buttons.length) msg.quickReply = { items: buttons.slice(0, 13) };
  return msg;
}
