import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './fake-d1.js';
import { ensureSchema, makeDb } from '../src/db.js';
import { handleEvent, parseGlucose, guessSlot } from '../src/bot.js';
import { runReminders, dueReminders } from '../src/reminders.js';
import { todayView, weekSummary } from '../src/summary.js';
import { localNow } from '../src/time.js';
import { verifySignature } from '../src/line.js';

const env = {
  TZ_OFFSET_HOURS: '8', WAKE_TIME: '07:00', BREAKFAST_TIME: '08:30', LUNCH_TIME: '12:30', DINNER_TIME: '19:00',
  POST_MEAL_MINUTES: '60', SUMMARY_DOW: '0', SUMMARY_TIME: '20:00',
  LINE_CHANNEL_ACCESS_TOKEN: 'tok', LINE_API_BASE: 'https://line.test',
};
const U = 'Udad';
// 台灣時間 → 毫秒
const tw = (s) => Date.parse(s + '+08:00');

let calls, db, fakeNow = Date.now();
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), body: init?.body ? (typeof init.body === 'string' ? JSON.parse(init.body) : '<bin>') : null });
  if (String(url).includes('/profile/')) return new Response(JSON.stringify({ displayName: '阿爸' }));
  return new Response('{}');
};

beforeEach(async () => {
  calls = [];
  const d1 = fakeD1();
  await ensureSchema(d1);
  db = makeDb(d1, () => fakeNow);
});

// 小工具：送一則訊息 / 按一個按鈕，回傳機器人回覆的第一則訊息
async function say(textMsg, at) {
  calls = [];
  fakeNow = tw(at);
  await handleEvent(env, db, { type: 'message', timestamp: tw(at), replyToken: 'r', source: { type: 'user', userId: U }, message: { type: 'text', text: textMsg } });
  return calls.find((c) => c.url.endsWith('/reply')).body.messages[0];
}
async function tap(data, at) {
  calls = [];
  fakeNow = tw(at);
  await handleEvent(env, db, { type: 'postback', timestamp: tw(at), replyToken: 'r', source: { type: 'user', userId: U }, postback: { data } });
  return calls.find((c) => c.url.endsWith('/reply')).body.messages[0];
}
const labels = (m) => (m.quickReply?.items || []).map((i) => i.action.label);
const dataOf = (m, label) => m.quickReply.items.find((i) => i.action.label === label).action.data;

test('parseGlucose', () => {
  assert.deepEqual(parseGlucose('135'), { slot: null, value: 135 });
  assert.deepEqual(parseGlucose('早餐後 156'), { slot: 'breakfast', value: 156 });
  assert.deepEqual(parseGlucose('空腹118'), { slot: 'fasting', value: 118 });
  assert.deepEqual(parseGlucose('晚饭后血糖是180'), { slot: 'dinner', value: 180 });
  assert.deepEqual(parseGlucose('１２０'), { slot: null, value: 120 });
  assert.equal(parseGlucose('晚餐吃了150克牛排'), null);
  assert.equal(parseGlucose('稀飯兩碗'), null);
});

test('guessSlot by time', () => {
  const m = (h, mm = 0) => h * 60 + mm;
  assert.equal(guessSlot(env, m(7, 10), new Set()), 'fasting');
  assert.equal(guessSlot(env, m(9, 40), new Set(['fasting'])), 'breakfast');
  assert.equal(guessSlot(env, m(13, 40), new Set(['fasting', 'breakfast'])), 'lunch');
  assert.equal(guessSlot(env, m(20, 10), new Set(['fasting', 'breakfast', 'lunch'])), 'dinner');
  assert.equal(guessSlot(env, m(13, 40), new Set(['fasting'])), 'lunch'); // 早餐後沒記，現在比較可能是午餐後
});

test('follow → welcome', async () => {
  await handleEvent(env, db, { type: 'follow', timestamp: tw('2026-11-30T07:00:00'), replyToken: 'r', source: { type: 'user', userId: U } });
  const r = calls.find((c) => c.url.endsWith('/reply')).body.messages[0];
  assert.match(r.text, /阿爸，您好/);
});

