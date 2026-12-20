# AGENTS.md

## 禁令

- **嚴禁將資料庫內部 `matches.id` 送到 client**：網址、props、表單 hidden input 與 server action 參數一律只能用隨機的 `matches.public_id`。自增 id 可被枚舉推算他人場次，且混用時若轉為字串不會有型別警告。
- **嚴禁整檔刪除 `data/app.db`**：可能存有真實帳號資料。跑完 `scripts/seed-test.mjs` 後只允許執行 `DELETE FROM users WHERE username='testuser'`（靠 FK cascade 清除關聯資料）。
- **禁止在 `lib/db.ts` 與 `lib/actions.ts` 的 upsert helper 以外寫 SQL 方言分支**：SQLite／MySQL／PostgreSQL 的語法差異若散落各處，未在當下測到的方言會在執行期才出錯。
- **禁止自選新色票或硬編碼顏色**：我方藍 `var(--ally)`、對方橘 `var(--enemy)`（檢視對方視角彈窗時兩色互換）經過明暗雙模式與色盲驗證；新 UI 一律使用 `app/globals.css` 既有的語意 token。
- **禁止將新版「擊敗/清泉」拆成獨立清泉指標或設計清泉比例**：新版第 3 欄右側的清泉次數屬於總擊敗的一部份（合計為 `kills + spring_consumed`），不可獨立設「耗用清泉」欄位或計算「清泉 ÷ 擊敗」等比例。

## 漏做不會有警告的地方

