// 時間工具：所有日期都用「當地日期」(YYYY-MM-DD)，避免跨日問題。

export function offsetHours(env) {
  const n = Number(env.TZ_OFFSET_HOURS ?? 8);
  return Number.isFinite(n) ? n : 8;
}

/** 回傳當地時間資訊 */
export function localNow(env, nowMs = Date.now()) {
  const d = new Date(nowMs + offsetHours(env) * 3600_000);
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

/** "07:30" -> 450 */
export function hm(str, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str ?? '').trim());
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-11-28" -> "11/28" */
export function shortDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export function mealTimes(env) {
  return {
    breakfast: hm(env.BREAKFAST_TIME, 7 * 60 + 30),
    lunch: hm(env.LUNCH_TIME, 12 * 60),
    dinner: hm(env.DINNER_TIME, 18 * 60 + 30),
  };
}

export function postMealMinutes(env) {
  const n = Number(env.POST_MEAL_MINUTES ?? 120);
  return Number.isFinite(n) && n > 0 ? n : 120;
}
