// 圖文選單（聊天室下方 6 個大按鈕）。第一次執行時自動安裝。

import { installRichMenu } from './line.js';
import { RICHMENU_PNG_BASE64 } from './richmenu-image.js';

const VERSION = 'v1'; // 改了選單圖片或按鈕時，把版本號 +1，就會自動重新安裝

const W = 2500, H = 1686, CW = Math.floor(W / 3), CH = H / 2;
const ITEMS = [
  ['glucose', '量血糖'], ['meal', '吃飯'], ['med', '吃藥'],
  ['exercise', '運動'], ['other', '其他'], ['record', '看紀錄'],
];

export const RICH_MENU = {
  size: { width: W, height: H },
  selected: true,
  name: `glucose-menu-${VERSION}`,
  chatBarText: '點我打開選單',
  areas: ITEMS.map(([w, label], i) => ({
    bounds: { x: (i % 3) * CW, y: Math.floor(i / 3) * CH, width: i % 3 === 2 ? W - 2 * CW : CW, height: CH },
    action: { type: 'postback', data: `a=menu&w=${w}`, displayText: label },
  })),
};

function pngBytes() {
  const bin = atob(RICHMENU_PNG_BASE64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function ensureRichMenu(env, db) {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return;
  if ((await db.getMeta('richmenu')) === VERSION) return;
  const id = await installRichMenu(env, RICH_MENU, pngBytes());
  if (id) await db.setMeta('richmenu', VERSION);
}
