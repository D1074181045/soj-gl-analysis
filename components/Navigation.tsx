"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const current = pathname.startsWith("/match/") ? "/dashboard" : pathname;
  return (
    <nav aria-label="主要導覽" className={onNavigate ? "mobile-links" : "site-links"}>
      {[
        ["/dashboard", "我的場次"],
        ["/teams", "陣容配置"],
        ["/players", "玩家跨場比較"],
      ].map(([href, label]) => (
        <Link key={href} href={href} onClick={onNavigate}
          aria-current={current === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
