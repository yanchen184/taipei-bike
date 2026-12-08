# 台北狂騎

在台北東區路網騎腳踏車：自由騎、改裝、和電腦或其他玩家比賽。

資料流：game.yanchen.app 大廳登入 → bike.yanchen.app（Vite 靜態站，GitHub Pages）→ Firebase Realtime Database（連線比賽）＋ Cloudflare Worker（`worker/`，雲端存檔 API）

![雙人比賽結算畫面](docs/images/session/1440-06-results.png)

- 遊玩：https://bike.yanchen.app

## 影片

驗收片（雙人連線，從大廳登入到結算）與宣傳片：https://html.yanchen.app/taipei-bike-videos/

## 開發

1. 安裝依賴
   ```bash
   npm ci
   ```
2. 單元測試
   ```bash
   npm test
   ```
3. 建置（輸出到 `dist/`）
   ```bash
   npm run build
   ```
4. 本機預覽建置結果
   ```bash
   npx vite preview --port 4173
   ```

## 部署

| 觸發 | `.github/workflows/deploy.yml` 執行內容 |
|------|------|
| pull request | build：`npm ci`、`npm test`、`npm run build` |
| push 到 main | build 完成後，worker（wrangler 部署存檔 API＋冒煙測試）與 deploy（GitHub Pages）各自執行 |

## 畫面紀錄

比賽中 HUD（上：調整前，下：調整後，桌機寬度字級放大）

![HUD 調整前後](docs/images/hud-before-after.png)
