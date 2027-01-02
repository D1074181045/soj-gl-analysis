import { getClasses } from "./class-data";
import crypto from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { sql } from "kysely";
import db, { getSiteSettings, ready, toIso } from "./db";
import { getCurrentUser } from "./auth";
import { isAdmin, operations } from "./admin-policy";
import { likePattern } from "./data";

export const sections = {
  overview: "站務總覽", users: "帳號管理", matches: "戰報與分享",
  logs: "操作紀錄", classes: "職業管理", settings: "系統設定",
};
export type Section = keyof typeof sections;
export const filters = {
  users: { active: "正常", disabled: "已停用", staff: "管理人員" },
  matches: { shared: "分享中", private: "未分享" },
  logs: { ...operations, bootstrap: "初始化超級管理員" },
};

async function totals() {
  const [users, matches] = await Promise.all([
    db.selectFrom("users").select(eb => [
      eb.fn.countAll().as("total"), eb.fn.sum("disabled").as("disabled"),
    ]).executeTakeFirstOrThrow(),
    db.selectFrom("matches").select(eb => [
      eb.fn.countAll().as("total"), eb.fn.count("share_token").as("shared"),
    ]).executeTakeFirstOrThrow(),
  ]);
  return { users: Number(users.total), disabled: Number(users.disabled),
    matches: Number(matches.total), shared: Number(matches.shared) };
}

function pageInfo(count: unknown, requested: number, size: number) {
  const total = Number(count);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(totalPages, requested);
  return { total, page, totalPages, offset: (page - 1) * size };
}

async function users(pattern: string, filter: string, requested: number) {
  let query = db.selectFrom("users as u");
  if (pattern) query = query.where(sql<boolean>`lower(u.username) like ${pattern} escape '!'`);
  if (filter === "staff") query = query.where("u.role", "in", ["admin", "superadmin"]);
  if (filter === "active" || filter === "disabled") {
    query = query.where("u.disabled", "=", Number(filter === "disabled"));
  }
  const count = await query.select(eb => eb.fn.countAll().as("total")).executeTakeFirstOrThrow();
  const info = pageInfo(count.total, requested, 10);
  const rows = await query.select(["u.id", "u.username", "u.role", "u.disabled", "u.created_at"])
    .select(eb => [
      eb.selectFrom("matches").whereRef("user_id", "=", "u.id")
        .select(e => e.fn.countAll().as("n")).as("matches"),
      eb.selectFrom("matches").whereRef("user_id", "=", "u.id")
        .select(e => e.fn.count("share_token").as("n")).as("shared"),
    ])
    .orderBy("u.id", "desc").offset(info.offset).limit(10).execute();
  return { ...info, rows: rows.map(r => ({
    ...r, created_at: toIso(r.created_at), matches: Number(r.matches), shared: Number(r.shared),
  })) };
}

async function matches(pattern: string, filter: string, requested: number, size: number) {
  let query = db.selectFrom("matches as m").innerJoin("users as u", "u.id", "m.user_id");
  if (pattern) query = query.where(sql<boolean>`(lower(m.title) like ${pattern} escape '!'
    or lower(u.username) like ${pattern} escape '!')`);
  if (filter === "shared") query = query.where("m.share_token", "is not", null);
  if (filter === "private") query = query.where("m.share_token", "is", null);
  const count = await query.select(eb => eb.fn.countAll().as("total")).executeTakeFirstOrThrow();
  const info = pageInfo(count.total, requested, size);
  const rows = await query.select(["m.public_id", "m.title", "m.created_at", "u.username", "m.share_token"])
    .orderBy("m.created_at", "desc").orderBy("m.id", "desc").offset(info.offset).limit(size).execute();
  // 只回傳分享狀態的版本指紋，操作舊頁面時不可撤銷後來新建的連結。
  return { ...info, rows: rows.map(({ share_token, ...r }) => ({
    ...r, created_at: toIso(r.created_at),
    revision: share_token ? crypto.createHash("sha256").update(share_token).digest("hex") : null,
  })) };
}

async function logs(pattern: string, filter: string, requested: number, size: number) {
  let query = db.selectFrom("admin_log");
  if (pattern) query = query.where(sql<boolean>`(lower(actor) like ${pattern} escape '!'
    or lower(target) like ${pattern} escape '!' or lower(reason) like ${pattern} escape '!')`);
  if (Object.hasOwn(filters.logs, filter)) {
    query = query.where("operation", "=", filters.logs[filter as keyof typeof filters.logs]);
  }
  const count = await query.select(eb => eb.fn.countAll().as("total")).executeTakeFirstOrThrow();
  const info = pageInfo(count.total, requested, size);
  const rows = await query.selectAll().orderBy("id", "desc").offset(info.offset).limit(size).execute();
  return { ...info, rows: rows.map(r => ({ ...r, created_at: toIso(r.created_at) })) };
}

export async function adminData(tab: Section, q: string, filter: string, page: number) {
  await ready();
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  if (!isAdmin(actor.role) || ((tab === "settings" || tab === "classes") && actor.role !== "superadmin")) notFound();
  const pattern = q ? likePattern(q) : "";
  const overview = tab === "overview";
  const [counts, accounts, reports, history, settings, classes] = await Promise.all([
    overview ? totals() : null,
    tab === "users" ? users(pattern, filter, page) : null,
    overview ? matches("", "", 1, 4) : tab === "matches" ? matches(pattern, filter, page, 10) : null,
    overview ? logs("", "", 1, 4) : tab === "logs" ? logs(pattern, filter, page, 10) : null,
    tab === "settings" ? getSiteSettings() : null,
    tab === "classes" ? getClasses() : null,
  ]);
  return { actor, counts, accounts, reports, history, settings, classes };
}
