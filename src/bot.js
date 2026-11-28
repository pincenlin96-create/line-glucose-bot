// 對話邏輯：收到 LINE 的訊息或按鈕，決定要記什麼、回什麼。

import { btn, text, reply, getProfile } from './line.js';
import { localNow, mealTimes, postMealMinutes } from './time.js';
import { MED_PLAN, fmtCount, medList } from './plan.js';
import { T, BTN, MEALS, SLOTS, MEAL_LABEL, SLOT_LABEL, EXERCISE_LABEL } from './texts.js';
import { todayView, weekSummary } from './summary.js';

// ---------- 小工具 ----------

const FULLWIDTH = /[０-９．]/g;
export function normalize(s) {
  return String(s ?? '')
    .replace(FULLWIDTH, (c) => (c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xfee0)))
    .trim();
}

function parseNumber(s) {
  const m = /^(\d+(?:\.\d+)?)\s*(?:cc|c\.c\.|ml|毫升|公斤|kg|分鐘|分钟|分)?$/i.exec(normalize(s));
  return m ? Number(m[1]) : null;
}

/** 解析「135」「早餐後 156」「空腹118」這類訊息，回傳 { slot|null, value } 或 null */
export function parseGlucose(input) {
  const s = normalize(input).replace(/\s+/g, '');
  if (s.length > 14) return null;
  const m = /^(.*?)(\d{2,3})(?:mg\/dl|mg)?(.*)$/i.exec(s);
  if (!m) return null;
  const words = (m[1] + m[3]).replace(/血糖|的|是|量|[:：,，。!！]/g, '');
  const KEYS = [
    ['fasting', /空腹|起床|早上起來|早上起来/],
    ['breakfast', /早餐後|早餐后|早飯後|早饭后|早餐|早飯|早饭|早上|早/],
    ['lunch', /午餐後|午餐后|午飯後|午饭后|午餐|午飯|午饭|中午|午/],
    ['dinner', /晚餐後|晚餐后|晚飯後|晚饭后|晚餐|晚飯|晚饭|晚上|晚/],
  ];
  let slot = null;
  let rest = words;
  for (const [k, re] of KEYS) {
    if (re.test(rest)) { slot = k; rest = rest.replace(re, ''); break; }
  }
  rest = rest.replace(/飯後|饭后|餐後|餐后|後|后/g, '');
  if (rest) return null; // 有其他文字（例如「晚餐吃了150克牛排」），就不當成血糖
  return { slot, value: Number(m[2]) };
}

function nearestMeal(env, minutes) {
  const t = mealTimes(env);
  let best = 'breakfast';
  for (const m of MEALS) if (Math.abs(minutes - t[m]) < Math.abs(minutes - t[best])) best = m;
  return best;
}

/** 爸爸只打數字時，猜是哪一個時段的血糖 */
export function guessSlot(env, minutes, loggedSlots) {
  const t = mealTimes(env);
  const post = postMealMinutes(env);
  if (!loggedSlots.has('fasting') && minutes < t.breakfast + 30) return 'fasting';
  const open = MEALS.filter((m) => !loggedSlots.has(m) && t[m] + post <= minutes + 60);
  if (open.length) return open[open.length - 1];
  let best = 'breakfast';
  for (const m of MEALS) if (Math.abs(minutes - t[m] - post) < Math.abs(minutes - t[best] - post)) best = m;
  return best;
}

const MAIN_BUTTONS = () => [
  btn(BTN.glucose, 'a=menu&w=glucose'),
  btn(BTN.meal, 'a=menu&w=meal'),
  btn(BTN.med, 'a=menu&w=med'),
  btn(BTN.exercise, 'a=menu&w=exercise'),
  btn(BTN.other, 'a=menu&w=other'),
  btn(BTN.record, 'a=menu&w=record'),
];

const mealButtons = (action, extra = '') =>
  MEALS.map((m) => btn(MEAL_LABEL[m], `a=${action}&m=${m}${extra}`));

const undoBtn = (table, ids) => btn(BTN.undo, `a=undo&t=${table}&ids=${[].concat(ids).join(',')}`);
const cancelBtn = () => btn(BTN.cancel, 'a=cancel');

