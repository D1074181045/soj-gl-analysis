"use server";

import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import type { Transaction } from "kysely";
import db, { getSiteSettings, lockAccount, ready, type Database } from "./db";
import { getSessionToken, sessionUser, type SessionUser } from "./auth";
import { saveClass } from "./class-data";
import { accountOperations, isAdmin, operations, requiresOwnerPassword, type Operation } from "./admin-policy";

export type AdminResult = { error?: string; message?: string; code?: string };
type Tx = Transaction<Database>;

const digest = (code: string) => crypto.createHash("sha256").update(code).digest("hex");
const denied = { error: "權限不足或登入已失效" };
const stale = { error: "資料已變更，請重新整理後再試" };

function integer(data: FormData, name: string) {
  const raw = String(data.get(name) ?? "");
  return /^\d{1,10}$/.test(raw) && Number(raw) <= 2147483647 ? Number(raw) : -1;
}

async function saveSettings(tx: Tx, data: FormData) {
  const upload_mb = integer(data, "upload_mb");
  const match_limit = integer(data, "match_limit");
  if (upload_mb < 1 || upload_mb > 5 || match_limit < 0 || match_limit > 100000) return null;
  const registration = Number(data.get("registration") === "on");
  const maintenance = Number(data.get("maintenance") === "on");
  const result = await tx.updateTable("site_settings")
    .set(eb => ({ registration, maintenance, upload_mb, match_limit, version: eb("version", "+", 1) }))
    .where("id", "=", 1).where("version", "=", integer(data, "version")).executeTakeFirst();
  if (!Number(result.numUpdatedRows)) return null;
  return [
    registration ? "開放註冊" : "關閉註冊", maintenance ? "維護中" : "正常服務",
    `CSV ${upload_mb} MB`, match_limit ? `每帳號 ${match_limit} 場` : "場次不限",
  ].join("、");
}

async function manage(
  tx: Tx, actor: SessionUser, op: Operation, reason: string, data: FormData,
): Promise<AdminResult> {
  if (requiresOwnerPassword(op)) {
    if (actor.role !== "superadmin") return denied;
    const user = await tx.selectFrom("users").select("password_hash").where("id", "=", actor.id).executeTakeFirstOrThrow();
    if (!bcrypt.compareSync(String(data.get("password") ?? ""), user.password_hash)) {
      return { error: "請確認你的管理員密碼" };
    }
  }
  let target: string;
  let code: string | undefined;
  if (op === "settings") {
    const summary = await saveSettings(tx, data);
    if (!summary) return { error: "設定值無效或版本已過期，請重新整理後再試" };
    target = summary;
  } else if (op === "editClass") {
    const result = await saveClass(tx, data);
    if ("error" in result) return result;
    target = result.target;
  } else if (op === "revoke") {
    const publicId = String(data.get("target") ?? "");
    const match = await tx.selectFrom("matches as m").innerJoin("users as u", "u.id", "m.user_id")
      .select(["m.title", "m.share_token", "u.username"])
      .where("m.public_id", "=", publicId).executeTakeFirst();
    if (!match?.share_token || digest(match.share_token) !== data.get("revision")) return stale;
    const result = await tx.updateTable("matches").set({ share_token: null })
      .where("public_id", "=", publicId).where("share_token", "=", match.share_token).executeTakeFirst();
    if (!Number(result.numUpdatedRows)) return stale;
    target = `${match.username}／${match.title.slice(0, 100)}（${publicId}）`;
  } else {
    const id = integer(data, "target");
    const user = await lockAccount(tx, id);
    if (!user || user.username !== data.get("username") || user.role !== data.get("role")) return stale;
    if (!accountOperations(actor, user).includes(op)) return denied;
    target = user.username;
    const changes = {
      disable: { disabled: 1 }, enable: { disabled: 0 },
      promote: { role: "admin" }, demote: { role: "user" },
    } as const;
    if (op !== "reset" && op !== "signout") {
      await tx.updateTable("users").set(changes[op]).where("id", "=", id).execute();
    }
    await tx.deleteFrom("sessions").where("user_id", "=", id).execute();
    await tx.deleteFrom("password_resets").where("user_id", "=", id).execute();
    if (op === "disable") {
      const revoked = await tx.updateTable("matches").set({ share_token: null })
        .where("user_id", "=", id).where("share_token", "is not", null).executeTakeFirst();
      target += `（撤銷 ${Number(revoked.numUpdatedRows)} 個分享）`;
    }
    if (op === "reset") {
      code = crypto.randomBytes(24).toString("base64url");
      await tx.insertInto("password_resets").values({
        user_id: id, digest: digest(code), expires_at: Date.now() + 15 * 60_000,
      }).execute();
    }
  }
  await tx.insertInto("admin_log").values({
    actor: actor.username, operation: operations[op], target, reason,
  }).execute();
  return { message: `已完成「${operations[op]}」`, code };
}

