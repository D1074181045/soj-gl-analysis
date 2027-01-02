import crypto from "node:crypto";
import { cookies } from "next/headers";
import { isAdmin } from "./admin-policy";
import type { Kysely } from "kysely";
import db, { lockAccount, ready, type Role, type Database } from "./db";

const SESSION_COOKIE = "session";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: number;
  username: string;
  role: Role;
}

export async function createSession(userId: number, hash: string, role: Role): Promise<boolean> {
  await ready();
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_DAYS * 86400 * 1000;
  const created = await db.transaction().execute(async tx => {
    const user = await lockAccount(tx, userId);
    if (!user || user.disabled || user.password_hash !== hash || user.role !== role) return false;
    await tx.insertInto("sessions").values({ token, user_id: userId, expires_at: expiresAt }).execute();
    return true;
  });
  if (!created) return false;
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return true;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  await ready(); // 每個頁面都會經過這裡：確保 schema 已建立/遷移
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return sessionUser(db, token);
}

// 管理操作可在寫入交易內重新檢查登入狀態與角色。
export async function sessionUser(conn: Kysely<Database>, token: string) {
  await ready();
  const row = await conn
    .selectFrom("sessions as s")
    .innerJoin("users as u", "u.id", "s.user_id")
    .crossJoin("site_settings as cfg")
    .select(["u.id as id", "u.username as username", "u.role", "s.expires_at as expiresAt", "cfg.maintenance"])
    .where("cfg.id", "=", 1)
    .where("u.disabled", "=", 0)
    .where("s.token", "=", token)
    .executeTakeFirst();
  if (!row) return null;
  if (Number(row.expiresAt) < Date.now()) {
    await conn.deleteFrom("sessions").where("token", "=", token).execute();
    return null;
  }
  if (row.maintenance && !isAdmin(row.role)) return null;
  return { id: row.id, username: row.username, role: row.role };
}

export async function getSessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await ready();
    await db.deleteFrom("sessions").where("token", "=", token).execute();
  }
  store.delete(SESSION_COOKIE);
}