const COUNT_CHOICES = [0, 0.5, 1, 1.5, 2, 3];

/** 問這一餐的藥：有上次紀錄就可以一鍵「跟上次一樣」 */
async function medsAsk(ctx, meal, prefix = '', extraButtons = []) {
  const last = await ctx.db.lastMeds(ctx.userId, meal, ctx.now.date);
  const buttons = [];
  if (last.length) buttons.push(btn(BTN.sameAsLast, `a=medlast&m=${meal}`));
  buttons.push(
    btn(BTN.oneByOne, `a=medseq&m=${meal}`),
    btn(BTN.noneTaken, `a=mednone&m=${meal}`),
    btn(BTN.otherMed, `a=medother&m=${meal}`),
    btn(BTN.later, 'a=cancel', BTN.later),
    ...extraButtons,
  );
  return text(prefix + T.medsAsk(meal, last.length ? medList(last) : ''), buttons);
}

function medCountMessage(state) {
  const plan = MED_PLAN[state.meal];
  const name = plan[state.i].name;
  return text(T.medsCount(name, state.i + 1, plan.length), [
    ...COUNT_CHOICES.map((n) => btn(n === 0 ? '沒吃' : `${fmtCount(n)} 顆`, `a=mc&n=${n}`)),
    cancelBtn(),
  ]);
}

/** 一顆一顆記：記下這一種藥的顆數，問下一種，全部問完就存檔 */
async function medCountStep(ctx, state, n) {
  const plan = MED_PLAN[state.meal];
  state.picks.push({ name: plan[state.i].name, count: n });
  state.i += 1;
  if (state.i < plan.length) {
    await ctx.db.setPending(ctx.userId, state);
    return [medCountMessage(state)];
  }
  await ctx.db.clearPending(ctx.userId);
  const items = state.picks.filter((x) => x.count > 0);
  if (!items.length) return noMeds(ctx, state.meal);
  const ids = await ctx.db.addMeds(ctx.userId, ctx.now.date, state.meal, items);
  return [text(T.medsSaved(state.meal, medList(items)), [undoBtn('meds', ids), ...MAIN_BUTTONS()])];
}

const exerciseButtons = (meal) => [
  btn(EXERCISE_LABEL.stretch12, `a=ex&m=${meal}&k=stretch12`),
  btn(EXERCISE_LABEL.walk, `a=ex&m=${meal}&k=walk`),
  btn(EXERCISE_LABEL.other, `a=ex&m=${meal}&k=other`),
  btn(EXERCISE_LABEL.none, `a=ex&m=${meal}&k=none`),
];

// ---------- 入口 ----------

export async function handleEvent(env, db, ev) {
  const userId = ev.source?.userId;
  if (!userId || ev.source.type !== 'user') return;

  if (ev.type === 'unfollow') return db.deactivateUser(userId);

  const ctx = { env, db, userId, now: localNow(env, ev.timestamp || Date.now()) };
  let messages;

  if (ev.type === 'follow') {
    const profile = await getProfile(env, userId);
    await db.upsertUser(userId, profile?.displayName);
    messages = [text(T.welcome(profile?.displayName), MAIN_BUTTONS())];
  } else if (ev.type === 'message') {
    await db.ensureUser(userId);
    messages =
      ev.message.type === 'text'
        ? await handleText(ctx, ev.message.text)
        : [text('請用文字或下面的按鈕記錄喔 👇', MAIN_BUTTONS())];
  } else if (ev.type === 'postback') {
    await db.ensureUser(userId);
    messages = await handlePostback(ctx, new URLSearchParams(ev.postback.data));
  }

  if (messages && messages.length && ev.replyToken) await reply(env, ev.replyToken, messages);
}

// ---------- 打字 ----------