export async function adminAction(data: FormData): Promise<AdminResult> {
  const token = await getSessionToken();
  const op = String(data.get("operation") ?? "");
  if (!token || !Object.hasOwn(operations, op)) return denied;
  const reason = String(data.get("reason") ?? "").trim();
  if (!reason || reason.length > 200 || data.get("confirmed") !== "yes") {
    return { error: "請填寫操作原因（1–200 字）並確認操作" };
  }
  await ready();
  const current = await sessionUser(db, token);
  if (!current || !isAdmin(current.role)) return denied;
  const result = await db.transaction().execute(async tx => {
    // 先取得單一設定列的寫入鎖，避免兩個管理動作同時依舊權限執行。
    await tx.updateTable("site_settings").set({ id: 1 }).where("id", "=", 1).execute();
    const actor = await sessionUser(tx, token);
    if (!actor || !isAdmin(actor.role)) return denied;
    return manage(tx, actor, op as Operation, reason, data);
  });
  if (!result.error) {
    revalidatePath("/admin");
    if (op === "settings") revalidatePath("/", "layout");
    if (op === "disable" || op === "revoke" || op === "editClass") {
      revalidatePath("/share/[token]", "page");
      revalidatePath("/match/[id]", "page");
      revalidatePath("/dashboard");
      revalidatePath("/players");
      revalidatePath("/teams");
    }
  }
  return result;
}

export async function redeemResetCode(_prev: AdminResult, data: FormData): Promise<AdminResult> {
  const code = String(data.get("code") ?? "").trim();
  const password = String(data.get("password") ?? "");
  const invalid = { error: "重設碼無效或已過期" };
  if (password.length < 6 || Buffer.byteLength(password) > 72 || password !== data.get("confirm")) {
    return { error: "兩次密碼必須相同，至少 6 個字元且不超過 72 位元組" };
  }
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) return invalid;
  if ((await getSiteSettings()).maintenance) return { error: "網站維護中" };
  const hash = digest(code);
  const reset = await db.selectFrom("password_resets").select("user_id")
    .where("digest", "=", hash).where("expires_at", ">", Date.now()).executeTakeFirst();
  if (!reset) return invalid;
  const nextHash = await bcrypt.hash(password, 10);
  return db.transaction().execute(async tx => {
    const account = await lockAccount(tx, reset.user_id);
    if (!account || account.disabled || account.role !== "user") return invalid;
    const used = await tx.deleteFrom("password_resets").where("digest", "=", hash)
      .where("user_id", "=", reset.user_id).where("expires_at", ">", Date.now()).executeTakeFirst();
    if (!Number(used.numDeletedRows)) return invalid;
    const result = await tx.updateTable("users").set({ password_hash: nextHash })
      .where("id", "=", reset.user_id).where("role", "=", "user").where("disabled", "=", 0).executeTakeFirst();
    if (!Number(result.numUpdatedRows)) return invalid;
    await tx.deleteFrom("sessions").where("user_id", "=", reset.user_id).execute();
    return { message: "密碼已更新，請使用新密碼登入。" };
  });
}
