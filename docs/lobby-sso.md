# 遊戲王大廳帳號接入

台北狂騎可以用遊戲王大廳（game.yanchen.app）的帳號登入。登入後 Firebase uid 固定為 `lobby-<大廳帳號 id>`，換瀏覽器也是同一個身分。訪客玩法不變。

```
大廳 SDK ticket(aud=taipei-bike) → lobbyLogin（Cloud Function，驗 ES256 簽章）→ custom token → signInWithCustomToken → uid = lobby-<id>
```

## 流程

1. 標題畫面的帳號區先問大廳 `session()`。
   - 大廳未登入：顯示「登入遊戲王大廳帳號」，連到大廳登入頁。
   - 大廳已登入：顯示「以大廳帳號「名稱」進入」。
   - 連不到大廳：顯示「目前連不到遊戲王大廳，仍可用訪客身分遊玩」。
2. 按「進入」後向大廳取票（aud 為 `taipei-bike`），交給 `lobbyLogin`。
3. `lobbyLogin` 驗證票證的簽章、簽發者、aud 和期限，然後建立或沿用 `lobby-<id>` 帳號，回傳 custom token。
4. 前端用 token 登入。大廳名稱截到 12 字，自動填成暱稱。
5. 登出時先登出 Firebase，再登出大廳。之後開房或加入時會照舊匿名登入，玩家回到訪客身分。大廳登出失敗只記在 console。
6. 票證被拒時，帳號區顯示伺服器給的原因，例如「票證不是給這款遊戲的」。玩家仍是訪客。
7. 房間的玩家列表裡，大廳帳號標「大廳」徽章。
8. 建立或加入房間的途中，帳號區的按鈕會鎖住，避免連線途中換身分。

Auth 用 `inMemoryPersistence`（原本就是），所以重新整理頁面後要再按一次「進入」。大廳 session 還在，不用重新輸入密碼。

## 改了哪些檔案

| 檔案 | 內容 |
|---|---|
| `functions/lobbyAuth.js` | 驗證 ES256 JWT。公鑰取自 `${LOBBY_ORIGIN}/.well-known/jwks.json`，快取 10 分鐘 |
| `functions/lobbyLogin.js` | 用票證換 custom token；email 沒驗證就不寫進 Firebase 帳號 |
| `functions/index.js` | callable `lobbyLogin`；驗證失敗回 `unauthenticated` 和中文原因 |
| `functions/lobbyLogin.test.js` | 20 個 `node --test` 測試 |
| `src/net/lobbySdk.ts` | 動態載入 `${LOBBY_ORIGIN}/sdk/yc-game-auth.js` |
| `src/net/lobby.ts`、`src/net/lobby.test.ts` | 大廳 origin、`lobby-` 前綴、暱稱截斷、錯誤訊息，以及其單元測試 |
| `src/net/app.ts` | `signInWithLobbyTicket`、`signOutUser`、functions emulator |
| `src/net/emulator.ts` | emulator 位址改從 `firebase.json` 讀，多了 functions |
| `src/ui/AccountPanel.tsx`、`src/ui/Title.tsx` | 標題畫面帳號區：登入、進入、登出、錯誤訊息 |
| `src/ui/RoomPanel.tsx` | 「大廳」徽章 |
| `firebase.json` | 加上 functions 與 functions emulator（5001） |
| `tests/emu/lobby.test.ts` | Realtime Database 規則對 `lobby-` uid 的 3 個測試 |
| `tests/lobby/roundtrip.spec.ts`、`playwright.lobby.config.ts` | 本機大廳加 emulator 的完整實測 |
| `playwright.config.ts` | 原有 e2e 的大廳 origin 設為本機 `http://localhost:8797`，測試不會連到正式大廳 |

`database.rules.json` 沒有改。規則本來就只比對 `auth.uid`，`lobby-` uid 和匿名 uid 走同一套檢查。

## 設定

| 變數 | 位置 | 預設 | 用途 |
|---|---|---|---|
| `VITE_LOBBY_ORIGIN` | 前端 build | `https://game.yanchen.app` | 從哪裡載入 SDK、向誰取票 |
| `LOBBY_ORIGIN` | Functions 環境（本機寫在 `functions/.env.local`，不進 git） | `https://game.yanchen.app` | 從哪裡取 JWKS、核對簽發者 |

## 本機實測

1. 在 game-lobby repo 啟動大廳。要加 `--local-upstream`，大廳才會把 localhost 當成自己的網域，CORS 才會放行：

   ```
   npx wrangler dev --port 8797 --ip localhost --local-upstream localhost:8797 --persist-to <暫存資料夾>
   ```

2. 在本 repo 安裝 functions 依賴（`cd functions && npm ci`），並寫 `functions/.env.local`，內容為 `LOBBY_ORIGIN=http://localhost:8797`。
3. 跑實測（會自動啟動 auth、database、functions emulator 與 vite）：

   ```
   npm run test:lobby
   ```

本機大廳登入完成後會留在大廳首頁，因為大廳的 `safeReturn` 只放行同網域和 `*.yanchen.app`。實測腳本會自己導回遊戲頁。

## 驗證結果（2026-12-07）

| 檢查 | 結果 |
|---|---|
| `npx tsc -b` | 通過 |
| `npx vitest run` | 30 個檔案、212 個測試通過 |
| `functions: npm test` | 20 個測試通過 |
| `npm run test:emu` | emulator 單元測試 58 個通過（含 3 個大廳規則測試）；原有 Playwright e2e 49 個通過 |
| `npm run build` | 通過 |
| `npm run test:lobby` | 1 個測試通過（1.5 分鐘），連續跑 3 次都通過；截圖與數據見下 |

### 完整實測做了什麼

截圖在 `docs/screenshots/lobby-sso/`，數據在 `roundtrip.json`。