export async function handleText(ctx, raw) {
  const { db, userId } = ctx;
  const t = normalize(raw);

  // 指令
  if (/^(開啟|开启|打開|打开)提醒$/.test(t)) { await db.setReminders(userId, true); return [text(T.remindOn)]; }
  if (/^(關閉|关闭|關掉|关掉|停止)提醒$/.test(t)) { await db.setReminders(userId, false); return [text(T.remindOff)]; }
  if (/^(選單|选单|說明|说明|幫助|帮助|menu|help|\?|？)$/i.test(t)) return [text(T.welcome(), MAIN_BUTTONS())];
  const typedMenu = {
    血糖: 'glucose', 量血糖: 'glucose', 吃飯: 'meal', 吃饭: 'meal', 吃藥: 'med', 吃药: 'med',
    運動: 'exercise', 运动: 'exercise', 其他: 'other', 看紀錄: 'record', 看纪录: 'record',
  };
  if (typedMenu[t]) { await db.clearPending(userId); return menu(ctx, typedMenu[t]); }
  if (/^(今天|今天的紀錄|今天的纪录)$/.test(t)) return [text(await todayView(ctx), MAIN_BUTTONS())];
  if (/^(這週|这周|這週怎樣|这周怎样|這週整理|这周整理)$/.test(t)) return [text(await weekSummary(ctx), MAIN_BUTTONS())];
  if (/^(取消|算了)$/.test(t)) { await db.clearPending(userId); return [text(T.cancelled, MAIN_BUTTONS())]; }

  const pending = await db.getPending(userId);
  if (pending) {
    const handled = await handlePendingText(ctx, pending, t);
    if (handled) return handled;
  }

  // 沒有在等什麼：先看是不是血糖數字
  const g = parseGlucose(t);
  if (g) {
    if (g.value < 20 || g.value > 600) return [text(T.outOfRange)];
    let slot = g.slot;
    const guessed = !slot;
    if (!slot) {
      const today = await db.range(userId, ctx.now.date, ctx.now.date);
      slot = guessSlot(ctx.env, ctx.now.minutes, new Set(today.glucose.map((r) => r.slot)));
    }
    await db.clearPending(userId);
    return saveGlucose(ctx, slot, g.value, guessed);
  }

  // 其他文字：大概是吃的東西或備註，問要記成什麼
  const desc = t.slice(0, 200);
  await db.setPending(userId, { kind: 'text_what', text: desc });
  return [text(T.textWhat(desc), [
    ...MEALS.map((m) => btn(`${MEAL_LABEL[m]}吃的`, `a=meal&m=${m}`)),
    btn(BTN.asNote, 'a=asnote'),
    cancelBtn(),
  ])];
}

async function handlePendingText(ctx, p, t) {
  const { db, userId, now } = ctx;
  switch (p.kind) {
    case 'g_value': {
      const n = parseNumber(t) ?? parseGlucose(t)?.value ?? null;
      if (n == null) return [text(T.notNumber, [cancelBtn()])];
      if (n < 20 || n > 600) return [text(T.outOfRange, [cancelBtn()])];
      await db.clearPending(userId);
      return saveGlucose(ctx, p.slot, Math.round(n), false);
    }
    case 'food': {
      const desc = t.slice(0, 200);
      await db.setPending(userId, { kind: 'portion', meal: p.meal, desc });
      return [askPortion(p.meal, desc)];
    }
    case 'portion': {
      const map = { 少: 'small', 吃得少: 'small', 正常: 'normal', 一樣: 'normal', 一样: 'normal', 平常: 'normal', 多: 'large', 吃得多: 'large' };
      if (map[t]) return savePortion(ctx, p, map[t]);
      return [askPortion(p.meal, p.desc)];
    }
    case 'med_other': {
      const m = /^(.+?)\s*(\d+(?:\.\d+)?)?\s*(?:顆|颗|粒|錠|片)?$/.exec(t);
      const name = (m?.[1] || t).trim().slice(0, 50);
      const count = m?.[2] ? Number(m[2]) : 1;
      await db.clearPending(userId);
      const ids = await db.addMeds(userId, now.date, p.meal, [{ name, count }]);
      return [text(T.medOtherSaved(name, count), [undoBtn('meds', ids), ...MAIN_BUTTONS()])];
    }
    case 'med_seq': {
      const n = parseNumber(t.replace(/半/, '0.5').replace(/顆|颗|粒/, ''));
      if (n == null || n > 20) return [medCountMessage(p)];
      return medCountStep(ctx, p, n);
    }
    case 'walk_min': {
      const n = parseNumber(t);
      if (n == null) return [text(T.askWalkMinutes, [...walkButtons(p.meal), cancelBtn()])];
      await db.clearPending(userId);
      return saveExercise(ctx, p.meal, 'walk', Math.round(n));
    }
    case 'ex_other': {
      await db.clearPending(userId);
      const mins = /(\d+)\s*分/.exec(t);
      return saveExercise(ctx, p.meal, 'other', mins ? Number(mins[1]) : null, t.slice(0, 100));
    }
    case 'water': {
      const n = parseNumber(t);
      if (n == null) return [text(T.askWater, [...waterButtons(), cancelBtn()])];
      await db.clearPending(userId);
      return saveNote(ctx, 'water', Math.round(n), T.waterSaved(Math.round(n)));
    }
    case 'weight': {
      const n = parseNumber(t);
      if (n == null || n < 20 || n > 300) return [text(T.askWeight, [cancelBtn()])];
      await db.clearPending(userId);
      return saveNote(ctx, 'weight', n, T.weightSaved(n));
    }
    case 'note': {
      await db.clearPending(userId);
      return saveNote(ctx, 'note', t.slice(0, 500), T.noteSaved);
    }
    default:
      return null; // 其他狀態（例如等按鈕）時打字，當成新的輸入
  }
}

