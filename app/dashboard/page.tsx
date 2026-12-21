import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getUserMatchesPage } from "@/lib/data";
import UploadForm from "@/components/UploadForm";
import MatchCard from "@/components/MatchCard";
import Pagination, { dashboardPageHref } from "@/components/Pagination";

const PAGE_SIZE = 10;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const rawPage = Array.isArray(params.page) ? params.page[0] : params.page;
  const parsedPage = rawPage && /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const requestedPage = parsedPage >= 1 ? parsedPage : 1;

  const { matches, total, page, pageSize, totalPages } =
    await getUserMatchesPage(user.id, requestedPage, PAGE_SIZE);

  // 頁碼無效或超出總頁數（例如刪除最後一頁的最後一筆）時導回合法頁
  if (
    rawPage !== undefined &&
    (String(page) !== rawPage || requestedPage !== page)
  ) {
    redirect(dashboardPageHref("/dashboard", page));
  }

  const start = (page - 1) * pageSize + 1;
  const end = start + matches.length - 1;

  return (
    <div className="flex flex-col gap-6">
      <header className="landscape dashboard-hero">
        <h1>我的場次</h1>
        <p>逆水寒・幫會聯賽戰報</p>
        <UploadForm />
      </header>
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-3 font-semibold">
            歷史戰報
            <span className="rounded-full border border-bdr bg-surface px-3 py-1 font-sans text-xs font-normal text-ink2">
              共 {total} 場
            </span>
          </h2>
          {totalPages > 1 ? (
            <p className="text-xs text-muted tabular-nums">
              第 {page} / {totalPages} 頁 · 顯示第 {start}–{end} 筆
            </p>
          ) : total > 0 && (
            <p className="text-sm text-ink2">依比賽或上傳時間排序</p>
          )}
        </div>
        {total === 0 ? (
          <p className="rounded-xl border border-dashed border-baseline p-8 text-center text-sm text-muted">
            尚未上傳任何幫戰結算，請從上方上傳 CSV 檔案。
          </p>
        ) : (
          <>
            <div className="history rounded-xl border border-bdr bg-surface">
              <div className="history-row history-heading" aria-hidden="true">
                <span>場次名稱</span>
                <span>比賽時間</span>
                <span>對戰幫會</span>
                <span>分享狀態</span>
                <span className="text-center">操作</span>
              </div>
              {matches.map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
            </div>
            <Pagination
              basePath="/dashboard"
              page={page}
              totalPages={totalPages}
            />
          </>
        )}
      </section>
    </div>
  );
}
