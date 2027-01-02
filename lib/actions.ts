"use server";

import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "kysely";
import type { ExpressionBuilder } from "kysely";
import db, {
  DIALECT,
  getSiteSettings,
  lockAccount,
  insertReturningId,
  newPublicId,
  ready,
  seedDefaultSubRoles,
  seedDefaultTeams,
  toDbTimestamp,
} from "./db";
import type { Database } from "./db";
import {
  clearSessionCookie,
  createSession,
  destroySession,
  getCurrentUser,
  getSessionToken,
} from "./auth";
import { isAdmin } from "./admin-policy";
import { decodeCsv, parseGuildWarCsv } from "./parse";
import { getUserSubRoles, getUserTeams } from "./data";
import { UNASSIGNED_LABEL } from "./types";
import type { TeamMap, UserSubRole, UserTeam } from "./types";

export interface ActionState {
  error?: string;
  message?: string;
  ok?: boolean;
}

export async function registerAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (username.length < 3 || username.length > 20) {
    return { error: "帳號長度需為 3–20 字元" };
  }
  if (password.length < 6) {
    return { error: "密碼至少需要 6 個字元" };
  }
  const settings = await getSiteSettings();
  if (settings.maintenance || !settings.registration) return { error: "目前暫停註冊" };
  const exists = await db
    .selectFrom("users")
    .select("id")
    .where("username", "=", username)
    .executeTakeFirst();
  if (exists) return { error: "此帳號已被註冊" };
  const hash = bcrypt.hashSync(password, 10);
  const userId = await insertReturningId("users", { username, password_hash: hash });
  await seedDefaultTeams(userId);
  await seedDefaultSubRoles(userId);
  if (!await createSession(userId, hash, "user")) return { error: "請重新登入" };
  redirect("/dashboard");
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  await ready();
  const row = await db
    .selectFrom("users")
    .select(["id", "password_hash as hash", "role", "disabled"])
    .where("username", "=", username)
    .executeTakeFirst();
  if (!row || row.disabled || !bcrypt.compareSync(password, row.hash)) {
    return { error: "帳號或密碼錯誤" };
  }
  if (!isAdmin(row.role) && (await getSiteSettings()).maintenance) {
    return { error: "網站維護中，請稍後再試" };
  }
  if (!await createSession(row.id, row.hash, row.role)) return { error: "請重新登入" };
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

export async function changeUsernameAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const username = String(formData.get("username") ?? "").trim();
  if (username.length < 3 || username.length > 20) {
    return { error: "帳號長度需為 3–20 字元" };
  }
  if (username === user.username) {
    return { ok: true, message: "帳號名稱未變更" };
  }

  await ready();
  const exists = await db
    .selectFrom("users")
    .select("id")
    .where("username", "=", username)
    .executeTakeFirst();
  if (exists && exists.id !== user.id) {
    return { error: "此帳號已被使用" };
  }

  await db
    .updateTable("users")
    .set({ username })
    .where("id", "=", user.id)
    .execute();

  revalidatePath("/", "layout");
  revalidatePath("/settings");
  return { ok: true, message: "帳號名稱已更新" };
}

