import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import Navigation from "@/components/Navigation";
import { MountainMark } from "@/components/Icon";
import { getSiteSettings } from "@/lib/db";
import { isAdmin } from "@/lib/admin-policy";
import AccountMenu from "@/components/AccountMenu";

export const metadata: Metadata = {
  title: "幫會聯賽戰報",
  description: "逆水寒幫會聯賽結算視覺化",
  icons: {
    icon: [
      { url: "/icons/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/apple-touch-icon-180x180.png", sizes: "180x180", type: "image/png" },
  },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [user, settings] = await Promise.all([getCurrentUser(), getSiteSettings()]);
  const allowRegistration = !!settings.registration && !settings.maintenance;
  return (
    <html lang="zh-Hant" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <header className="border-b border-bdr bg-surface">
          <div className="site-width site-header">
            <Link href={user ? "/dashboard" : "/login"} className="brand">
              <MountainMark />幫會聯賽戰報
            </Link>
            {user && <Navigation />}
            <div className="ml-auto flex items-center gap-3">
              {user ? (
                <AccountMenu username={user.username} admin={isAdmin(user.role)} />
              ) : (
                <>
                  <Link href="/login" className="text-sm text-ink2 hover:text-ink">
                    登入
                  </Link>
                  {allowRegistration && <Link
                    href="/register"
                    className="rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:opacity-90"
                  >
                    註冊
                  </Link>}
                </>
              )}
            </div>
          </div>
        </header>
        {!!settings.maintenance && (
          <p className="border-b border-grid bg-surface p-3 text-center text-sm text-ink2" role="status">
            網站維護中，暫停一般使用者登入、註冊與戰報分享。
          </p>
        )}
        <main className="site-width flex-1 py-5 sm:py-7">
          {children}
        </main>
      </body>
    </html>
  );
}
