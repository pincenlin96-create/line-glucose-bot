// Cloudflare Worker 入口：LINE webhook + 定時提醒

import { verifySignature } from './line.js';
import { ensureSchema, makeDb } from './db.js';
import { handleEvent } from './bot.js';
import { runReminders } from './reminders.js';
import { ensureRichMenu } from './richmenu.js';

async function getDb(env) {
  await ensureSchema(env.DB);
  return makeDb(env.DB);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') {
      return new Response('血糖小幫手運作中 ✅');
    }
    if (request.method !== 'POST' || url.pathname !== '/webhook') {
      return new Response('Not found', { status: 404 });
    }

    const body = await request.text();
    const ok = await verifySignature(env.LINE_CHANNEL_SECRET, body, request.headers.get('x-line-signature'));
    if (!ok) return new Response('Bad signature', { status: 401 });

    const db = await getDb(env);
    const { events = [] } = JSON.parse(body);
    for (const ev of events) {
      try {
        await handleEvent(env, db, ev);
      } catch (err) {
        console.error('event failed', err?.stack || err);
      }
    }
    ctx.waitUntil(ensureRichMenu(env, db).catch((e) => console.error('richmenu', e)));
    return new Response('OK');
  },

  async scheduled(event, env, ctx) {
    const db = await getDb(env);
    await ensureRichMenu(env, db).catch((e) => console.error('richmenu', e));
    const sent = await runReminders(env, db, event.scheduledTime);
    if (sent.length) console.log('reminders sent', JSON.stringify(sent));
  },
};
