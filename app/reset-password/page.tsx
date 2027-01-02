"use client";

import Link from "next/link";
import { useActionState } from "react";
import { redeemResetCode } from "@/lib/admin-actions";

export default function ResetPasswordPage() {
  const [state, submit, pending] = useActionState(redeemResetCode, {});
  return (
    <div className="landscape auth-scene">
      <section className="auth-card rounded-xl border border-bdr bg-surface p-6 sm:p-8">
        <h1 className="mb-4 text-xl">重設密碼</h1>
        {state.message ? <p role="status">{state.message}</p> : (
          <form className="grid gap-4 text-sm" action={submit}>
            <p className="text-ink2">請向站長申請重設碼，核實身分後於 15 分鐘內使用。</p>
            {([["code", "重設碼"], ["password", "新密碼"], ["confirm", "確認新密碼"]] as const).map(([name, label]) => (
              <label key={name} className="grid gap-1">{label}
                <input type="password" autoComplete={name === "code" ? "one-time-code" : "new-password"}
                  required name={name} minLength={6} className="rounded-md border border-bdr bg-page p-2" />
              </label>
            ))}
            {state.error && <p role="alert" className="text-bad">{state.error}</p>}
            <button className="primary-action justify-center" disabled={pending}>重設密碼</button>
          </form>
        )}
        <Link className="mt-4 block text-sm text-accent" href="/login">返回登入</Link>
      </section>
    </div>
  );
}