// ---------- 按鈕 ----------

export async function handlePostback(ctx, p) {
  const { db, userId, now } = ctx;
  const a = p.get('a');
  const meal = MEALS.includes(p.get('m')) ? p.get('m') : null;
  const pending = await db.getPending(userId);

  switch (a) {
    case 'menu':
      await db.clearPending(userId);
      return menu(ctx, p.get('w'));

    case 'slot': {
      const slot = p.get('s');
      if (!SLOTS.includes(slot)) return [text(T.expired, MAIN_BUTTONS())];
      await db.setPending(userId, { kind: 'g_value', slot });
      return [text(T.askValue(slot), [cancelBtn()])];
    }

    case 'meal': {
      if (!meal) break;
      if (pending?.kind === 'text_what') {
        await db.setPending(userId, { kind: 'portion', meal, desc: pending.text });
        return [askPortion(meal, pending.text)];
      }
      await db.setPending(userId, { kind: 'food', meal });
      return [text(T.askFood(meal), [cancelBtn()])];
    }

    case 'por': {
      if (pending?.kind !== 'portion') return [text(T.expired, MAIN_BUTTONS())];
      return savePortion(ctx, pending, p.get('p'));
    }

    case 'medm':
      if (!meal) break;
      await db.clearPending(userId);
      return [await medsAsk(ctx, meal)];

    case 'medlast': {
      if (!meal) break;
      await db.clearPending(userId);
      const items = (await db.lastMeds(userId, meal, now.date)).map((r) => ({ name: r.name, count: r.count }));
      if (!items.length) return [await medsAsk(ctx, meal)];
      const ids = await db.addMeds(userId, now.date, meal, items);
      return [text(T.medsSaved(meal, medList(items)), [undoBtn('meds', ids), ...MAIN_BUTTONS()])];
    }

    case 'medseq': {
      if (!meal) break;
      const state = { kind: 'med_seq', meal, i: 0, picks: [] };
      await db.setPending(userId, state);
      return [medCountMessage(state)];
    }

    case 'mc': {
      if (pending?.kind !== 'med_seq') return [text(T.expired, MAIN_BUTTONS())];
      const n = Number(p.get('n'));
      if (!Number.isFinite(n) || n < 0) break;
      return medCountStep(ctx, pending, n);
    }

    case 'mednone':
      if (!meal) break;
      await db.clearPending(userId);
      return noMeds(ctx, meal);

    case 'medother':
      if (!meal) break;
      await db.setPending(userId, { kind: 'med_other', meal });
      return [text(T.askMedOther, [cancelBtn()])];

    case 'exm':
      if (!meal) break;
      return [text(T.askExercise, [...exerciseButtons(meal), cancelBtn()])];

    case 'ex': {
      if (!meal) break;
      const k = p.get('k');
      if (k === 'walk') {
        await db.setPending(userId, { kind: 'walk_min', meal });
        return [text(T.askWalkMinutes, [...walkButtons(meal), cancelBtn()])];
      }
      if (k === 'other') {
        await db.setPending(userId, { kind: 'ex_other', meal });
        return [text(T.askOtherExercise, [cancelBtn()])];
      }
      if (k === 'stretch12' || k === 'none') {
        await db.clearPending(userId);
        return saveExercise(ctx, meal, k, k === 'stretch12' ? 12 : null);
      }
      break;
    }

    case 'walk': {
      if (!meal) break;
      await db.clearPending(userId);
      return saveExercise(ctx, meal, 'walk', Number(p.get('n')) || null);
    }

    case 'oth': {
      const w = p.get('w');
      if (w === 'water') { await db.setPending(userId, { kind: 'water' }); return [text(T.askWater, [...waterButtons(), cancelBtn()])]; }
      if (w === 'weight') { await db.setPending(userId, { kind: 'weight' }); return [text(T.askWeight, [cancelBtn()])]; }
      if (w === 'note') { await db.setPending(userId, { kind: 'note' }); return [text(T.askNote, [cancelBtn()])]; }
      break;
    }

    case 'water': {
      await db.clearPending(userId);
      const n = Number(p.get('n'));
      return saveNote(ctx, 'water', n, T.waterSaved(n));
    }

    case 'asnote': {
      if (pending?.kind !== 'text_what') return [text(T.expired, MAIN_BUTTONS())];
      await db.clearPending(userId);
      return saveNote(ctx, 'note', pending.text, T.noteSaved);
    }

    case 'today':
      return [text(await todayView(ctx), MAIN_BUTTONS())];
    case 'week':
      return [text(await weekSummary(ctx), MAIN_BUTTONS())];

    case 'fix': {
      const id = Number(p.get('id'));
      return [text(T.askSlot, SLOTS.map((s) => btn(SLOT_LABEL[s], `a=fixs&id=${id}&s=${s}`)))];
    }

    case 'fixs': {
      const id = Number(p.get('id'));
      const slot = p.get('s');
      const row = await db.getGlucose(userId, id);
      if (!row || !SLOTS.includes(slot)) return [text(T.expired, MAIN_BUTTONS())];
      await db.setGlucoseSlot(userId, id, slot);
      if (slot === 'fasting') return [text(T.glucoseFixed(slot, row.value), MAIN_BUTTONS())];
      return [text(T.glucoseFixed(slot, row.value) + '\n\n' + T.askExercise, [...exerciseButtons(slot), ...MAIN_BUTTONS()])];
    }

    case 'undo': {
      const table = p.get('t');
      const ids = String(p.get('ids') || '').split(',').map(Number).filter(Boolean);
      for (const id of ids) await db.deleteRecord(userId, table, id);
      return [text(T.undone, MAIN_BUTTONS())];
    }

    case 'cancel':
      await db.clearPending(userId);
      return [text(T.cancelled, MAIN_BUTTONS())];
  }
  return [text(T.expired, MAIN_BUTTONS())];
}

