# 幫會聯賽戰報

逆水寒「幫會聯賽」結算 CSV 的視覺化 Web 應用。上傳遊戲匯出的結算檔，即可瀏覽單場戰報的完整視覺化分析，並以連結分享給幫會成員（無需登入）。

## 功能

- **帳號系統**：帳密註冊／登入（bcrypt 雜湊、session cookie）
- **上傳結算 CSV**：自動解析雙方幫會與所有玩家數據，可自訂場次標題
- **單場戰報**（三個分頁）
  - **總覽**：雙方 KDA、總傷害等 stat tiles，八項全隊數據對比長條圖、職業構成
  - **職業統計**：可切換指標的各職業平均對比圖（雙方並列）＋職業平均一覽表
  - **玩家數據**：可排序／篩選職業／搜尋的玩家表格
- **職業詳情**：職業彙總、佔全隊比例與職業間排名、與對方同職業的平均對比、成員清單（預設素問／潮光多顯示化羽清泉、九靈多顯示焚骨，可在後台調整）
- **玩家詳情**：個人 KDA、各項數據佔全隊比例與隊內排名、與同職業平均及對方同職業平均的對比長條圖
- **分享連結**：每場可產生隨機網址（`/share/<token>`），未登入者可看唯讀戰報，可隨時取消
- **不可枚舉的場次網址**：場次對外一律使用 128-bit 隨機 id（`/match/<22 字元>`），資料庫內部的自增編號不會出現在網址、表單或任何回應中；猜不到、也無法從自己的場次推算別人的
- **陣容配置與分團分析**：主團與副職清單皆可自行新增／改名／刪除（預設進攻／機動／防守與保鑣／扛拆／空拆），再把我方玩家分到各團（主團必選單選；副職可不選）；戰報多出「分團分析」分頁：只列出本場有成員的分團，卡片顯示各團彙總、點選展開成員表，另有各團對比圖；玩家詳情可看本團貢獻佔比與跨團對比（化羽清泉／焚骨只與同職業比）。配置以玩家名字為鍵，跨場次共用；另可在單場戰報內「調整本場分團」做該場專屬覆寫（優先級：本場調整 > 統一配置，可隨時還原）
- **玩家跨場比較**：搜尋任一玩家，查看其在各場次的表現趨勢與明細
- 繁體中文介面、明暗雙主題（跟隨系統設定）、色盲友善配色（我方藍／對方橘）

首次點選某場的「調整本場分團」時，會依玩家名字帶入此帳號最近儲存的本場分團配置（含副職）。本場已有調整的玩家保留原設定，沒有歷史配置的玩家沿用統一配置。每位玩家都可點「使用統一配置」切回，重新開啟或重新整理後也會保留此選擇。載入與修改皆即時儲存；只瀏覽戰報或分享頁不會載入歷史配置。舊資料沒有調整時間時，以場次上傳時間及順序判斷最近配置。

## 技術棧

Next.js 16（App Router、Server Actions）・TypeScript・Tailwind CSS 4・Kysely（SQLite／MySQL／PostgreSQL）・Recharts

## 快速開始

需求：Node.js 22+

```bash
npm install
npm run dev        # 開發伺服器 http://localhost:3000
```

Production：

```bash
npm run build      # 建置（含 TypeScript 型別檢查）
npm start          # http://localhost:3000
```

預設使用 SQLite 單一檔案，首次啟動自動建立於 `data/app.db`（已 gitignore），無需任何設定。

### 管理後台

新舊帳號預設皆為一般使用者。首次部署後，先註冊或確認一個由站長本人持有的帳號，核對名稱，再選擇一種方式設定第一位超級管理員。指令使用與應用程式相同的 `DB_DIALECT`、`DATABASE_URL`，直接用 Node 執行時需先將環境變數匯出至 shell。

```bash
# 原始碼環境，初始化指令需 Node.js 22.6 或更新版本
npm run admin:init -- "已註冊的站長帳號"

# 使用本專案的 Docker Compose
docker compose exec app node --experimental-strip-types lib/bootstrap-admin.mjs "已註冊的站長帳號"
```

初始化只允許執行成功一次，會撤銷該帳號原有的登入工作階段。請重新登入，從帳號選單進入「管理後台」或開啟 `/admin`。請保管好站長密碼，後台不提供超級管理員的降級、停權、刪除或密碼重設。