test('一整天的流程', async () => {
  const day = '2026-11-29'; // 星期日
  let r = await say('118', `${day}T07:15:00`);
  assert.match(r.text, /空腹血糖 118/);
  assert.ok(labels(r).includes('改時段'));

  r = await tap('a=menu&w=meal', `${day}T09:00:00`);
  assert.equal(labels(r)[0], '早餐'); // 猜早餐放第一
  r = await tap('a=meal&m=breakfast', `${day}T09:00:00`);
  assert.match(r.text, /早餐吃了什麼/);
  r = await say('稀飯一碗、荷包蛋', `${day}T09:01:00`);
  assert.match(r.text, /份量/);
  r = await tap('a=por&p=normal', `${day}T09:01:00`);
  assert.match(r.text, /已記錄早餐：稀飯一碗、荷包蛋（正常）/);
  assert.match(r.text, /早餐的藥吃了嗎/);
  assert.ok(!labels(r).includes('跟上次一樣')); // 第一次沒有上次
  r = await tap('a=medseq&m=breakfast', `${day}T09:02:00`);
  assert.match(r.text, /（1\/6）瑪爾胰吃了幾顆/);
  r = await tap('a=mc&n=1', `${day}T09:02:00`);
  r = await tap('a=mc&n=0.5', `${day}T09:02:00`); // 抑醣錠 半顆
  r = await say('2', `${day}T09:02:00`);          // 糖順平 打字 2
  r = await tap('a=mc&n=1', `${day}T09:02:00`);
  r = await tap('a=mc&n=1', `${day}T09:02:00`);
  r = await tap('a=mc&n=0', `${day}T09:02:00`);   // 胃藥 沒吃
  assert.match(r.text, /已記錄早餐的藥：瑪爾胰1、抑醣錠½、糖順平2、愛妥蜜1、立普妥1$/);

  r = await say('165', `${day}T10:00:00`);
  assert.match(r.text, /早餐飯後血糖 165/);
  assert.match(r.text, /這餐吃了：稀飯一碗、荷包蛋/);
  assert.match(r.text, /飯後有運動嗎/);
  r = await tap('a=ex&m=breakfast&k=walk', `${day}T10:00:00`);
  r = await say('20', `${day}T10:00:30`);
  assert.match(r.text, /走路 20 分鐘/);

  // 午餐：直接打字描述
  r = await say('牛肉麵', `${day}T13:00:00`);
  assert.match(r.text, /要記成什麼/);
  r = await tap('a=meal&m=lunch', `${day}T13:00:00`);
  r = await tap('a=por&p=large', `${day}T13:00:00`);
  r = await tap('a=medseq&m=lunch', `${day}T13:00:00`);
  r = await tap('a=mc&n=1', `${day}T13:00:00`);
  r = await say('午餐後 210', `${day}T14:00:00`);
  r = await tap('a=ex&m=lunch&k=none', `${day}T14:00:00`);

  // 其他
  r = await tap('a=water&n=1500', `${day}T15:00:00`);
  r = await tap('a=oth&w=weight', `${day}T15:00:00`);
  r = await say('68.5', `${day}T15:00:00`);
  assert.match(r.text, /68.5 公斤/);
  r = await tap('a=oth&w=note', `${day}T15:00:00`);
  r = await say('下午吃了一個麵包', `${day}T15:01:00`);

  // 刪除剛剛那筆，再補回
  r = await say('999', `${day}T15:02:00`);
  assert.match(r.text, /不太對/);

  const view = await todayView({ env, db, userId: U, now: localNow(env, tw(`${day}T21:00:00`)) });
  console.log(view);
  assert.match(view, /空腹血糖：118/);
  assert.match(view, /【早】09:01/);
  assert.match(view, /運動：走路 20 分/);
  assert.match(view, /【晚】還沒記/);
  assert.match(view, /備註：下午吃了一個麵包/);

  // 提醒：晚餐 19:00 + 60 + 30 = 20:30
  calls = [];
  const sent = await runReminders(env, db, tw(`${day}T20:30:00`));
  assert.deepEqual(sent.map((s) => s.key), ['dinner']);
  assert.match(calls[0].body.messages[0].text, /晚餐的吃什麼、吃藥、飯後血糖還沒記/);
  // 同一時段不重複提醒
  assert.equal((await runReminders(env, db, tw(`${day}T20:45:00`))).length, 0);
  // 午餐都記了，不提醒
  assert.equal((await runReminders(env, db, tw(`${day}T14:00:00`))).length, 0);
});

