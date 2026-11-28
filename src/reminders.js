// 定時提醒：Cloudflare 每 30 分鐘叫一次，這裡判斷現在要不要提醒。

import { push, text, btn } from './line.js';
import { localNow, hm, mealTimes, postMealMinutes, addDays } from './time.js';
import { MED_PLAN } from './plan.js';
import { T, MEALS, MEAL_LABEL } from './texts.js';
import { weekSummary } from './summary.js';
import { MAIN_BUTTONS } from './bot.js';

/** 回傳現在這個 30 分鐘時段內該發的提醒（不查資料庫，方便測試） */
export function dueReminders(env, now) {
  const start = Math.floor(now.minutes / 30) * 30;
  const due = (t) => t >= start && t < start + 30;
  const out = [];
  const meals = mealTimes(env);
  const post = postMealMinutes(env);

  if (due(hm(env.WAKE_TIME, 7 * 60) + 60)) out.push({ key: 'fasting' });
  for (const m of MEALS) if (due(meals[m] + post + 30)) out.push({ key: m, meal: m });
  if (now.dow === Number(env.SUMMARY_DOW ?? 0) && due(hm(env.SUMMARY_TIME, 20 * 60))) out.push({ key: 'week' });
  return out;
}

export async function runReminders(env, db, nowMs = Date.now()) {
  const now = localNow(env, nowMs);
  const due = dueReminders(env, now);
  if (!due.length) return [];

  const sent = [];
  const users = await db.reminderUsers();
  for (const { user_id: userId } of users) {
    const today = await db.range(userId, now.date, now.date);
    for (const r of due) {
      const msg = await buildReminder(env, db, userId, now, r, today);
      if (!msg) continue;
      if (!(await db.markReminder(userId, now.date, r.key))) continue; // 已經提醒過
      await push(env, userId, msg);
      sent.push({ userId, key: r.key });
    }
  }
  if (now.dow === 1) await db.pruneReminders(addDays(now.date, -14));
  return sent;
}

async function buildReminder(env, db, userId, now, r, today) {
  if (r.key === 'fasting') {
    if (today.glucose.some((g) => g.slot === 'fasting')) return null;
    return text(T.remindFasting, [btn('記空腹血糖', 'a=slot&s=fasting')]);
  }
  if (r.key === 'week') {
    return text(await weekSummary({ env, db, userId, now }), MAIN_BUTTONS());
  }
  const m = r.meal;
  const missing = [];
  const buttons = [];
  if (!today.meals.some((x) => x.meal === m)) {
    missing.push(T.missingFood);
    buttons.push(btn(`記${MEAL_LABEL[m]}`, `a=meal&m=${m}`));
  }
  if (MED_PLAN[m]?.length && !today.meds.some((x) => x.meal === m)) {
    missing.push(T.missingMeds);
    buttons.push(btn('記吃藥', `a=medm&m=${m}`));
  }
  if (!today.glucose.some((x) => x.slot === m)) {
    missing.push(T.missingGlucose);
    buttons.push(btn('記飯後血糖', `a=slot&s=${m}`));
  }
  if (!missing.length) return null;
  return text(T.remindMeal(m, missing), buttons);
}