- 管理員能檢視帳號和戰報清單、停用或恢復一般帳號、強制登出、撤銷分享及查詢操作紀錄。後台不顯示私人戰報明細、備註、分享網址或密碼。
- 停用會登出所有裝置並永久撤銷該帳號目前的分享連結，保留戰報和分團。恢復帳號後需自行重新分享。
- 只有超級管理員能變更管理員資格、簽發一般帳號的重設碼或變更系統設定。這些操作需要再次輸入管理員密碼。管理帳號須先降為一般帳號才能自行刪除。
- 簽發重設碼前，請先核實持有人身分。重設碼只顯示一次，需私下交付，15 分鐘內可在登入頁選「使用重設碼」設定新密碼。重新簽發會取代舊碼。請勿將密碼、重設碼或分享網址填入操作原因。
- 預設開放註冊、維護關閉、每帳號場次不限、CSV 上限 5 MB。可將檔案上限設為 1–5 MB，場次上限設為 0–100,000（0 表示不限）。場次限制只套用至新增，檔案大小限制也適用於重新上傳。
- 維護期間暫停註冊、一般使用者存取及所有公開分享頁。管理人員仍可登入。結束維護後，未過期的登入工作階段及未撤銷的分享恢復可用。

### 職業管理

超級管理員可在 `/admin?tab=classes` 新增、編輯、啟用或停用職業。儲存時需要再次輸入密碼並填寫原因，變更會記入操作紀錄。內建 11 個職業無需另外匯入。

- 職業名稱及別名各限 20 字，別名最多 20 個。改名時自動保留舊名為別名。不同職業不可重複使用同一個名稱或別名，停用中的職業也會保留名稱。
- 別名共用圖示、顯示順序和專屬統計。既有戰報依 CSV 原始名稱顯示及分組，保留原始資料。職業統計和職業篩選選單按顯示順序排列，數字越小越前面。總覽的職業構成仍按人數排序。
- 專屬統計可選無、化羽/清泉或焚骨，適用於職業與玩家詳情中的同職業比較。停用設定或無法辨識職業時，保留戰報紀錄，使用斗笠圖示及通用指標。
- 可上傳靜態 PNG 或 WebP，限 512 KB、長寬各不超過 2048 像素。系統會等比例縮至 96 × 96 範圍內，轉成 WebP 存入資料庫。圖示可公開讀取，更換後會使用新網址。還原後使用內建圖示或斗笠。

### 切換資料庫（SQLite／MySQL／PostgreSQL）

同一份程式碼透過環境變數切換資料庫，資料表會在首次啟動時自動建立（可參考 `.env.example`）：

| 資料庫 | `DB_DIALECT` | `DATABASE_URL` |
|---|---|---|
| SQLite（預設） | `sqlite` | 可省略；或指定檔案路徑如 `./data/app.db` |
| MySQL 8 / MariaDB | `mysql` | `mysql://user:password@host:3306/dbname` |
| PostgreSQL | `postgres` | `postgres://user:password@host:5432/dbname` |

```bash
DB_DIALECT=postgres DATABASE_URL=postgres://app:app@localhost:5432/app npm start
```

- MySQL 請以 `utf8mb4` 建立資料庫（中文玩家名稱、表情符號才不會亂碼）
- 三種資料庫的 schema 完全相同，但**不會自動搬移既有資料**；換資料庫等於從空資料庫開始

### Docker

```bash
docker compose up -d --build
```

- 服務跑在 `http://localhost:3001`
- 預設 SQLite，資料庫持久化於 named volume `app-data`；想直接對應主機目錄，將 `docker-compose.yml` 的 volume 改為 `./data:/app/data`
- 要改用 MySQL／PostgreSQL：在 `.env` 設定 `DB_DIALECT` 與 `DATABASE_URL`，並解開 `docker-compose.yml` 內對應的 `db` 服務範例註解
- 映像為多階段建置（standalone 輸出），以非 root 使用者執行，內建 healthcheck

### 自動部署到 Oracle Cloud（OCI ARM64）

`.github/workflows/ci.yml` 在 `push` 到 `main` 且 CI（lint、單元測試、build）通過後，會自動於原生 ARM64 runner 建置 `linux/arm64` 映像推送至 GitHub Container Registry（GHCR），並透過 SSH 連線至 OCI 主機執行 `docker compose pull` 與更新容器（亦可在 Actions 頁面手動觸發）。

1. **在 OCI 主機完成一次性初始化**（假設部署目錄為 `~/soj-gl-analysis`）：
   - 確認部署目錄的 `docker-compose.yml` 已更新到最新版（`image: ${APP_IMAGE:-ghcr.io/d1074181045/soj-gl-analysis:latest}`，若為 git clone 直接執行一次 `git pull` 即可）。
   - 若使用 MySQL／PostgreSQL，可繼續保留你的 `docker-compose.override.yml`（已加入 `.gitignore`，不會被 CD 覆寫；CD 僅更新 `app` 容器，不會動到資料庫容器，也不需要額外建立 `.env`；只須確認 `docker-compose.override.yml` 沒有把 `app.image` 寫死成舊名稱）。
   - 確認該 SSH 帳號已加入 `docker` 群組（`sudo usermod -aG docker $USER`），且 OCI 安全清單／防火牆已放行對外埠（或透過 Nginx / Caddy 反向代理至 `127.0.0.1:3001`）。

