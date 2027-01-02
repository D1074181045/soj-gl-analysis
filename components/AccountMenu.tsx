"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import Navigation from "./Navigation";
import Link from "next/link";
import { logoutAction } from "@/lib/actions";

export default function AccountMenu({ username, admin }: { username: string; admin: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`導覽與帳號選單，${username}`}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm text-ink2 hover:bg-wash hover:text-ink cursor-pointer"
      >
        <span className="md:hidden"><Icon name="menu" size={23} /></span>
        <span className="avatar" />
        <span className="hidden max-w-20 truncate md:block lg:max-w-36">{username}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`hidden md:block shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          className="absolute right-0 top-full z-40 mt-1.5 w-40 overflow-hidden rounded-lg border border-bdr bg-surface py-1 shadow-sm"
        >
          <div className="border-b border-grid pb-1 mb-1 md:hidden">
            <p className="truncate px-3.5 py-2 text-sm font-semibold">{username}</p>
            <Navigation onNavigate={() => setOpen(false)} />
          </div>
          {admin && (
            <Link href="/admin" onClick={() => setOpen(false)}
              className="block px-3.5 py-2 text-sm text-accent hover:bg-wash">
              管理後台
            </Link>
          )}
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="block px-3.5 py-2 text-sm text-ink2 hover:bg-wash hover:text-ink"
          >
            帳號設定
          </Link>
          <div className="my-1 border-t border-grid" />
          <form action={logoutAction}>
            <button
              type="submit"
              className="block w-full px-3.5 py-2 text-left text-sm text-ink2 hover:bg-wash hover:text-ink cursor-pointer"
            >
              登出
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
