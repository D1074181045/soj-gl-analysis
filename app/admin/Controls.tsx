"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adminAction, type AdminResult } from "@/lib/admin-actions";
import { operations, requiresOwnerPassword, type Operation } from "@/lib/admin-policy";
import type { GameClass } from "@/lib/classIcons";
import ClassFields from "./ClassFields";
import type { getSiteSettings } from "@/lib/db";

type Props = {
  actions: Operation[];
  name: string;
  fields: Record<string, string>;
  shared?: number;
  classItem?: GameClass;
  settings?: Awaited<ReturnType<typeof getSiteSettings>>;
};

export default function Controls({ actions, name, fields, shared, settings, classItem }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [op, setOp] = useState(actions[0]);
  const [result, setResult] = useState<AdminResult>({});
  const [feedback, setFeedback] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const details: Record<Operation, string> = {
    disable: `停用後會登出所有裝置，撤銷目前的 ${shared} 個分享連結。戰報會保留。`,
    enable: "恢復登入權限。舊分享連結不會恢復。",
    signout: "登出此帳號的所有裝置並取消未使用的重設碼，仍可再次登入。",
    promote: "此帳號將可管理一般使用者及全站分享。所有裝置需重新登入。",
    demote: "移除後台權限，並登出此帳號的所有裝置。",
    reset: "請先核實帳號持有人身分。簽發後會登出所有裝置，舊重設碼失效。",
    revoke: "原分享連結將立即失效，保留上傳者的戰報。",
    editClass: "調整將套用至全站，保留戰報原始名稱與分組。",
    settings: "修改會立即套用至全站。維護期間僅管理人員可登入，所有分享頁暫停開放。",
  };

  const label = classItem ? (classItem.id ? "編輯職業" : "新增職業") : operations[op];
  const [formKey, setFormKey] = useState(0);

  function open() {
    setFeedback("");
    setResult({});
    dialog.current?.querySelector("form")?.reset();
    dialog.current?.showModal();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    data.set("operation", op);
    start(async () => {
      try {
        const next = await adminAction(data);
        setResult(next);
        if (!next.error && !next.code) {
          setFeedback(next.message ?? "");
          dialog.current?.close();
          router.refresh();
        }
      } catch {
        setResult({ error: "無法確認結果，請重新整理並查看操作紀錄。" });
      }
    });
  }

  return (
    <div className="admin-controls">
      {feedback && <span role="status" className="text-good">{feedback}</span>}
      {actions.length > 1 && (
        <select aria-label={`${name} 的操作`} value={op} onChange={e => { setFeedback(""); setOp(e.target.value as Operation); }}>
          {actions.map(a => <option key={a} value={a}>{operations[a]}</option>)}
        </select>
      )}
      <button type="button" className={classItem && !classItem.id ? "primary-action" : "outline-action"} onClick={open}>
        {actions.length > 1 ? "執行" : label}
      </button>
      <dialog className={classItem ? "admin-dialog class-dialog" : "admin-dialog"} ref={dialog} aria-label={label}
        onCancel={e => { if (pending) e.preventDefault(); }}
        onClose={() => { setFormKey(k => k + 1); setResult({}); dialog.current?.querySelector("form")?.reset(); }}>
        {result.code ? (
          <div className="grid gap-4">
            <h2>{name} 的一次性重設碼</h2>
            <p>請私下交給本人，於 15 分鐘內從登入頁「使用重設碼」設定新密碼。關閉後不再顯示。</p>
            <code className="select-all rounded-md bg-wash p-3 wrap-anywhere">{result.code}</code>
            <button className="outline-action justify-center" onClick={() => dialog.current?.close()}>關閉</button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={submit}>
            <h2>{label}</h2>
            <p className="text-ink2"><b className="text-ink">{name}</b> · {details[op]}</p>
            {classItem && <ClassFields item={classItem} key={formKey} />}
            {settings && (
              <>
                <label><input type="checkbox" name="registration" defaultChecked={!!settings.registration} /> 開放註冊</label>
                <label><input type="checkbox" name="maintenance" defaultChecked={!!settings.maintenance} /> 開啟維護模式</label>
                <label>CSV 上限（1–5 MB）<input type="number" name="upload_mb" min={1} max={5} required defaultValue={settings.upload_mb} /></label>
                <label>每帳號戰報上限（0 表示不限）<input type="number" name="match_limit" min={0} max={100000} required defaultValue={settings.match_limit} /></label>
              </>
            )}
            {requiresOwnerPassword(op) && (
              <label>你的管理員密碼<input type="password" name="password" required autoComplete="current-password" /></label>
            )}
            <label>操作原因<textarea name="reason" required maxLength={200} rows={2} placeholder="請勿填寫密碼或分享連結" /></label>
            <label><input type="checkbox" name="confirmed" required value="yes" /> 我已確認操作及影響範圍</label>
            {result.error && <p role="alert" className="text-bad">{result.error}</p>}
            <div className="flex justify-end gap-3">
              <button className="outline-action" disabled={pending} type="button" onClick={() => dialog.current?.close()}>取消</button>
              <button className="primary-action" disabled={pending}>{pending ? "處理中…" : "確認操作"}</button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