- **所有資料庫查詢前都必須 `await ready()`**：建表與舊庫遷移都在首次 `ready()` 內惰性執行；漏寫不會有編譯錯誤，但冷啟動對上空庫或舊版資料庫會直接查詢失敗。
- **改動資料表結構必須同步補齊舊庫啟動遷移，並避開三方言陷阱**：
  - 既有資料庫不會重跑 `createTable().ifNotExists()`，新欄位必須在啟動遷移透過 introspection 補 `ALTER TABLE` 並保留既有資料。
  - 字串主鍵／唯一鍵／索引欄必須用 `keyText()`（MySQL 為 `varchar(191)`）；直接寫 `text` 在 SQLite／PG 正常，到 MySQL 建索引才會失敗。
  - `bigint` 欄位以及 PostgreSQL（`pg` 驅動）的 `COUNT`／`SUM` 聚合結果（即便欄位是 `integer`）執行期回傳 `string` 而非 `number`；TypeScript 抓不到直接相加變字串串接，讀取或運算前必須以 `Number()` 正規化。
  - 時間戳在 SQLite 回傳無時區 UTC 字串（`YYYY-MM-DD HH:MM:SS`），其他方言回傳 `Date`；讀取時必須經 `toIso()` 補 `Z`，否則瀏覽器會誤當本地時間解析。寫入 `played_at` 必須經 `toDbTimestamp()`（若在 SQLite 寫入含 `T` 的 ISO 字串，ASCII `'T' > ' '` 會讓 `COALESCE(played_at, created_at)` 在同一天靜默排錯）；且 `<input type="datetime-local">` 無時區，須在 client 轉成 UTC ISO 再送出（`playedAtIso`），避免 UTC 容器伺服器解析差 8 小時。
  - 查詢勿寫 `ILIKE`（SQLite／MySQL 不支援）或 `\` 跳脫；模糊搜尋一律走 `likePattern()`（`LOWER(...) LIKE ... ESCAPE '!'`）。`getAllyRosterPage` 的 `WITH` CTE + `ROW_NUMBER()` 假設 MySQL 為 **8+**（不支援 MySQL 5.7）。
- **場次時間排序與「最新職業」必須用 `COALESCE(played_at, created_at)`**：直接寫 `ORDER BY created_at` 不會有錯誤，但會讓補上傳舊戰報的排序與轉職後最新職業全部失真。
- **異動場次或帳號資料後須補齊關聯路由的 `revalidatePath`**：更新／刪除場次（含重傳 CSV）除了 `/dashboard` 與 `/match/[id]`，漏補 `/players`、`/teams`、`/share/[share_token]` 不會報錯但會留著舊快取；修改 `username` 則須 `revalidatePath("/", "layout")` 才會更新右上角選單。
- **`npm run lint` 不做型別檢查，改完必須跑 `npm run build`**：本專案無獨立 typecheck 指令，型別與 Next.js 路由檢查靠 `npm run build`（Turbopack 受限環境改跑 `npm run build -- --webpack`）。
- **`scripts/*.mjs` 不受 `npm run build` 型別檢查**：變更資料庫 schema 或 CSV 解析邏輯時，必須手動同步檢查 `scripts/seed-test.mjs`（該腳本繞過應用程式直接寫庫）。
- **勿動 `next.config.ts` 的 standalone 與外部套件設定**：移除後本機 `dev` 無感，但會導致 Docker 多階段映像缺檔，或讓打包器嘗試 bundle 原生／未啟用的資料庫驅動而失敗。
- **所有玩家列表表格都必須支援點擊欄位排序**（數值欄預設由大到小、文字欄預設由小到大）：新增表格時漏接排序不會有任何警告，但會破壞全站一致慣例。

## 慣例與設計原因

- **介面與數值呈現慣例**：UI 全為繁體中文；大數值以 `fmtCompact`（萬／億）壓縮並在 `title` 保留完整千分位值；數值表格一律加 `tabular-nums` 對齊位數。
- **無限遞增列表的分頁慣例**：會隨場次／人數無限遞增的頁面（`/dashboard`、`/players`、`/teams`）一律採後端查詢＋URL 分頁（每頁 10 筆），避免一次撈回全部歷史或在前端寫死截斷（如舊版 `.slice(0, 60)`）；單場戰報（受遊戲人數限制）除外。
- **遊戲結算 CSV 的領域語意**：
  - 「重傷」代表**死亡次數**，不是負面狀態。
  - 新版 CSV 將第 11 欄「化羽/清泉」改名為「復活/清泉」，但介面統一維持玩家慣稱 **「化羽/清泉」**。
  - 新版 CSV 第 3 欄 `擊敗/清泉` 的清泉屬於總擊敗的一部份（統計、排序與 KDA 均以 `kills + spring_consumed` 計算）；舊版 CSV 無此欄，入庫時 `spring_consumed` **必須存 `NULL` 而非 `0`**，用來區分「舊版（顯示 `擊敗`）」與「新版清泉 0 次（顯示 `擊敗/清泉` 與 `X/0`）」。
- **職業專屬指標的比較母體**：化羽/清泉與焚骨不可放進「全隊貢獻佔比」（跨職業分母無意義）；在「本團貢獻」與「與各團對比」中，分母與排名人數**只算該團同職業成員**，避免因各團配置該職業人數不同而失真。
- **編輯場次的刻意設計**：
  - 重新上傳 CSV 覆蓋場次時，**只替換 `players` 與雙方人數**，刻意保留原 `public_id`、`share_token`、`match_team_assignments` 與手動改過的標題／幫會名，不可用「刪舊建新」實作（會弄斷分享連結與本場分團設定）。
  - `matches.note` **刻意公開顯示於 `/share/[token]`**（已確認的需求，勿在資安檢視時誤藏）。
- **本場分團歷史預設值只在「首次開啟編輯」時載入**：不可改在上傳或檢視頁面時自動寫入——一來避免唯讀瀏覽與分享頁產生寫入副作用，二來確保初始化後若將特定玩家切回「使用統一配置」（刪除本場覆寫列），下次重開編輯不會又被歷史紀錄蓋回來。

## 環境與驗證踩過的坑

- **停止殘留的 production 伺服器**：部分 Linux 容器環境中 `lsof -sTCP:LISTEN` 抓不到 `next-server`，殺不乾淨會 `EADDRINUSE`，或舊伺服器配新 `.next` build 導致靜態 chunk 500。改用：
  ```bash
  ss -tlnp | grep :3000 | grep -oP 'pid=\K[0-9]+' | xargs -r kill
  ```
- **驗證腳本的資料庫前提**：
  - `scripts/seed-test.mjs` 不負責建表，新資料庫需先啟動過一次應用程式建立 schema 才能執行。
  - `scripts/team-defaults-test.mjs` 測 MySQL／PostgreSQL 時，`TEST_DATABASE_URL` **必須指向全新空庫**（腳本會先自建舊版無新欄位的表來驗證自動遷移，非空庫會直接拒絕執行，也不讀 `DATABASE_URL` 以免誤傷正式資料；每次重跑需重建空庫）。起 MySQL 測試容器必須加 `--character-set-server=utf8mb4`，否則中文玩家名會亂碼或寫入失敗。
- **WSL／本機 Docker build 憑證錯誤**：若 `~/.docker/config.json` 的 `credsStore` 指向不存在的 `docker-credential-desktop.exe`，build 前先設 `export DOCKER_CONFIG=/tmp/docker-config`（內放 `{}` 的 `config.json`）繞過。
