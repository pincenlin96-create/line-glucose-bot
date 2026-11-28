// 機器人顯示給爸爸看的文字都集中在這裡，要改字只要改這個檔案。

export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const SLOTS = ['fasting', ...MEALS]; // 血糖時段：空腹 + 三餐飯後
export const PORTIONS = ['small', 'normal', 'large'];

export const MEAL_LABEL = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
export const MEAL_SHORT = { breakfast: '早', lunch: '午', dinner: '晚' };
export const SLOT_LABEL = { fasting: '空腹', breakfast: '早餐飯後', lunch: '午餐飯後', dinner: '晚餐飯後' };
export const PORTION_LABEL = { small: '吃得少', normal: '跟平常一樣', large: '吃得多' };
export const PORTION_SHORT = { small: '少', normal: '正常', large: '多' };
export const WHEN_LABEL = { before: '餐前', with: '隨餐', after: '餐後' };
export const EXERCISE_LABEL = { stretch12: '12分鐘降血糖', walk: '走路', other: '其他運動', none: '沒有運動' };
export const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

export const DISCLAIMER = '※ 僅供自己觀察參考，用藥與飲食請依照醫師建議。';

export const T = {
  welcome: (name) =>
    `${name ? name + '，' : ''}您好！我是血糖小幫手 😊\n\n` +
    '請用下面的大按鈕記錄：\n' +
    '🩸 量血糖：量完按這裡，打數字\n' +
    '🍚 吃飯：吃了什麼、吃多少、藥有沒有吃\n' +
    '💊 吃藥：只記吃藥\n' +
    '🚶 運動：走路、12分鐘降血糖\n' +
    '📝 其他：喝水、體重、心情、點心\n' +
    '📋 看紀錄：今天的紀錄表、這週的整理\n\n' +
    '最簡單的方法：量完血糖直接打數字，例如「135」，我會幫您記好。\n' +
    '如果忘了記，我會提醒您。',

  // 血糖
  askSlot: '這次量的是哪一個血糖？',
  askValue: (slot) => `請輸入${SLOT_LABEL[slot]}血糖的數字，例如 135`,
  notNumber: '請只打數字就好，例如 135',
  outOfRange: '這個數字好像不太對，請再確認一次（一般在 20 到 600 之間）',
  glucoseSaved: (slot, value) => `✅ 已記錄：${SLOT_LABEL[slot]}血糖 ${value}`,
  glucoseGuessNote: '（時間不對的話，按下面「改時段」）',
  glucoseFixed: (slot, value) => `✅ 已改成：${SLOT_LABEL[slot]}血糖 ${value}`,
  glucoseWithMeal: (desc, portion) => `這餐吃了：${desc}（${PORTION_SHORT[portion]}）`,

  // 吃飯
  askMeal: '是哪一餐？',
  askFood: (meal) => `${MEAL_LABEL[meal]}吃了什麼？\n直接打字就可以，也可以按手機鍵盤上的 🎤 用說的。`,
  askPortion: (meal, desc) => `${MEAL_LABEL[meal]}：${desc}\n份量跟平常比起來呢？`,
  mealSaved: (meal, desc, portion) => `✅ 已記錄${MEAL_LABEL[meal]}：${desc}（${PORTION_SHORT[portion]}）`,
  mealThenMeds: (meal, planText) => `這餐的藥有照平常吃嗎？\n${planText}`,
  textWhat: (t) => `「${t}」\n要記成什麼呢？`,

  // 吃藥
  askMedMeal: '是哪一餐的藥？',
  medsPlan: (meal, planText) => `${MEAL_LABEL[meal]}的藥：\n${planText}\n\n都照平常吃了嗎？`,
  medsPickSkip: (remaining) => `按一下「沒吃」的藥，按完按「好了」。\n目前會記：${remaining || '（沒有）'}`,
  medsSaved: (meal, list) => `✅ 已記錄${MEAL_LABEL[meal]}的藥：${list}`,
  medsNone: (meal) => `好的，${MEAL_LABEL[meal]}的藥這次都沒吃。`,
  askMedOther: '請輸入藥名和顆數，例如：胃藥 1',
  medOtherSaved: (name, count) => `✅ 已記錄吃藥：${name} ${count} 顆`,

  // 運動
  askExercise: '飯後有運動嗎？',
  askExerciseMeal: '是哪一餐飯後的運動？',
  askWalkMinutes: '走了幾分鐘？',
  askOtherExercise: '做了什麼運動？例如：騎腳踏車 20分',
  exerciseSaved: (meal, label) => `✅ 已記錄${MEAL_LABEL[meal]}飯後運動：${label}`,
  exerciseNone: '好的，沒有運動也沒關係，下次飯後可以走一走 🙂',

  // 其他
  askOther: '要記什麼呢？',
  askWater: '今天大概喝了多少水？（可以直接打數字，單位是 cc）',
  askWeight: '今天的體重是幾公斤？請打數字，例如 68.5',
  askNote: '請打下想記的事：點心、身體狀況、心情都可以 😊',
  waterSaved: (cc) => `✅ 已記錄喝水：${cc} cc`,
  weightSaved: (kg) => `✅ 已記錄體重：${kg} 公斤`,
  noteSaved: '✅ 已記在今天的備註',

  // 共用
  undone: '已刪除剛剛那一筆。',
  cancelled: '好的，已取消。',
  expired: '這個按鈕已經過期了，請從下面的大按鈕重新開始。',
  remindOn: '好的，已開啟提醒。',
  remindOff: '好的，已關閉提醒。想再開啟時，打「開啟提醒」就可以。',

  // 提醒
  remindFasting: '早安 ☀️ 今天的空腹血糖還沒記喔，量好後直接打數字給我就可以。',
  remindMeal: (meal, missing) => `提醒您：今天${MEAL_LABEL[meal]}的${missing.join('、')}還沒記喔 😊`,
  missingFood: '吃什麼',
  missingMeds: '吃藥',
  missingGlucose: '飯後血糖',
};

export const BTN = {
  glucose: '量血糖',
  meal: '吃飯',
  med: '吃藥',
  exercise: '運動',
  other: '其他',
  record: '看紀錄',
  today: '今天的紀錄',
  week: '這週整理',
  undo: '刪除這筆',
  fix: '改時段',
  cancel: '取消',
  later: '等一下再記',
  allTaken: '都照平常吃了',
  someSkipped: '有沒吃的',
  noneTaken: '都沒吃',
  done: '好了',
  otherMed: '其他藥',
  water: '喝水',
  weight: '體重',
  note: '心情／點心／備註',
  asNote: '記在備註',
};
