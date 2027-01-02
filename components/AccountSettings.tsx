"use client";

import LocalTime from "./LocalTime";
import { useActionState, useState, useTransition } from "react";
import type { AccountInfo } from "@/lib/data";
import {
  changePasswordAction,
  changeUsernameAction,
  deleteAccountAction,
  revokeOtherSessionsAction,
} from "@/lib/actions";
import type { ActionState } from "@/lib/actions";
import { fmtInt } from "@/lib/format";
import { StatTile } from "./viz";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p className="text-sm text-bad">{state.error}</p>;
  if (state.message) return <p className="text-sm text-good">{state.message}</p>;
  return null;
}

export default function AccountSettings({ info, canDelete }: { info: AccountInfo; canDelete: boolean }) {
  const [usernameState, usernameAction, usernamePending] = useActionState(
    changeUsernameAction,
    {}
  );
  const [passwordState, passwordAction, passwordPending] = useActionState(
    changePasswordAction,
    {}
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteAccountAction,
    {}
  );
  const [sessionState, setSessionState] = useState<ActionState>({});
  const [revoking, startRevoke] = useTransition();

  const otherSessions = Math.max(info.activeSessions - 1, 0);

  const handleRevokeOthers = () => {
    setSessionState({});
    startRevoke(async () => {
      const res = await revokeOtherSessionsAction();
      setSessionState(res);
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <header className="landscape page-intro">
        <h1 className="text-xl font-semibold">帳號設定</h1>
        <p className="mt-1 text-sm text-ink2">
          檢視帳號資訊、修改帳號名稱或密碼，以及管理登入中的裝置。
        </p>
      </header>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <h2 className="mb-3 font-semibold">帳號資訊</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="帳號名稱" value={<span className="wrap-anywhere">{info.username}</span>} />
          <StatTile label="已上傳場次" value={fmtInt(info.matchCount)} />
          <StatTile
            label="有效登入裝置"
            value={fmtInt(info.activeSessions)}
            sub="含目前裝置"
          />
          <StatTile label="建立時間" value={<LocalTime iso={info.createdAt} dateOnly />} />
        </div>
      </section>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <h2 className="mb-1 font-semibold">修改帳號名稱</h2>
        <p className="mb-4 text-xs text-muted">
          帳號名稱長度為 3–20 字元，改名不會影響既有的場次、分團與分享連結。
        </p>
        <form action={usernameAction} className="flex flex-col gap-3 sm:max-w-sm">
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            新帳號名稱
            <input
              key={info.username}
              name="username"
              defaultValue={info.username}
              minLength={3}
              maxLength={20}
              required
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>
          <Feedback state={usernameState} />
          <div>
            <button
              type="submit"
              disabled={usernamePending}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {usernamePending ? "儲存中…" : "儲存帳號名稱"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <h2 className="mb-1 font-semibold">修改密碼</h2>
        <p className="mb-4 text-xs text-muted">
          密碼至少需要 6 個字元；更新成功後將自動登出其他裝置，僅保留目前裝置的登入狀態。
        </p>
        <form action={passwordAction} className="flex flex-col gap-3 sm:max-w-sm">
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            目前密碼
            <input
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              required
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            新密碼
            <input
              type="password"
              name="newPassword"
              autoComplete="new-password"
              minLength={6}
              required
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            確認新密碼
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              minLength={6}
              required
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>
          <Feedback state={passwordState} />
          <div>
            <button
              type="submit"
              disabled={passwordPending}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {passwordPending ? "更新中…" : "更新密碼"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <h2 className="mb-1 font-semibold">登入工作階段</h2>
        <p className="mb-4 text-sm text-ink2 tabular-nums">
          目前共有 <span className="font-medium text-ink">{info.activeSessions}</span>{" "}
          個有效登入工作階段（除本機外另有{" "}
          <span className="font-medium text-ink">{otherSessions}</span> 個）。
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={revoking || otherSessions === 0}
            onClick={handleRevokeOthers}
            className="rounded-md border border-bdr bg-page px-4 py-2 text-sm text-ink hover:bg-wash disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {revoking ? "登出中…" : "登出所有其他裝置"}
          </button>
          <Feedback state={sessionState} />
        </div>
      </section>

      {canDelete && <section className="rounded-xl border border-bad/40 bg-surface p-5">
        <h2 className="mb-1 font-semibold text-bad">刪除帳號</h2>
        <p className="mb-4 text-xs text-ink2">
          此操作會永久刪除你的帳號以及所有場次、玩家數據、分團設定與公開分享連結，無法復原。
        </p>
        <form action={deleteAction} className="flex flex-col gap-3 sm:max-w-sm">
          <label className="flex flex-col gap-1.5 text-sm text-ink2">
            輸入目前密碼以確認
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              className="rounded-md border border-bdr bg-page px-3 py-2 text-sm text-ink outline-none focus:border-bad"
            />
          </label>
          <label className="flex items-start gap-2 text-sm text-ink2 cursor-pointer">
            <input type="checkbox" name="confirm" className="mt-1" required />
            <span>我了解刪除帳號後所有資料將永久消失，無法復原。</span>
          </label>
          <Feedback state={deleteState} />
          <div>
            <button
              type="submit"
              disabled={deletePending}
              className="rounded-md bg-bad px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {deletePending ? "刪除中…" : "永久刪除帳號"}
            </button>
          </div>
        </form>
      </section>}
    </div>
  );
}