2. **在 GitHub Repository → Settings → Secrets and variables → Actions 新增 Secrets**：

   | Secret | 必填 | 說明 |
   |---|---|---|
   | `OCI_HOST` | 是 | OCI 主機公網 IP 或網域 |
   | `OCI_USER` | 是 | SSH 登入帳號（Ubuntu 通常為 `ubuntu`、Oracle Linux 為 `opc`） |
   | `OCI_SSH_KEY` | 是 | 對應主機 `~/.ssh/authorized_keys` 的私鑰完整內容（含 `BEGIN`/`END` 行） |
   | `OCI_SSH_PORT` | 否 | SSH 連接埠，預設 `22` |
   | `OCI_DEPLOY_PATH` | 否 | 主機上 `docker-compose.yml` 所在目錄，預設 `~/soj-gl-analysis` |

   尚未設定 Secrets 時，`push` 到 `main` 仍會完成 CI 並推送 ARM64 映像至 GHCR，但會安全跳過 SSH 部署步驟。

## 結算 CSV 格式

遊戲匯出的結算檔為兩個幫會區塊，各自以「幫會名＋人數」列開頭，接著是欄位標題與每位玩家一列：

```csv
"我方幫會名","60"
"玩家名字","職業","擊敗","助攻","資源","對玩家傷害","對建築傷害","治療值","承受傷害","重傷","化羽/清泉","焚骨"
"玩家A","九靈","56","270","0","67991743","305843","4000","12850717","3","0","113"
...
"對方幫會名","56"
"玩家名字","職業",...
...
```

解析採逐行辨識（不依賴固定行號），編碼支援 UTF-8 與 GB18030。欄位語意：**重傷＝死亡次數**，KDA＝（擊敗＋助攻）÷ max(重傷, 1)。

## 開發驗證

本專案沒有單元測試，以兩個腳本做端對端驗證（需先起好伺服器）：

```bash
node scripts/seed-test.mjs
# 建立 testuser/test123456、匯入 repo 根目錄的範例 CSV、開啟一場分享（依 DB_DIALECT/DATABASE_URL 連線）
# 輸出 {sessionToken, shareToken, firstMatchId}

node scripts/ui-test.mjs <shareToken>
# Playwright 驅動系統 Chrome 跑完整 UI 流程（登入→戰報三分頁→玩家詳情→跨場比較→分享頁）
# 截圖輸出到 /tmp/shots/

node scripts/team-defaults-test.mjs
# 需先 npm run build；自動啟動獨立伺服器與暫存 SQLite，驗證歷史分團載入、統一配置、帳號隔離與舊 schema 升級
```

同一份分團測試也支援 MySQL／PostgreSQL，共用已完成的 production build。`TEST_DATABASE_URL` 必須指向**空的測試資料庫**；腳本會拒絕已有資料表的資料庫。可用 Docker 建立每次測試專用的資料庫：

```bash
docker run -d --rm --name team-test-mysql -p 127.0.0.1:33070:3306 \
  -e MYSQL_ROOT_PASSWORD=testroot -e MYSQL_USER=app -e MYSQL_PASSWORD=app -e MYSQL_DATABASE=team_test \
  mysql:8 --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci
docker run -d --rm --name team-test-postgres -p 127.0.0.1:54370:5432 \
  -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=team_test postgres:16-alpine

# 等兩個資料庫啟動完成後執行
DB_DIALECT=mysql TEST_DATABASE_URL=mysql://app:app@127.0.0.1:33070/team_test node scripts/team-defaults-test.mjs
DB_DIALECT=postgres TEST_DATABASE_URL=postgres://app:app@127.0.0.1:54370/team_test node scripts/team-defaults-test.mjs

# 清除本次測試容器及其資料；下次測試重新建立空容器
docker stop team-test-mysql team-test-postgres
```

執行 `seed-test.mjs` 驗證後可刪除測試帳號：`DELETE FROM users WHERE username='testuser'`（外鍵 cascade 會一併清除其場次資料）。

## 專案結構

```
app/            路由（dashboard、match/[id]、share/[token]、players、login、register）
components/     UI 元件（MatchView 戰報主元件、兩種詳情 modal、共用視覺化元件）
lib/            db（Kysely 連線＋跨方言 schema）、parse（CSV 解析）、actions（Server Actions）、
                auth（session）、data（查詢）、types、format
scripts/        seed-test / ui-test 驗證腳本
data/           SQLite 資料庫（預設方言時自動建立，gitignored）
```

更完整的架構說明見 repo 根目錄的 `CLAUDE.md`。