export async function changePasswordAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!currentPassword) return { error: "請輸入目前密碼" };
  if (newPassword.length < 6) return { error: "新密碼至少需要 6 個字元" };
  if (newPassword !== confirmPassword) return { error: "兩次輸入的新密碼不一致" };
  if (newPassword === currentPassword) {
    return { error: "新密碼不可與目前密碼相同" };
  }

  await ready();
  const row = await db
    .selectFrom("users")
    .select("password_hash")
    .where("id", "=", user.id)
    .executeTakeFirst();
  if (!row || !bcrypt.compareSync(currentPassword, row.password_hash)) {
    return { error: "目前密碼錯誤" };
  }

  const nextHash = bcrypt.hashSync(newPassword, 10);
  const changed = await db.transaction().execute(async trx => {
    const result = await trx.updateTable("users").set({ password_hash: nextHash })
      .where("id", "=", user.id).where("password_hash", "=", row.password_hash)
      .where("disabled", "=", 0).executeTakeFirst();
    if (!Number(result.numUpdatedRows)) return false;
    await trx.deleteFrom("password_resets").where("user_id", "=", user.id).execute();
    return true;
  });
  if (!changed) return { error: "帳號狀態已變更，請重新登入" };

  // 修改密碼後自動登出其他裝置，僅保留目前登入裝置
  const currentToken = await getSessionToken();
  const now = Date.now();
  let revoked = 0;
  if (currentToken) {
    const res = await db
      .deleteFrom("sessions")
      .where("user_id", "=", user.id)
      .where("token", "!=", currentToken)
      .where("expires_at", ">=", now)
      .executeTakeFirst();
    revoked = Number(res.numDeletedRows ?? 0);
    await db
      .deleteFrom("sessions")
      .where("user_id", "=", user.id)
      .where("expires_at", "<", now)
      .execute();
  }

  revalidatePath("/settings");
  return {
    ok: true,
    message:
      revoked > 0
        ? `密碼已更新，並已自動登出其他 ${revoked} 個裝置`
        : "密碼已更新",
  };
}

export async function revokeOtherSessionsAction(): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await ready();

  const currentToken = await getSessionToken();
  const now = Date.now();
  let revoked = 0;
  if (currentToken) {
    const res = await db
      .deleteFrom("sessions")
      .where("user_id", "=", user.id)
      .where("token", "!=", currentToken)
      .where("expires_at", ">=", now)
      .executeTakeFirst();
    revoked = Number(res.numDeletedRows ?? 0);
    await db
      .deleteFrom("sessions")
      .where("user_id", "=", user.id)
      .where("expires_at", "<", now)
      .execute();
  }

  revalidatePath("/settings");
  return {
    ok: true,
    message:
      revoked > 0 ? `已登出其他 ${revoked} 個裝置` : "目前沒有其他登入中的裝置",
  };
}

export async function deleteAccountAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const password = String(formData.get("password") ?? "");
  const confirmed = formData.get("confirm") === "on";
  if (!confirmed) return { error: "請先勾選確認了解此動作無法復原" };
  if (!password) return { error: "請輸入目前密碼以確認刪除" };

  await ready();
  const row = await db
    .selectFrom("users")
    .select("password_hash")
    .where("id", "=", user.id)
    .executeTakeFirst();
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return { error: "密碼錯誤" };
  }

  const deleted = await db.deleteFrom("users").where("id", "=", user.id)
    .where("role", "=", "user").where("disabled", "=", 0).executeTakeFirst();
  if (!Number(deleted.numDeletedRows)) return { error: "管理帳號或已停用帳號無法自行刪除" };
  await clearSessionCookie();
  redirect("/login");
}

async function uploadError(file: File) {
  const { upload_mb } = await getSiteSettings();
  if (file.size > upload_mb * 1024 * 1024) return { error: `檔案過大（上限 ${upload_mb}MB）` };
}

