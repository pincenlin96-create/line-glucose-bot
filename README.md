# 血糖小幫手（LINE 機器人）

給爸爸用的 LINE 血糖紀錄機器人，照紙本「阿爸的血糖紀錄表」設計。所有記錄、提醒、整理都在 LINE 裡完成。

## 爸爸會看到什麼

聊天室下方有 6 個大按鈕：

| 按鈕 | 做什麼 |
|---|---|
| 量血糖 | 選「空腹／早餐飯後／午餐飯後／晚餐飯後」，打數字。**直接打數字（例如 135）也可以**，會依時間自動判斷時段，不對可以按「改時段」 |
| 吃飯 | 選哪一餐 → 打字或用語音說吃了什麼 → 選「吃得少／跟平常一樣／吃得多」→ 接著記這餐的藥 |
| 吃藥 | 「一顆一顆記」：每種藥點「沒吃／½／1／1½／2／3 顆」；之後可以一鍵「跟上次一樣」 |
| 運動 | 12分鐘降血糖、走路幾分鐘、其他（記完飯後血糖也會順便問） |
| 其他 | 喝水、體重、心情／點心／備註 |
| 看紀錄 | 「今天的紀錄」排得像紙本表格；「這週整理」看平均和小觀察 |

**提醒**（只在還沒記的時候才發）：
- 起床 1 小時後還沒記空腹血糖
- 每餐飯後血糖時間再過 30 分鐘，還沒記「吃什麼／吃藥／飯後血糖」
- 每週日晚上 8 點發「這週整理」

打「關閉提醒」或「開啟提醒」可以開關。

> 所有整理只是讓爸爸自己觀察，不能取代醫師建議，訊息裡都會註明。

## 要改設定

都可以直接在 GitHub 網頁上改，存檔後 Cloudflare 會自動重新部署：

- **三餐時間、起床時間、飯後幾分鐘量、每週整理時間**：`wrangler.toml` 裡的 `[vars]`
- **藥名**：`src/plan.js`（顆數每次記的時候選）
- **機器人說的話**：`src/texts.js`

## 第一次部署（約 10 分鐘）

先照聊天裡的步驟申請好 LINE 官方帳號、開啟 Messaging API，並拿到 **Channel secret** 和 **Channel access token**。

1. 登入 [Cloudflare](https://dash.cloudflare.com)，左側選 **Workers 和 Pages** → **建立** → **匯入存放庫（Import a repository）**。
2. 連接 GitHub，選這個 repo，其他設定都用預設，按 **部署**。資料庫會自動建立。
3. 部署好後，進到這個 Worker → **設定** → **變數和密鑰** → **新增**，類型選「密鑰（Secret）」，新增兩個：
   - `LINE_CHANNEL_SECRET`：貼上 Channel secret
   - `LINE_CHANNEL_ACCESS_TOKEN`：貼上 Channel access token
4. 複製 Worker 的網址（像 `https://line-glucose-bot.xxxx.workers.dev`），打開瀏覽器確認看到「血糖小幫手運作中 ✅」。
5. 到 [LINE Developers](https://developers.line.biz/console/) → 你的 channel → **Messaging API** 分頁：
   - **Webhook URL** 填：上面的網址後面加 `/webhook`，例如 `https://line-glucose-bot.xxxx.workers.dev/webhook`
   - 按 **Verify**，出現 Success 就成功
   - 打開 **Use webhook**
6. 用手機掃官方帳號的 QR code 加好友，傳「135」試試看。下方的大按鈕選單會在第一則訊息後幾秒內出現。

## 費用

- Cloudflare Workers、D1：免費額度就夠用。
- LINE：回覆訊息免費；主動推播（提醒）免費方案每月 200 則。一位使用者最多每天約 4 則提醒，再加上每週整理，一個月約 125 則。若你自己也加好友測試，可以打「關閉提醒」避免用掉額度。

## 開發

```bash
npm install
npm test          # 模擬整天的對話、提醒、每週整理
npx wrangler dev  # 本機執行（需要 .dev.vars 放兩個密鑰）
python3 scripts/make-richmenu.py   # 重新產生選單圖片
```
