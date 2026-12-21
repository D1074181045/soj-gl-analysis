"use client";

import LocalTime from "./LocalTime";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { MatchSummary } from "@/lib/types";
import {
  deleteMatchAction,
  disableShareAction,
  enableShareAction,
} from "@/lib/actions";
import MatchEditModal from "./MatchEditModal";
import { Icon } from "./Icon";

export default function MatchCard({ match }: { match: MatchSummary }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [copyLabel, setCopyLabel] = useState("複製分享連結");
  const actions = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const href = `/match/${match.id}`;

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!actions.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function copyShareLink() {
    const url = `${window.location.origin}/share/${match.shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyLabel("已複製！");
      setTimeout(() => setCopyLabel("複製分享連結"), 1500);
    } catch {
      window.prompt("請複製分享連結", url);
    }
  }

  return (
    <article className="history-row">
      <div className="min-w-0">
        <Link className="font-semibold hover:text-accent" href={href}>{match.title}</Link>
        {match.note && (
          <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-ink2" title={match.note}>
            {match.note}
          </p>
        )}
      </div>
      <div className="history-date text-sm text-ink2 tabular-nums">
        {match.playedAt && <p><LocalTime iso={match.playedAt} /></p>}
        <p className={match.playedAt ? "mt-1 text-xs" : undefined}><LocalTime iso={match.createdAt} /> 上傳</p>
      </div>
      <div className="duel">
        <span className="guild ally">{match.allyName}<small>{match.allyCount} 人</small></span>
        <i>VS</i>
        <span className="guild enemy">{match.enemyName}<small>{match.enemyCount} 人</small></span>
      </div>
      <div className="history-status text-sm">
        {match.shareToken ? (
          <Link href={`/share/${match.shareToken}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
            <Icon name="share" size={15} />已分享
          </Link>
        ) : <span className="text-ink2">未分享</span>}
      </div>

      <div ref={actions} className="history-actions relative flex items-center justify-end gap-1">
        <Link href={href} className="outline-action">檢視<Icon name="right" size={14} /></Link>
        <button ref={trigger} type="button" aria-label={`更多操作，${match.title}`}
          className="grid size-9 place-items-center rounded-md hover:bg-wash"
          aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="more" size={20} />
        </button>
        {open && (
          <div className="match-actions absolute top-full right-0 z-20 w-40 rounded-lg border border-bdr bg-surface py-1 shadow-lg">
            <button onClick={() => { setOpen(false); setEditing(true); }}>編輯</button>
            {match.shareToken && <button onClick={copyShareLink}>{copyLabel}</button>}
            <form action={match.shareToken ? disableShareAction : enableShareAction}
              onSubmit={() => setOpen(false)}>
              <input type="hidden" name="id" value={match.id} />
              <button>{match.shareToken ? "取消分享" : "啟用分享"}</button>
            </form>
            <form action={deleteMatchAction} onSubmit={(e) => {
              if (!confirm(`確定要刪除「${match.title}」嗎？此動作無法復原。`)) e.preventDefault();
            }}>
              <input type="hidden" name="id" value={match.id} />
              <button className="border-t border-grid text-bad">刪除</button>
            </form>
          </div>
        )}
      </div>
      {editing && <MatchEditModal match={match} onClose={() => setEditing(false)} />}
    </article>
  );
}