export async function uploadMatchAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "請選擇要上傳的 CSV 檔案" };
  }
  const error = await uploadError(file);
  if (error) return error;

  let parsed;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    parsed = parseGuildWarCsv(decodeCsv(buf));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "CSV 解析失敗" };
  }

  const customTitle = String(formData.get("title") ?? "").trim();
  const title =
    customTitle || `${parsed.ally.guildName} vs ${parsed.enemy.guildName}`;

  await ready();
  const publicId = newPublicId();
  const failure = await db.transaction().execute(async (trx) => {
    // 序列化同帳號並行上傳，避免多個請求同時通過配額。
    const account = await lockAccount(trx, user.id);
    if (!account || account.disabled) return { error: "帳號已失效" };
    const { match_limit } = await trx.selectFrom("site_settings").select("match_limit")
      .where("id", "=", 1).executeTakeFirstOrThrow();
    if (match_limit) {
      const count = await trx.selectFrom("matches").select(eb => eb.fn.countAll().as("total"))
        .where("user_id", "=", user.id).executeTakeFirstOrThrow();
      if (Number(count.total) >= match_limit) return { error: `已達每帳號 ${match_limit} 場的上限` };
    }
    // 取得自增 id：Postgres 用 RETURNING，其餘用 insertId
    const insert = trx.insertInto("matches").values({
      public_id: publicId,
      user_id: user.id,
      title,
      ally_name: parsed.ally.guildName,
      ally_count: parsed.ally.memberCount,
      enemy_name: parsed.enemy.guildName,
      enemy_count: parsed.enemy.memberCount,
    });
    let id: number;
    if (DIALECT === "postgres") {
      const row = await insert.returning("id").executeTakeFirstOrThrow();
      id = Number(row.id);
    } else {
      const res = await insert.executeTakeFirstOrThrow();
      id = Number(res.insertId);
    }

    const rows = [parsed.ally, parsed.enemy].flatMap((section, side) =>
      section.players.map((p) => ({
        match_id: id,
        side,
        name: p.name,
        cls: p.cls,
        kills: p.kills,
        spring_consumed: p.springConsumed,
        assists: p.assists,
        resources: p.resources,
        player_damage: p.playerDamage,
        building_damage: p.buildingDamage,
        healing: p.healing,
        damage_taken: p.damageTaken,
        deaths: p.deaths,
        purify: p.purify,
        burn: p.burn,
      }))
    );
    // 分批插入，避免單一語句參數過多
    for (let i = 0; i < rows.length; i += 50) {
      await trx.insertInto("players").values(rows.slice(i, i + 50)).execute();
    }
  });

  if (failure) return failure;
  revalidatePath("/dashboard");
  redirect(`/match/${publicId}`);
}

// 以 public id 驗證擁有權，回傳內部 id（供關聯查詢）
async function requireOwnedMatch(userId: number, publicId: string): Promise<number> {
  const row = await db
    .selectFrom("matches")
    .select("id")
    .where("public_id", "=", publicId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (!row) throw new Error("找不到場次或無權限");
  return row.id;
}

export async function deleteMatchAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const publicId = String(formData.get("id") ?? "");
  const id = await requireOwnedMatch(user.id, publicId);
  await db.deleteFrom("matches").where("id", "=", id).execute();
  revalidatePath("/dashboard");
  revalidatePath("/players");
  revalidatePath("/teams");
}

export async function enableShareAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const publicId = String(formData.get("id") ?? "");
  const id = await requireOwnedMatch(user.id, publicId);
  const token = crypto.randomBytes(16).toString("base64url");
  await db.transaction().execute(async trx => {
    const account = await lockAccount(trx, user.id);
    if (!account || account.disabled) return;
    await trx.updateTable("matches").set({ share_token: token }).where("id", "=", id).execute();
  });
  revalidatePath("/dashboard");
  revalidatePath(`/match/${publicId}`);
}

export async function disableShareAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const publicId = String(formData.get("id") ?? "");
  const id = await requireOwnedMatch(user.id, publicId);
  await db.updateTable("matches").set({ share_token: null }).where("id", "=", id).execute();
  revalidatePath("/dashboard");
  revalidatePath(`/match/${publicId}`);
}