// ---------- 各種「記好了」 ----------

function menu(ctx, w) {
  const guess = nearestMeal(ctx.env, ctx.now.minutes);
  const ordered = [guess, ...MEALS.filter((m) => m !== guess)]; // 猜的那一餐放第一個
  const mealBtns = (action) => ordered.map((m) => btn(MEAL_LABEL[m], `a=${action}&m=${m}`));
  switch (w) {
    case 'glucose':
      return [text(T.askSlot, [...SLOTS.map((s) => btn(SLOT_LABEL[s], `a=slot&s=${s}`)), cancelBtn()])];
    case 'meal':
      return [text(T.askMeal, [...mealBtns('meal'), cancelBtn()])];
    case 'med':
      return [text(T.askMedMeal, [...mealBtns('medm'), cancelBtn()])];
    case 'exercise':
      return [text(T.askExerciseMeal, [...mealBtns('exm'), cancelBtn()])];
    case 'other':
      return [text(T.askOther, [btn(BTN.water, 'a=oth&w=water'), btn(BTN.weight, 'a=oth&w=weight'), btn(BTN.note, 'a=oth&w=note'), cancelBtn()])];
    case 'record':
      return [text('要看哪一個？', [btn(BTN.today, 'a=today'), btn(BTN.week, 'a=week')])];
  }
  return [text(T.welcome(), MAIN_BUTTONS())];
}

