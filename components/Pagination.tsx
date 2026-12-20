import Link from "next/link";

export type PageItem = number | "ellipsis";

// 產生精簡頁碼序列：總頁數 <= 7 全部顯示，其餘保留首尾與當前頁前後 1 頁，單一缺口直接補數字
export function getPageItems(current: number, total: number): PageItem[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const sorted = [
    ...new Set(
      [1, total, current - 1, current, current + 1].filter(
        (p) => p >= 1 && p <= total
      )
    ),
  ].sort((a, b) => a - b);

  const items: PageItem[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (i > 0) {
      const prev = sorted[i - 1];
      if (p - prev === 2) {
        items.push(prev + 1);
      } else if (p - prev > 2) {
        items.push("ellipsis");
      }
    }
    items.push(p);
  }
  return items;
}

export function dashboardPageHref(basePath: string, page: number): string {
  return page <= 1 ? basePath : `${basePath}?page=${page}`;
}

export default function Pagination({
  basePath,
  page,
  totalPages,
}: {
  basePath: string;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;

  const items = getPageItems(page, totalPages);
  const linkClass =
    "inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-bdr bg-surface px-3 text-ink2 hover:bg-wash";
  const disabledClass =
    "inline-flex h-9 items-center justify-center rounded-md border border-bdr px-3 text-muted opacity-60";

  return (
    <nav
      aria-label="分頁導覽"
      className="mt-5 flex flex-wrap items-center justify-center gap-1.5 text-sm tabular-nums"
    >
      {page > 1 ? (
        <Link href={dashboardPageHref(basePath, page - 1)} className={linkClass}>
          上一頁
        </Link>
      ) : (
        <span aria-disabled="true" className={disabledClass}>
          上一頁
        </span>
      )}

      {items.map((item, idx) =>
        item === "ellipsis" ? (
          <span
            key={`ellipsis-${idx}`}
            aria-hidden="true"
            className="inline-flex h-9 min-w-6 items-center justify-center text-muted"
          >
            …
          </span>
        ) : item === page ? (
          <span
            key={item}
            aria-current="page"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-md bg-accent px-3 font-medium text-white"
          >
            {item}
          </span>
        ) : (
          <Link
            key={item}
            href={dashboardPageHref(basePath, item)}
            className={linkClass}
          >
            {item}
          </Link>
        )
      )}

      {page < totalPages ? (
        <Link href={dashboardPageHref(basePath, page + 1)} className={linkClass}>
          下一頁
        </Link>
      ) : (
        <span aria-disabled="true" className={disabledClass}>
          下一頁
        </span>
      )}
    </nav>
  );
}