export async function updateMatchAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const publicId = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const allyName = String(formData.get("allyName") ?? "").trim();
  const enemyName = String(formData.get("enemyName") ?? "").trim();
  const playedAtIso = String(formData.get("playedAtIso") ?? "").trim();
  const noteRaw = String(formData.get("note") ?? "").trim();

  if (!title) return { error: "請填寫場次標題" };
  if (title.length > 60) return { error: "標題最多 60 個字" };
  if (!allyName || !enemyName) return { error: "請填寫我方與對方幫會名稱" };
  if (allyName.length > 40 || enemyName.length > 40) {
    return { error: "幫會名稱最多 40 個字" };
  }
  if (noteRaw.length > 1000) return { error: "備註最多 1000 個字" };

  let playedAtValue: string | null = null;
  if (playedAtIso) {
    const parsedDate = new Date(playedAtIso);
    if (Number.isNaN(parsedDate.getTime())) {
      return { error: "比賽日期時間格式錯誤" };
    }
    playedAtValue = toDbTimestamp(parsedDate);
  }

  let parsedCsv = null;
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    const error = await uploadError(file);
    if (error) return error;
    try {
      const buf = Buffer.from(await file.arrayBuffer());
      parsedCsv = parseGuildWarCsv(decodeCsv(buf));
    } catch (e) {
      return { error: e instanceof Error ? e.message : "CSV 解析失敗" };
    }
  }

  await ready();
  const owned = await db
    .selectFrom("matches")
    .select(["id", "share_token"])
    .where("public_id", "=", publicId)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (!owned) return { error: "找不到場次或無權限" };

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable("matches")
      .set({
        title,
        ally_name: allyName,
        enemy_name: enemyName,
        played_at: playedAtValue,
        note: noteRaw || null,
        ...(parsedCsv
          ? {
              ally_count: parsedCsv.ally.memberCount,
              enemy_count: parsedCsv.enemy.memberCount,
            }
          : {}),
      })
      .where("id", "=", owned.id)
      .execute();

    if (parsedCsv) {
      await trx.deleteFrom("players").where("match_id", "=", owned.id).execute();
      const rows = [parsedCsv.ally, parsedCsv.enemy].flatMap((section, side) =>
        section.players.map((p) => ({
          match_id: owned.id,
          side,
          name: p.name,
          cls: p.cls,
          kills: p.kills,
          spring_consumed: p.springConsumed,
          assists: p.assists,
          resources: p.resources,
          player_damage: p.playerDamage,
          building_damage: p.buildingDamage,
          healing: p.healing,
          damage_taken: p.damageTaken,
          deaths: p.deaths,
          purify: p.purify,
          burn: p.burn,
        }))
      );
      for (let i = 0; i < rows.length; i += 50) {
        await trx.insertInto("players").values(rows.slice(i, i + 50)).execute();
      }
    }
  });

  revalidatePath("/dashboard");
  revalidatePath(`/match/${publicId}`);
  revalidatePath("/players");
  revalidatePath("/teams");
  if (owned.share_token) {
    revalidatePath(`/share/${owned.share_token}`);
  }
  return { ok: true, message: "已儲存變更" };
}

// 驗證主團/副職；兩者都必須是該使用者自訂清單中的名稱（副職可為 null）
async function validateTeamChoice(
  userId: number,
  mainTeam: string,
  subRole: string | null
): Promise<string | null> {
  const names = (await getUserTeams(userId)).map((t) => t.name);
  if (!names.includes(mainTeam)) {
    return "主團必須是陣容配置中已建立的分團";
  }
  if (subRole !== null) {
    const subNames = (await getUserSubRoles(userId)).map((s) => s.name);
    if (!subNames.includes(subRole)) {
      return "副職必須是陣容配置中已建立的副職";
    }
  }
  return null;
}

// UPSERT（三方言）：MySQL 用 ON DUPLICATE KEY UPDATE，其餘用 ON CONFLICT DO UPDATE
async function upsertTeamAssignment(
  userId: number,
  playerName: string,
  mainTeam: string,
  subRole: string | null
): Promise<void> {
  const update = { main_team: mainTeam, sub_role: subRole };
  const q = db
    .insertInto("team_assignments")
    .values({ user_id: userId, player_name: playerName, ...update });
  if (DIALECT === "mysql") await q.onDuplicateKeyUpdate(update).execute();
  else
    await q
      .onConflict((oc) => oc.columns(["user_id", "player_name"]).doUpdateSet(update))
      .execute();
}

