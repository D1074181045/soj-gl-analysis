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
      <UploadForm />
      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">
            我的場次{total > 0 && `（${total}）`}
          </h2>
          {totalPages > 1 && (
            <p className="text-xs text-muted tabular-nums">
              第 {page} / {totalPages} 頁 · 顯示第 {start}–{end} 筆
            </p>
          )}
        </div>
        {total === 0 ? (
          <p className="rounded-xl border border-dashed border-baseline p-8 text-center text-sm text-muted">
            尚未上傳任何幫戰結算，請從上方上傳 CSV 檔案。
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-3">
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