test('跟上次一樣', async () => {
  let r = await tap('a=medseq&m=dinner', '2026-11-29T19:30:00');
  r = await tap('a=mc&n=2', '2026-11-29T19:30:00');
  r = await tap('a=mc&n=1.5', '2026-11-29T19:30:00');
  r = await tap('a=menu&w=med', '2026-11-30T19:30:00');
  r = await tap('a=medm&m=dinner', '2026-11-30T19:30:00');
  assert.match(r.text, /上次：抑醣錠2、愛妥蜜1½/);
  r = await tap('a=medlast&m=dinner', '2026-11-30T19:30:00');
  assert.match(r.text, /已記錄晚餐的藥：抑醣錠2、愛妥蜜1½/);
});

test('undo 與 改時段', async () => {
  let r = await say('150', '2026-11-30T10:00:00');
  assert.match(r.text, /早餐飯後/);
  const fix = dataOf(r, '改時段');
  r = await tap(fix, '2026-11-30T10:00:10');
  r = await tap(dataOf(r, '空腹'), '2026-11-30T10:00:10');
  assert.match(r.text, /已改成：空腹血糖 150/);
  r = await say('140', '2026-11-30T10:01:00');
  r = await tap(dataOf(r, '刪除這筆'), '2026-11-30T10:01:10');
  const d = await db.range(U, '2026-11-30', '2026-11-30');
  assert.deepEqual(d.glucose.map((g) => [g.slot, g.value]), [['fasting', 150]]);
});

test('每週整理與小觀察', async () => {
  // 造 7 天資料：吃得多的那幾餐血糖比較高
  for (let i = 0; i < 7; i++) {
    const date = `2026-11-${String(23 + i).padStart(2, '0')}`;
    await db.addGlucose(U, date, 'fasting', 120 + i);
    const big = i % 2 === 0;
    await db.addMeal(U, date, 'lunch', big ? '炒飯' : '便當', big ? 'large' : 'normal');
    await db.addGlucose(U, date, 'lunch', big ? 200 : 160);
    await db.addMeds(U, date, 'lunch', [{ name: '抑醣錠', count: 1 }]);
  }
  const s = await weekSummary({ env, db, userId: U, now: localNow(env, tw('2026-11-29T20:00:00')) });
  console.log(s);
  assert.match(s, /空腹血糖：平均 123（7 次）/);
  assert.match(s, /吃得多 200（4 次）/);
  assert.match(s, /小觀察：吃得多的那幾餐，飯後血糖比正常份量高約 40/);
  assert.match(s, /抑醣錠 7\/21/);
  assert.match(s, /僅供自己觀察參考/);

  calls = [];
  await db.upsertUser(U, '阿爸');
  const sent = await runReminders(env, db, tw('2026-11-29T20:00:00'));
  assert.ok(sent.some((x) => x.key === 'week'));
});

test('dueReminders 時間', () => {
  const at = (s) => dueReminders(env, localNow(env, tw(s))).map((r) => r.key);
  assert.deepEqual(at('2026-11-30T08:00:00'), ['fasting']);
  assert.deepEqual(at('2026-11-30T10:00:00'), ['breakfast']);
  assert.deepEqual(at('2026-11-30T14:00:00'), ['lunch']);
  assert.deepEqual(at('2026-11-30T20:30:00'), ['dinner']);
  assert.deepEqual(at('2026-11-30T11:00:00'), []);
});

test('signature', async () => {
  const body = '{"events":[]}';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('sec'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))));
  assert.equal(await verifySignature('sec', body, sig), true);
  assert.equal(await verifySignature('sec', body + ' ', sig), false);
});