async function upsertMatchTeamAssignment(
  matchId: number,
  playerName: string,
  mainTeam: string,
  subRole: string | null
): Promise<void> {
  const update = { main_team: mainTeam, sub_role: subRole, updated_at: Date.now() };
  const q = db
    .insertInto("match_team_assignments")
    .values({ match_id: matchId, player_name: playerName, ...update });
  if (DIALECT === "mysql") await q.onDuplicateKeyUpdate(update).execute();
  else
    await q
      .onConflict((oc) => oc.columns(["match_id", "player_name"]).doUpdateSet(update))
      .execute();
}

// 設定分團：主團必選（使用者自訂清單中擇一）、副職可為空（使用者自訂清單中擇一）
export async function setTeamAssignmentAction(
  playerName: string,
  mainTeam: string,
  subRole: string | null
): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const name = playerName.trim();
  if (!name) return { error: "玩家名字不可為空" };
  const err = await validateTeamChoice(user.id, mainTeam, subRole);
  if (err) return { error: err };
  await upsertTeamAssignment(user.id, name, mainTeam, subRole);
  revalidatePath("/teams");
  return {};
}

export async function clearTeamAssignmentAction(playerName: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await db
    .deleteFrom("team_assignments")
    .where("user_id", "=", user.id)
    .where("player_name", "=", playerName.trim())
    .execute();
  revalidatePath("/teams");
}

// 第一次開啟編輯時，依玩家載入最近的本場調整；保留本場既有設定。
// 初始化與複製在同一交易中完成，之後還原成統一配置也不會再次被歷史覆蓋。
export async function loadMatchTeamDefaultsAction(matchPublicId: string): Promise<TeamMap> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const matchId = await requireOwnedMatch(user.id, matchPublicId);
  const assignments = await db.transaction().execute(async (trx) => {
    const claimed = await trx.updateTable("matches")
      .set({ team_defaults_loaded: 1 })
      .where("id", "=", matchId)
      .where("team_defaults_loaded", "=", 0)
      .executeTakeFirst();
    const current = await trx.selectFrom("match_team_assignments")
      .select(["player_name", "main_team", "sub_role"])
      .where("match_id", "=", matchId)
      .execute();
    const map: TeamMap = Object.fromEntries(current.map((r) => [
      r.player_name, { mainTeam: r.main_team, subRole: r.sub_role },
    ]));
    if (Number(claimed.numUpdatedRows) === 0) return map;

    const history = await trx.selectFrom("match_team_assignments as a")
      .innerJoin("matches as m", "m.id", "a.match_id")
      .select(["a.player_name", "a.main_team", "a.sub_role", "a.updated_at"])
      .where("m.user_id", "=", user.id)
      .where("m.id", "!=", matchId)
      .where("a.player_name", "in", (eb) => eb.selectFrom("players")
        .select("name").where("match_id", "=", matchId).where("side", "=", 0))
      .orderBy("a.updated_at", "desc")
      .orderBy(sql`coalesce(m.played_at, m.created_at)`, "desc")
      .orderBy("m.id", "desc")
      .execute();
    const seen = new Set(current.map((r) => r.player_name));
    const defaults = history.filter((r) => {
      if (seen.has(r.player_name)) return false;
      seen.add(r.player_name);
      return true;
    }).map((r) => ({ ...r, match_id: matchId, updated_at: Number(r.updated_at) }));
    for (let i = 0; i < defaults.length; i += 50) {
      await trx.insertInto("match_team_assignments").values(defaults.slice(i, i + 50)).execute();
    }
    for (const r of defaults) {
      map[r.player_name] = { mainTeam: r.main_team, subRole: r.sub_role };
    }
    return map;
  });
  revalidatePath(`/match/${matchPublicId}`);
  return assignments;
}

// 單場分團調整（覆蓋統一陣容配置；規則與統一配置相同）
export async function setMatchTeamAssignmentAction(
  matchPublicId: string,
  playerName: string,
  mainTeam: string,
  subRole: string | null
): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const matchId = await requireOwnedMatch(user.id, matchPublicId);
  const name = playerName.trim();
  if (!name) return { error: "玩家名字不可為空" };
  const err = await validateTeamChoice(user.id, mainTeam, subRole);
  if (err) return { error: err };
  await upsertMatchTeamAssignment(matchId, name, mainTeam, subRole);
  revalidatePath(`/match/${matchPublicId}`);
  return {};
}