1. **登入**：大廳阿明、大廳小花各自在本機大廳註冊，回遊戲按「進入」，取得 `lobby-<id>` uid（截圖 01–04）。
2. **完整一局**：阿明開房，小花和訪客小海依序加入，玩家列表顯示「大廳」徽章（05）。房主設定 0 台 AI 開賽，經過整備站（06）、比賽（07），三人都抵達終點。三個頁面的成績表一致，名次依序為大廳阿明、大廳小花、訪客小海（08、09）。
   - 為了不靠操作手感，騎到檢查點的動作用測試腳本把選手移到檢查點上；檢查點進度與完成時間都是遊戲本身依規則寫入伺服器。
3. **伺服器身分與權限**：比賽結束後，用小花的真實 ID token 打 Realtime Database REST：

   | 操作 | 回應 |
   |---|---|
   | 未登入讀房間 | 401 |
   | 改寫阿明的玩家資料 | 401 |
   | 改寫阿明的位置狀態 | 401 |
   | 搶阿明的 0 號位子 | 401 |
   | 偽造阿明的比賽進度 | 401 |
   | 改寫這一局的設定（meta） | 401 |
   | 成員讀自己的房間 | 200 |
   | 寫自己的位置狀態 | 200 |

   之後用管理者身分讀房間，阿明仍是房主、0 號位子和暱稱都沒變（d03）。
4. **錯票**：用 `page.route` 替換大廳回傳的票，三種錯票都被拒，頁面仍是訪客（10–12）。
   - 別款遊戲的票（aud=chess）→「票證不是給這款遊戲的」
   - 把 sub 改成阿明的 id 的偽造票 →「票證簽章無效」
   - 亂碼 →「票證格式錯誤」

   換回真票後登入成功，uid 是試錯帳號自己的 `lobby-` uid，不是阿明的。
5. **登出**：阿明登出後回到訪客，大廳 `/api/session` 回 `{"user":null}`（13）。用 email 和密碼重新登入大廳，再按進入，回到同一個 `lobby-` uid（14）。同一個瀏覽器的訪客頁面仍可開房，uid 不是 `lobby-` 開頭。

### 資料庫截圖

| 截圖 | 內容 |
|---|---|
| `d01-db-lobby-users.png` | 大廳 D1（本機 SQLite）`users`：本次註冊的三個帳號 |
| `d02-db-auth-users.png` | Auth emulator：三個 `lobby-<大廳 id>` 帳號（custom token）和一個匿名訪客 |
| `d03-db-rtdb-room.png` | Realtime Database emulator 房間：權限測試後讀取，三位玩家的 uid、位子、暱稱、房主、參賽格與完成進度 |

### 沒有驗到的

- **過期票證**：只在 functions 單元測試裡驗，沒有在瀏覽器等票證過期。
- **正式環境**：沒有部署，也沒有連正式 Firebase（bikes-bbd76）或正式大廳。

## 正式部署缺口

以下都還沒做。本 PR 不部署，也不改正式資料。

1. **Firebase 方案**：Cloud Functions 需要 Blaze（隨用隨付）方案。bikes-bbd76 目前的方案沒有確認。
2. **專案共用**：bikes-bbd76 也給 board-game-bike 用（對方用 Firestore）。部署 functions 時用 `--only functions:lobbyLogin`，避免動到對方的資源；先確認對方沒有同名 function。
3. **CI 沒部署 functions**：`.github/workflows/deploy.yml` 只 build 前端並部署 GitHub Pages，也沒有跑 `functions` 的測試。
   - 需要加 `firebase deploy --only functions:lobbyLogin`，或第一次手動部署。
   - 需要部署用的 service account secret。
4. **`createCustomToken` 的權限**：執行 functions 的 service account 需要 `Service Account Token Creator` 角色。
5. **`LOBBY_ORIGIN`**：正式環境用預設 `https://game.yanchen.app` 即可。前端 build 沒設 `VITE_LOBBY_ORIGIN` 時也用這個預設。
6. **部署順序**：前端若比 functions 先上線，按「進入」會失敗並顯示錯誤；訪客玩法不受影響。建議先部署 functions，再部署前端。
7. **正式網址要在 yanchen.app 底下**：大廳 `src/games.json` 已有 `taipei-bike`（網址 bike.yanchen.app）。但大廳只讓 `yanchen.app` 和它的子網域共用 session、通過 CORS（`src/validate.js`），所以從 `yanchen184.github.io/taipei-bike/` 開遊戲時，大廳帳號區只會顯示「目前連不到遊戲王大廳」。要讓玩家用大廳帳號，遊戲要從 bike.yanchen.app 提供；bike.yanchen.app 目前指向哪裡沒有確認。
8. **比賽結果仍由前端寫入**：規則限制只能寫自己的進度、完成時間由伺服器時間決定，但不驗證選手真的騎過檢查點。大廳身分只確認「誰」。若大廳日後要記錄戰績（`plays`），成績要改由伺服器計算或驗證。
9. **重新整理要再按進入**：Auth 是 `inMemoryPersistence`，重新整理後回到訪客。若要自動帶回大廳身分，可在標題畫面偵測到大廳已登入時自動取票。
10. **大廳端文件（game-lobby repo，本 PR 不改）**：
    - `docs/integration-status.md` 把台北狂騎從「未接入」改為「已接入（待部署 functions）」。
    - 部署後補上戰績回報（`plays`）的接法。
11. **本機大廳**：localhost 測試要加 `--local-upstream`，否則 CORS 會擋。大廳登入後不會自動回到 localhost 遊戲頁（`safeReturn` 限制）。這兩點只影響本機。

本專案沒有 openspec；規格在 `docs/spec/`，已在 `02-architecture.md` 補上大廳登入。
