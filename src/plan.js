// 爸爸平常吃的藥（照紙本紀錄表）。顆數每次不一定，記錄時再選。
// 要改藥名，只要改這個檔案。when：before = 餐前，with = 隨餐，after = 餐後

export const MED_PLAN = {
  breakfast: [
    { name: '瑪爾胰', when: 'before' },
    { name: '抑醣錠', when: 'with' },
    { name: '糖順平', when: 'after' },
    { name: '愛妥蜜', when: 'after' },
    { name: '立普妥', when: 'after' },
    { name: '胃藥', when: 'after' },
  ],
  lunch: [{ name: '抑醣錠', when: 'with' }],
  dinner: [
    { name: '抑醣錠', when: 'with' },
    { name: '愛妥蜜', when: 'after' },
  ],
};

/** 0.5 -> ½，1.5 -> 1½ */
export function fmtCount(n) {
  const whole = Math.floor(n);
  const half = Math.abs(n - whole - 0.5) < 1e-9;
  if (half) return (whole ? String(whole) : '') + '½';
  return String(Number(n.toFixed(2)));
}

export const medList = (items) => items.map((i) => `${i.name}${fmtCount(i.count)}`).join('、');