// 還原單場調整（回到統一陣容配置）
export async function clearMatchTeamAssignmentAction(
  matchPublicId: string,
  playerName: string
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const matchId = await requireOwnedMatch(user.id, matchPublicId);
  await db
    .deleteFrom("match_team_assignments")
    .where("match_id", "=", matchId)
    .where("player_name", "=", playerName.trim())
    .execute();
  revalidatePath(`/match/${matchPublicId}`);
}

// ===== 主團管理（使用者自訂清單）=====

export interface TeamListResult {
  error?: string;
  teams?: UserTeam[];
}

async function validateTeamName(
  name: string,
  userId: number,
  excludeId?: number
): Promise<string | null> {
  if (!name) return "分團名稱不可為空";
  if (name.length > 12) return "分團名稱最多 12 個字";
  if (name === UNASSIGNED_LABEL) return `「${UNASSIGNED_LABEL}」為保留名稱`;
  const dup = await db
    .selectFrom("user_teams")
    .select("id")
    .where("user_id", "=", userId)
    .where("name", "=", name)
    .executeTakeFirst();
  if (dup && dup.id !== excludeId) return "已有同名分團";
  return null;
}

// 下一個排序值與目前數量（新增前用）
async function nextSortOrder(table: "user_teams" | "user_sub_roles", userId: number) {
  const row = await db
    .selectFrom(table)
    .select((eb) => [eb.fn.max("sort_order").as("m"), eb.fn.countAll().as("c")])
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return { next: Number(row.m ?? -1) + 1, count: Number(row.c) };
}

// 子查詢：該使用者擁有的所有場次 id（供 match_team_assignments 的批次更新/刪除）
const ownedMatchIds =
  (userId: number) => (eb: ExpressionBuilder<Database, "match_team_assignments">) =>
    eb.selectFrom("matches").select("matches.id").where("matches.user_id", "=", userId);

export async function addTeamAction(rawName: string): Promise<TeamListResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const name = rawName.trim();
  const err = await validateTeamName(name, user.id);
  if (err) return { error: err };
  const { next, count } = await nextSortOrder("user_teams", user.id);
  if (count >= 20) return { error: "分團數量上限為 20 個" };
  await db
    .insertInto("user_teams")
    .values({ user_id: user.id, name, sort_order: next })
    .execute();
  revalidatePath("/teams");
  return { teams: await getUserTeams(user.id) };
}

export async function renameTeamAction(
  teamId: number,
  rawName: string
): Promise<TeamListResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const row = await db
    .selectFrom("user_teams")
    .select("name")
    .where("id", "=", teamId)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (!row) return { error: "找不到分團" };
  const name = rawName.trim();
  if (name === row.name) return { teams: await getUserTeams(user.id) };
  const err = await validateTeamName(name, user.id, teamId);
  if (err) return { error: err };
  // 同步更新統一配置與所有本場調整中的主團名稱
  await db.transaction().execute(async (trx) => {
    await trx.updateTable("user_teams").set({ name }).where("id", "=", teamId).execute();
    await trx
      .updateTable("team_assignments")
      .set({ main_team: name })
      .where("user_id", "=", user.id)
      .where("main_team", "=", row.name)
      .execute();
    await trx
      .updateTable("match_team_assignments")
      .set({ main_team: name })
      .where("main_team", "=", row.name)
      .where("match_id", "in", ownedMatchIds(user.id))
      .execute();
  });
  revalidatePath("/teams");
  return { teams: await getUserTeams(user.id) };
}

