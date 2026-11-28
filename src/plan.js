// 爸爸平常的用藥（照紙本紀錄表）。
// 要改藥名或顆數，只要改這個檔案：count 是每次吃幾顆。
// when：before = 餐前，with = 隨餐，after = 餐後

export const MED_PLAN = {
  breakfast: [
    { name: '瑪爾胰', count: 1, when: 'before' },
    { name: '抑醣錠', count: 1, when: 'with' },
    { name: '糖順平', count: 1, when: 'after' },
    { name: '愛妥蜜', count: 1, when: 'after' },
    { name: '立普妥', count: 1, when: 'after' },
    { name: '胃藥', count: 1, when: 'after' },
  ],
  lunch: [{ name: '抑醣錠', count: 1, when: 'with' }],
  dinner: [
    { name: '抑醣錠', count: 1, when: 'with' },
    { name: '愛妥蜜', count: 1, when: 'after' },
  ],
};
