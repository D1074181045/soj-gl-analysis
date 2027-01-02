import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // 保留 multipart 表單額外空間，檔案本身仍由站務設定限制在 1–5 MB。
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  serverExternalPackages: ["better-sqlite3", "mysql2", "pg"],
  async rewrites() {
    // iOS 可依尺寸或舊版檔名尋找主畫面圖示。直接回傳同一張不透明 PNG。
    return [
      "/apple-touch-icon-180x180.png",
      "/apple-touch-icon-precomposed.png",
      "/apple-touch-icon-180x180-precomposed.png",
    ].map((source) => ({ source, destination: "/apple-touch-icon.png" }));
  },
};

export default nextConfig;