// 刪除分團會一併清除該團的統一配置與本場調整
export async function deleteTeamAction(teamId: number): Promise<TeamListResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const row = await db
    .selectFrom("user_teams")
    .select("name")
    .where("id", "=", teamId)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (!row) return { error: "找不到分團" };
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom("user_teams").where("id", "=", teamId).execute();
    await trx
      .deleteFrom("team_assignments")
      .where("user_id", "=", user.id)
      .where("main_team", "=", row.name)
      .execute();
    await trx
      .deleteFrom("match_team_assignments")
      .where("main_team", "=", row.name)
      .where("match_id", "in", ownedMatchIds(user.id))
      .execute();
  });
  revalidatePath("/teams");
  return { teams: await getUserTeams(user.id) };
}

// ===== 副職管理（使用者自訂清單；與主團管理對稱）=====

export interface SubRoleListResult {
  error?: string;
  subRoles?: UserSubRole[];
}

async function validateSubRoleName(
  name: string,
  userId: number,
  excludeId?: number
): Promise<string | null> {
  if (!name) return "副職名稱不可為空";
  if (name.length > 12) return "副職名稱最多 12 個字";
  const dup = await db
    .selectFrom("user_sub_roles")
    .select("id")
    .where("user_id", "=", userId)
    .where("name", "=", name)
    .executeTakeFirst();
  if (dup && dup.id !== excludeId) return "已有同名副職";
  return null;
}

export async function addSubRoleAction(rawName: string): Promise<SubRoleListResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const name = rawName.trim();
  const err = await validateSubRoleName(name, user.id);
  if (err) return { error: err };
  const { next, count } = await nextSortOrder("user_sub_roles", user.id);
  if (count >= 20) return { error: "副職數量上限為 20 個" };
  await db
    .insertInto("user_sub_roles")
    .values({ user_id: user.id, name, sort_order: next })
    .execute();
  revalidatePath("/teams");
  return { subRoles: await getUserSubRoles(user.id) };
}

export async function renameSubRoleAction(
  subRoleId: number,
  rawName: string
): Promise<SubRoleListResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const row = await db
    .selectFrom("user_sub_roles")
    .select("name")
    .where("id", "=", subRoleId)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (!row) return { error: "找不到副職" };
  const name = rawName.trim();
  if (name === row.name) return { subRoles: await getUserSubRoles(user.id) };
  const err = await validateSubRoleName(name, user.id, subRoleId);
  if (err) return { error: err };
  // 同步更新統一配置與所有本場調整中的副職名稱
  await db.transaction().execute(async (trx) => {
    await trx.updateTable("user_sub_roles").set({ name }).where("id", "=", subRoleId).execute();
    await trx
      .updateTable("team_assignments")
      .set({ sub_role: name })
      .where("user_id", "=", user.id)
      .where("sub_role", "=", row.name)
      .execute();
    await trx
      .updateTable("match_team_assignments")
      .set({ sub_role: name })
      .where("sub_role", "=", row.name)
      .where("match_id", "in", ownedMatchIds(user.id))
      .execute();
  });
  revalidatePath("/teams");
  return { subRoles: await getUserSubRoles(user.id) };
}

// 刪除副職：副職為選填，只把引用它的設定改回「無副職」，不移除玩家的主團
export async function deleteSubRoleAction(subRoleId: number): Promise<SubRoleListResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const row = await db
    .selectFrom("user_sub_roles")
    .select("name")
    .where("id", "=", subRoleId)
    .where("user_id", "=", user.id)
    .executeTakeFirst();
  if (!row) return { error: "找不到副職" };
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom("user_sub_roles").where("id", "=", subRoleId).execute();
    await trx
      .updateTable("team_assignments")
      .set({ sub_role: null })
      .where("user_id", "=", user.id)
      .where("sub_role", "=", row.name)
      .execute();
    await trx
      .updateTable("match_team_assignments")
      .set({ sub_role: null })
      .where("sub_role", "=", row.name)
      .where("match_id", "in", ownedMatchIds(user.id))
      .execute();
  });
  revalidatePath("/teams");
  return { subRoles: await getUserSubRoles(user.id) };
}
