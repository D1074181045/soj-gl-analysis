# --- 安裝相依套件 ---
FROM node:22-alpine AS deps
WORKDIR /app
# better-sqlite3 在 Alpine/musl 環境無預編譯檔時需要 node-gyp 工具鏈
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
# playwright 僅供本機測試用，容器內不需下載瀏覽器
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci

# --- 建置 ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# --- 執行 ---
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# 修補基底套件安全更新、移除執行期不需要的套件管理器，並維持既有 UID/GID 1001
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
           /opt/yarn* \
           /usr/local/bin/npm \
           /usr/local/bin/npx \
           /usr/local/bin/corepack \
           /usr/local/bin/yarn \
           /usr/local/bin/yarnpkg \
 && addgroup -g 1001 -S nodejs \
 && adduser -u 1001 -S nextjs -G nodejs

# standalone 輸出已含追蹤過的 node_modules（包括 better-sqlite3 原生模組）
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# 容器內的站長初始化指令共用應用程式資料庫與遷移。
COPY --from=builder /app/lib/db.ts /app/lib/bootstrap-admin.mjs ./lib/
COPY --from=builder /app/node_modules/kysely ./node_modules/kysely

# SQLite 資料目錄（使用 SQLite 時再由 compose 或 docker run -v 掛載持久化，避免 MySQL/PG 產生匿名 volume）
RUN mkdir -p /app/data && chown nextjs:nodejs /app/data

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
