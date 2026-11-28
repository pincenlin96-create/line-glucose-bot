// 「今天的紀錄」（照紙本紀錄表的樣子）與「這週整理」

import { addDays, shortDate, offsetHours } from './time.js';
import { MED_PLAN } from './plan.js';
import {
  MEALS, MEAL_SHORT, MEAL_LABEL, PORTION_SHORT, EXERCISE_LABEL, WEEKDAY, DISCLAIMER,
} from './texts.js';

const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

function localHM(env, ms) {
  const d = new Date(ms + offsetHours(env) * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function weekday(dateStr) {
  return WEEKDAY[new Date(dateStr + 'T00:00:00Z').getUTCDay()];
}

function exerciseText(r) {
  if (r.kind === 'other') return r.note || EXERCISE_LABEL.other;
  if (r.kind === 'walk') return `走路${r.minutes ? ' ' + r.minutes + ' 分' : ''}`;
  return EXERCISE_LABEL[r.kind];
}

const last = (rows, pred) => rows.filter(pred).pop();

/** 今天（或指定日期）的紀錄，排版像紙本紀錄表 */
export async function todayView(ctx, date = ctx.now.date) {
  const { env, db, userId } = ctx;
  const d = await db.range(userId, date, date);
  const lines = [`📋 ${shortDate(date)}（${weekday(date)}）的紀錄`];

  const fasting = last(d.glucose, (r) => r.slot === 'fasting');
  const water = d.notes.filter((r) => r.kind === 'water').reduce((s, r) => s + Number(r.value), 0);
  const weight = last(d.notes, (r) => r.kind === 'weight');
  lines.push(`空腹血糖：${fasting ? fasting.value : '—'}`);
  lines.push(`喝水：${water ? water + ' cc' : '—'}　體重：${weight ? weight.value + ' 公斤' : '—'}`);

  for (const m of MEALS) {
    const meal = d.meals.filter((r) => r.meal === m);
    const meds = d.meds.filter((r) => r.meal === m);
    const g = last(d.glucose, (r) => r.slot === m);
    const ex = d.exercise.filter((r) => r.meal === m);
    lines.push('');
    if (!meal.length && !meds.length && !g && !ex.length) {
      lines.push(`【${MEAL_SHORT[m]}】還沒記`);
      continue;
    }
    lines.push(`【${MEAL_SHORT[m]}】${meal.length ? localHM(env, meal[0].created_at) : ''}`);
    lines.push(` 吃：${meal.length ? meal.map((r) => `${r.description}（${PORTION_SHORT[r.portion]}）`).join('、') : '—'}`);
    const taken = meds.filter((r) => r.count > 0);
    lines.push(` 藥：${taken.length ? taken.map((r) => `${r.name}${r.count}`).join('、') : meds.length ? '沒吃' : '—'}`);
    lines.push(` 飯後血糖：${g ? g.value : '—'}`);
    lines.push(` 運動：${ex.length ? ex.map(exerciseText).join('、') : '—'}`);
  }

  const notes = d.notes.filter((r) => r.kind === 'note');
  if (notes.length) {
    lines.push('');
    lines.push(`📝 備註：${notes.map((r) => r.value).join('；')}`);
  }
  return lines.join('\n');
}

/** 計算整理需要的數字（拆出來方便測試） */
export function analyze(d) {
  const mealOf = (date, meal) => last(d.meals, (r) => r.date === date && r.meal === meal);
  const exOf = (date, meal) => d.exercise.filter((r) => r.date === date && r.meal === meal);

  const fasting = d.glucose.filter((r) => r.slot === 'fasting').map((r) => r.value);
  const post = d.glucose.filter((r) => r.slot !== 'fasting');

  const byMeal = {};
  for (const m of MEALS) byMeal[m] = post.filter((r) => r.slot === m).map((r) => r.value);

  const byPortion = { small: [], normal: [], large: [] };
  const byExercise = { yes: [], no: [] };
  for (const r of post) {
    const meal = mealOf(r.date, r.slot);
    if (meal && byPortion[meal.portion]) byPortion[meal.portion].push(r.value);
    const ex = exOf(r.date, r.slot);
    if (ex.some((e) => e.kind !== 'none')) byExercise.yes.push(r.value);
    else if (ex.length) byExercise.no.push(r.value);
  }

  let highest = null;
  for (const r of post) if (!highest || r.value > highest.value) highest = r;
  const highestMeal = highest ? mealOf(highest.date, highest.slot) : null;

  return { fasting, byMeal, byPortion, byExercise, highest, highestMeal };
}

/** 一週整理（到 endDate 為止的 7 天） */
export async function weekSummary(ctx, endDate = ctx.now.date) {
  const { db, userId } = ctx;
  const from = addDays(endDate, -6);
  const d = await db.range(userId, from, endDate);
  const prev = await db.range(userId, addDays(endDate, -13), addDays(endDate, -7));
  const a = analyze(d);
  const pa = analyze(prev);

  const lines = [`📊 這週整理（${shortDate(from)}～${shortDate(endDate)}）`];
  if (!d.glucose.length && !d.meals.length) {
    lines.push('', '這週還沒有紀錄喔，量完血糖直接打數字給我就可以 😊', '', DISCLAIMER);
    return lines.join('\n');
  }

  // 空腹
  lines.push('');
  const fAvg = avg(a.fasting);
  const pfAvg = avg(pa.fasting);
  let fLine = `🩸 空腹血糖：${fAvg != null ? `平均 ${fAvg}（${a.fasting.length} 次）` : '沒有紀錄'}`;
  if (fAvg != null && pfAvg != null) {
    const diff = fAvg - pfAvg;
    fLine += diff === 0 ? '，跟上週一樣' : `，比上週${diff < 0 ? '低' : '高'} ${Math.abs(diff)}`;
  }
  lines.push(fLine);

  // 飯後
  const mealLines = MEALS.filter((m) => a.byMeal[m].length).map((m) => `　${MEAL_LABEL[m]} ${avg(a.byMeal[m])}（${a.byMeal[m].length} 次）`);
  if (mealLines.length) lines.push('🩸 飯後血糖平均：', ...mealLines);

  // 份量
  const pLines = ['small', 'normal', 'large']
    .filter((k) => a.byPortion[k].length)
    .map((k) => `　${{ small: '吃得少', normal: '正常份量', large: '吃得多' }[k]} ${avg(a.byPortion[k])}（${a.byPortion[k].length} 次）`);
  if (pLines.length) lines.push('', '🍚 份量和飯後血糖：', ...pLines);

  // 運動
  if (a.byExercise.yes.length || a.byExercise.no.length) {
    const y = a.byExercise.yes, n = a.byExercise.no;
    lines.push(`🚶 飯後有運動 ${y.length ? avg(y) + `（${y.length} 次）` : '—'}／沒運動 ${n.length ? avg(n) + `（${n.length} 次）` : '—'}`);
  }

  // 最高
  if (a.highest) {
    lines.push('', `⬆️ 這週最高：${shortDate(a.highest.date)} ${MEAL_LABEL[a.highest.slot]}飯後 ${a.highest.value}`);
    if (a.highestMeal) lines.push(`　吃了：${a.highestMeal.description}（${PORTION_SHORT[a.highestMeal.portion]}）`);
  }

  // 吃藥：照用藥表算應吃次數
  const planned = {};
  for (const m of MEALS) for (const med of MED_PLAN[m]) planned[med.name] = (planned[med.name] || 0) + 7;
  const taken = {};
  for (const r of d.meds) if (r.count > 0) taken[r.name] = (taken[r.name] || 0) + 1;
  const medLine = Object.keys(planned).map((n) => `${n} ${taken[n] || 0}/${planned[n]}`).join('、');
  lines.push('', `💊 吃藥次數：${medLine}`);

  // 體重
  const w = d.notes.filter((r) => r.kind === 'weight');
  const pw = prev.notes.filter((r) => r.kind === 'weight');
  if (w.length) {
    let wl = `⚖️ 體重：${w[w.length - 1].value} 公斤`;
    if (pw.length) wl += `（上週 ${pw[pw.length - 1].value}）`;
    lines.push(wl);
  }

  // 小觀察
  lines.push('', '💡 ' + insight(a));
  lines.push('', DISCLAIMER);
  return lines.join('\n');
}

export function insight(a) {
  const cands = [];
  const L = a.byPortion.large, N = a.byPortion.normal, S = a.byPortion.small;
  if (L.length >= 2 && N.length >= 2) cands.push({ diff: avg(L) - avg(N), say: (d) => `吃得多的那幾餐，飯後血糖比正常份量${d > 0 ? '高' : '低'}約 ${Math.abs(d)}。` });
  if (S.length >= 2 && N.length >= 2) cands.push({ diff: avg(N) - avg(S), say: (d) => `吃得少的那幾餐，飯後血糖比正常份量${d > 0 ? '低' : '高'}約 ${Math.abs(d)}。` });
  const Y = a.byExercise.yes, No = a.byExercise.no;
  if (Y.length >= 2 && No.length >= 2) cands.push({ diff: avg(No) - avg(Y), say: (d) => `飯後有運動的時候，血糖比沒運動${d > 0 ? '低' : '高'}約 ${Math.abs(d)}。` });
  const best = cands.filter((c) => Math.abs(c.diff) >= 10).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff))[0];
  if (best) return '小觀察：' + best.say(best.diff);
  return '再多記幾天，就能看出吃的份量、運動跟血糖的關係喔。';
}