async function saveGlucose(ctx, slot, value, guessed) {
  const { db, userId, now } = ctx;
  const id = await db.addGlucose(userId, now.date, slot, value);
  let msg = T.glucoseSaved(slot, value);
  const buttons = [];
  if (slot !== 'fasting') {
    const today = await db.range(userId, now.date, now.date);
    const mealRow = today.meals.filter((r) => r.meal === slot).pop();
    if (mealRow) msg += '\n' + T.glucoseWithMeal(mealRow.description, mealRow.portion);
    if (!today.exercise.some((r) => r.meal === slot)) {
      msg += '\n\n' + T.askExercise;
      buttons.push(...exerciseButtons(slot));
    }
  }
  if (guessed) {
    msg += '\n' + T.glucoseGuessNote;
    buttons.push(btn(BTN.fix, `a=fix&id=${id}`));
  }
  buttons.push(undoBtn('glucose', id));
  if (buttons.length < 4) buttons.push(...MAIN_BUTTONS());
  return [text(msg, buttons)];
}

function askPortion(meal, desc) {
  return text(T.askPortion(meal, desc), [
    btn('吃得少', 'a=por&p=small'),
    btn('跟平常一樣', 'a=por&p=normal'),
    btn('吃得多', 'a=por&p=large'),
    cancelBtn(),
  ]);
}

async function savePortion(ctx, pending, portion) {
  const { db, userId, now } = ctx;
  if (!['small', 'normal', 'large'].includes(portion)) return [text(T.expired, MAIN_BUTTONS())];
  await db.clearPending(userId);
  const id = await db.addMeal(userId, now.date, pending.meal, pending.desc, portion);
  const msg = T.mealSaved(pending.meal, pending.desc, portion);
  const today = await db.range(userId, now.date, now.date);
  const medsDone = today.meds.some((r) => r.meal === pending.meal);
  if (medsDone || !MED_PLAN[pending.meal]?.length) return [text(msg, [undoBtn('meals', id), ...MAIN_BUTTONS()])];
  return [await medsAsk(ctx, pending.meal, msg + '\n\n', [undoBtn('meals', id)])];
}

async function noMeds(ctx, meal) {
  // 記一筆 0 顆，讓提醒知道已經處理過
  const ids = await ctx.db.addMeds(ctx.userId, ctx.now.date, meal, [{ name: '（沒吃藥）', count: 0 }]);
  return [text(T.medsNone(meal), [undoBtn('meds', ids), ...MAIN_BUTTONS()])];
}

const walkButtons = (meal) => [10, 15, 20, 30, 45, 60].map((n) => btn(`${n} 分鐘`, `a=walk&m=${meal}&n=${n}`));
const waterButtons = () => [500, 1000, 1500, 2000, 2500].map((n) => btn(`${n} cc`, `a=water&n=${n}`));

async function saveExercise(ctx, meal, kind, minutes, note) {
  const id = await ctx.db.addExercise(ctx.userId, ctx.now.date, meal, kind, minutes, note);
  if (kind === 'none') return [text(T.exerciseNone, [undoBtn('exercise', id), ...MAIN_BUTTONS()])];
  const label = kind === 'other' ? note : EXERCISE_LABEL[kind] + (kind === 'walk' && minutes ? ` ${minutes} 分鐘` : '');
  return [text(T.exerciseSaved(meal, label), [undoBtn('exercise', id), ...MAIN_BUTTONS()])];
}

async function saveNote(ctx, kind, value, msg) {
  const id = await ctx.db.addNote(ctx.userId, ctx.now.date, kind, value);
  return [text(msg, [undoBtn('notes', id), ...MAIN_BUTTONS()])];
}

export { MAIN_BUTTONS, exerciseButtons };
