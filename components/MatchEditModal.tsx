"use client";

import { useActionState, useEffect, useState } from "react";
import type { MatchSummary } from "@/lib/types";
import { updateMatchAction } from "@/lib/actions";
import type { ActionState } from "@/lib/actions";

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function localInputToUtcIso(localValue: string): string {
  if (!localValue) return "";
  const d = new Date(localValue);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export default function MatchEditModal({
  match,
  onClose,
}: {
  match: MatchSummary;
  onClose: () => void;
}) {
  const [playedAtLocal, setPlayedAtLocal] = useState(() =>
    toLocalDateTimeInput(match.playedAt)
  );
  const [state, formAction, pending] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const res = await updateMatchAction(prev, formData);
      if (res.ok) onClose();
      return res;
    },
    {}
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:py-10"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-match-title"
        className="w-full max-w-xl rounded-xl border border-bdr bg-surface p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="edit-match-title" className="text-lg font-semibold">
              編輯場次
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              編輯內容不會更動分享連結網址與本場分團設定。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="rounded-md border border-bdr px-2.5 py-1 text-sm hover:bg-wash cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="id" value={match.id} />
          <input
            type="hidden"
            name="playedAtIso"
            value={localInputToUtcIso(playedAtLocal)}
          />

          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            場次標題
            <input
              name="title"
              defaultValue={match.title}
              maxLength={60}
              required
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm text-ink2">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2 rounded-full bg-ally" />
                我方幫會名稱
              </span>
              <input
                name="allyName"
                defaultValue={match.allyName}
                maxLength={40}
                required
                className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-ink2">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2 rounded-full bg-enemy" />
                對方幫會名稱
              </span>
              <input
                name="enemyName"
                defaultValue={match.enemyName}
                maxLength={40}
                required
                className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5 text-sm text-ink2">
            <label htmlFor="played-at-input">
              比賽日期時間（可留空，預設依上傳時間排序）
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="played-at-input"
                type="datetime-local"
                value={playedAtLocal}
                onChange={(e) => setPlayedAtLocal(e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              />
              {playedAtLocal && (
                <button
                  type="button"
                  onClick={() => setPlayedAtLocal("")}
                  className="rounded-md border border-bdr px-3 py-2 text-xs text-ink2 hover:bg-wash cursor-pointer"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            <span>
              備註 <span className="text-xs text-muted">（選填，同步顯示於公開分享頁）</span>
            </span>
            <textarea
              name="note"
              defaultValue={match.note ?? ""}
              maxLength={1000}
              rows={3}
              placeholder="例如：對手重點陣容、戰術檢討或勝負結果…"
              className="resize-y rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            重新上傳 CSV 覆蓋數據（選填）
            <input
              type="file"
              name="file"
              accept=".csv,text/csv"
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-wash file:px-2 file:py-1 file:text-ink2"
            />
            <span className="text-xs text-muted">
              留空不變更。上傳後僅覆蓋玩家數值與雙方人數，保留上方標題、幫會名稱、分享連結與本場分團設定。
            </span>
          </label>

          {state.error && <p className="text-sm text-bad">{state.error}</p>}

          <div className="mt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-bdr px-4 py-2 text-sm text-ink2 hover:bg-wash cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {pending ? "儲存中…" : "儲存變更"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
