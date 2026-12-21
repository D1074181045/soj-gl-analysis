"use client";

import { Icon } from "./Icon";
import { useActionState, useRef } from "react";
import { uploadMatchAction } from "@/lib/actions";

export default function UploadForm() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(uploadMatchAction, {});
  return (
    <>
      <button type="button" className="primary-action" onClick={() => dialog.current?.showModal()}>
        <Icon name="upload" />上傳幫戰結算 CSV
      </button>
      <dialog ref={dialog} aria-labelledby="upload-title"
        className="m-auto w-[min(92vw,27rem)] rounded-xl border border-bdr bg-surface p-6 text-ink shadow-xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="upload-title">上傳幫戰結算 CSV</h2>
          <button type="button" aria-label="關閉" className="size-9 rounded-md text-xl hover:bg-wash"
            onClick={() => dialog.current?.close()}>×</button>
        </div>
        <form action={formAction} className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            結算檔案（.csv）
            <input
              type="file"
              name="file"
              accept=".csv,text/csv"
              required
              className="w-full rounded-md border border-bdr bg-page px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-wash file:px-2 file:py-1 file:text-ink2"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            標題（可留空，預設為兩幫會名）
            <input
              name="title"
              maxLength={60}
              placeholder="例：第三週聯賽"
              className="w-full rounded-md border border-bdr bg-page px-3 py-2 text-sm outline-none focus:border-accent"
            />
          </label>
          <button
            disabled={pending}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {pending ? "解析中…" : "上傳並檢視"}
          </button>
        </form>
        {state.error && <p role="alert" className="mt-3 text-sm text-bad">{state.error}</p>}
      </dialog>
    </>
  );
}
