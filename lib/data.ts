import { sql } from "kysely";
import db, { ready, toIso } from "./db";
import { kdaOf } from "./format";
import { UNASSIGNED_LABEL } from "./types";
import type {
  MatchDetail,
  MatchSummary,
  PlayerStats,
  RosterEntry,
  TeamMap,
  UserSubRole,
  UserTeam,
} from "./types";

interface PlayerRow {
  id: number;
  side: number;
  name: string;
  cls: string;
  kills: number;
  spring_consumed: number | null;
  assists: number;
  resources: number;
  player_damage: number | string;
  building_damage: number | string;
  healing: number | string;
  damage_taken: number | string;
  deaths: number;
  purify: number;
  burn: number;
}

interface MatchRow {
  id: number;
  public_id: string;
  title: string;
  ally_name: string;
  ally_count: number;
  enemy_name: string;
  enemy_count: number;
  share_token: string | null;
  created_at: Date | string;
  played_at: Date | string | null;
  note: string | null;
}

// bigint 欄位在 pg/mysql 可能回傳字串，統一轉數字
const n = (v: number | string) => Number(v);

function toPlayer(r: PlayerRow): PlayerStats {
  return {
    id: r.id,
    name: r.name,
    cls: r.cls,
    kills: r.kills,
    springConsumed:
      r.spring_consumed === null || r.spring_consumed === undefined
        ? null
        : Number(r.spring_consumed),
    assists: r.assists,
    resources: r.resources,
    playerDamage: n(r.player_damage),
    buildingDamage: n(r.building_damage),
    healing: n(r.healing),
    damageTaken: n(r.damage_taken),
    deaths: r.deaths,
    purify: r.purify,
    burn: r.burn,
  };
}

function toSummary(r: MatchRow): MatchSummary {
  return {
    id: r.public_id, // 只對外暴露隨機 id
    title: r.title,
    allyName: r.ally_name,
    allyCount: r.ally_count,
    enemyName: r.enemy_name,
    enemyCount: r.enemy_count,
    shareToken: r.share_token,
    createdAt: toIso(r.created_at),
    playedAt: r.played_at ? toIso(r.played_at) : null,
    note: r.note ?? null,
  };
}

export async function getUserMatches(userId: number): Promise<MatchSummary[]> {
  await ready();
  const rows = await db
    .selectFrom("matches")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy(sql`coalesce(played_at, created_at)`, "desc")
    .orderBy("id", "desc")
    .execute();
  return rows.map(toSummary);
}

export interface MatchPage {
  matches: MatchSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function getUserMatchesPage(
  userId: number,
  page = 1,
  pageSize = 10
): Promise<MatchPage> {
  await ready();
  const safeSize = Math.max(1, Math.trunc(pageSize));
  const countRow = await db
    .selectFrom("matches")
    .select((eb) => eb.fn.countAll().as("total"))
    .where("user_id", "=", userId)
    .executeTakeFirst();
  // count/bigint 在 PostgreSQL 可能回傳字串，統一轉數字
  const total = Number(countRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const currentPage = Math.min(Math.max(1, Math.trunc(page) || 1), totalPages);

  if (total === 0) {
    return {
      matches: [],
      total: 0,
      page: 1,
      pageSize: safeSize,
      totalPages: 1,
    };
  }

  const rows = await db
    .selectFrom("matches")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy(sql`coalesce(played_at, created_at)`, "desc")
    .orderBy("id", "desc")
    .limit(safeSize)
    .offset((currentPage - 1) * safeSize)
    .execute();

  return {
    matches: rows.map(toSummary),
    total,
    page: currentPage,
    pageSize: safeSize,
    totalPages,
  };
}

async function attachPlayers(match: MatchRow): Promise<MatchDetail> {
  const players = await db
    .selectFrom("players")
    .selectAll()
    .where("match_id", "=", match.id)
    .orderBy("id")
    .execute();
  return {
    ...toSummary(match),
    ally: players.filter((p) => p.side === 0).map(toPlayer),
    enemy: players.filter((p) => p.side === 1).map(toPlayer),
  };
}

export async function getMatchForUser(
  publicId: string,
  userId: number
): Promise<MatchDetail | null> {
  await ready();
  const row = await db
    .selectFrom("matches")
    .selectAll()
    .where("public_id", "=", publicId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row ? attachPlayers(row) : null;
}

export async function getMatchByShareToken(token: string): Promise<MatchDetail | null> {
  await ready();
  const row = await db
    .selectFrom("matches")
    .innerJoin("users", "users.id", "matches.user_id")
    .crossJoin("site_settings")
    .selectAll("matches")
    .where("matches.share_token", "=", token)
    .where("users.disabled", "=", 0)
    .where("site_settings.id", "=", 1)
    .where("site_settings.maintenance", "=", 0)
    .executeTakeFirst();
  return row ? attachPlayers(row) : null;
}

export interface PlayerHistoryEntry {
  matchId: string; // public id
  matchTitle: string;
  createdAt: string;
  playedAt: string | null;
  side: number;
  guildName: string;
  opponentName: string;
  stats: PlayerStats;
}

// 該使用者所有場次中出現過的玩家（供跨場比較選擇）
export async function getPlayerHistoryIndex(userId: number): Promise<PlayerHistoryEntry[]> {
  await ready();
  const rows = await db
    .selectFrom("players as p")
    .innerJoin("matches as m", "m.id", "p.match_id")
    .selectAll("p")
    .select([
      "m.public_id as match_public_id",
      "m.title",
      "m.created_at",
      "m.played_at",
      "m.ally_name",
      "m.enemy_name",
    ])
    .where("m.user_id", "=", userId)
    .orderBy(sql`coalesce(m.played_at, m.created_at)`, "asc")
    .orderBy("m.id", "asc")
    .orderBy("p.id", "asc")
    .execute();
  return rows.map((r) => ({
    matchId: r.match_public_id,
    matchTitle: r.title,
    createdAt: toIso(r.created_at),
    playedAt: r.played_at ? toIso(r.played_at) : null,
    side: r.side,
    guildName: r.side === 0 ? r.ally_name : r.enemy_name,
    opponentName: r.side === 0 ? r.enemy_name : r.ally_name,
    stats: toPlayer(r),
  }));
}

// 我方名單：該使用者所有場次中 side=0 的不重複玩家（職業取最近一場）
export async function getAllyRoster(userId: number): Promise<RosterEntry[]> {
  await ready();
  const rows = await db
    .selectFrom("players as p")
    .innerJoin("matches as m", "m.id", "p.match_id")
    .select(["p.name", "p.cls"])
    .where("m.user_id", "=", userId)
    .where("p.side", "=", 0)
    .orderBy(sql`coalesce(m.played_at, m.created_at)`, "asc")
    .orderBy("m.id", "asc")
    .execute();
  const map = new Map<string, RosterEntry>();
  for (const r of rows) {
    const existing = map.get(r.name);
    map.set(r.name, {
      name: r.name,
      cls: r.cls, // 依時間排序，越後面覆蓋＝最近一場的職業
      matchCount: (existing?.matchCount ?? 0) + 1,
    });
  }
  return [...map.values()];
}

// 跳脫 LIKE 萬用字元（搭配 ESCAPE '!'），三方言 SQLite／MySQL／PG 行為一致
export function likePattern(raw: string): string {
  return `%${raw.toLowerCase().replace(/[!%_]/g, "!$&")}%`;
}

export interface PlayerListItem {
  name: string;
  matchCount: number;
}

export interface PlayerListPage {
  players: PlayerListItem[];
  total: number;
  hasAnyData: boolean;
  page: number;
  pageSize: number;
  totalPages: number;
}

// 玩家列表分頁（供 /players 左側清單，不一次載入所有歷史明細）
export async function getPlayerNamesPage(
  userId: number,
  options: { search?: string; page?: number; pageSize?: number } = {}
): Promise<PlayerListPage> {
  await ready();
  const q = options.search?.trim() ?? "";
  const safeSize = Math.max(1, Math.trunc(options.pageSize ?? 10));

  const filtered = () => {
    let qb = db
      .selectFrom("players as p")
      .innerJoin("matches as m", "m.id", "p.match_id")
      .where("m.user_id", "=", userId);
    if (q) {
      const pattern = likePattern(q);
      qb = qb.where(
        (eb) => sql<boolean>`lower(${eb.ref("p.name")}) like ${pattern} escape '!'`
      );
    }
    return qb;
  };

  const countRow = await filtered()
    .select((eb) => eb.fn.count("p.name").distinct().as("total"))
    .executeTakeFirst();
  const total = Number(countRow?.total ?? 0);

  let hasAnyData = total > 0;
  if (!hasAnyData && q) {
    const anyRow = await db
      .selectFrom("players as p")
      .innerJoin("matches as m", "m.id", "p.match_id")
      .select("p.id")
      .where("m.user_id", "=", userId)
      .limit(1)
      .executeTakeFirst();
    hasAnyData = Boolean(anyRow);
  }

  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const currentPage = Math.min(
    Math.max(1, Math.trunc(options.page ?? 1) || 1),
    totalPages
  );

  if (total === 0) {
    return {
      players: [],
      total: 0,
      hasAnyData,
      page: 1,
      pageSize: safeSize,
      totalPages: 1,
    };
  }

  const rows = await filtered()
    .select(["p.name"])
    .select((eb) => eb.fn.countAll().as("match_count"))
    .groupBy("p.name")
    .orderBy(sql`count(*)`, "desc")
    .orderBy("p.name", "asc")
    .limit(safeSize)
    .offset((currentPage - 1) * safeSize)
    .execute();

  return {
    players: rows.map((r) => ({
      name: r.name,
      matchCount: Number(r.match_count),
    })),
    total,
    hasAnyData,
    page: currentPage,
    pageSize: safeSize,
    totalPages,
  };
}

export interface PlayerSummary {
  matches: number;
  kills: number; // 場均（已含清泉）
  deaths: number; // 場均
  assists: number; // 場均
  playerDamage: number; // 場均
  healing: number; // 場均
  kda: number; // 總 KDA = (總擊敗 + 總清泉 + 總助攻) / max(總重傷, 1)
  hasAnySpring: boolean;
}

export interface PlayerDetailPage {
  name: string;
  summary: PlayerSummary;
  entries: PlayerHistoryEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// 單一玩家跨場統計（SQL 聚合全部場次）與當頁明細（由新到舊）
export async function getPlayerDetailPage(
  userId: number,
  playerName: string,
  options: { page?: number; pageSize?: number } = {}
): Promise<PlayerDetailPage | null> {
  await ready();
  const safeSize = Math.max(1, Math.trunc(options.pageSize ?? 10));

  const agg = await db
    .selectFrom("players as p")
    .innerJoin("matches as m", "m.id", "p.match_id")
    .select((eb) => [
      eb.fn.countAll().as("matches"),
      eb.fn.sum("p.kills").as("kills_sum"),
      eb.fn.sum("p.spring_consumed").as("spring_sum"),
      eb.fn.count("p.spring_consumed").as("spring_count"),
      eb.fn.sum("p.deaths").as("deaths_sum"),
      eb.fn.sum("p.assists").as("assists_sum"),
      eb.fn.sum("p.player_damage").as("damage_sum"),
      eb.fn.sum("p.healing").as("healing_sum"),
    ])
    .where("m.user_id", "=", userId)
    .where("p.name", "=", playerName)
    .executeTakeFirst();

  // sum/count/bigint 在 PostgreSQL 可能回傳字串，統一轉數字
  const total = Number(agg?.matches ?? 0);
  if (total === 0) return null;

  const killsSum = Number(agg?.kills_sum ?? 0);
  const springSum = Number(agg?.spring_sum ?? 0);
  const springCount = Number(agg?.spring_count ?? 0);
  const deathsSum = Number(agg?.deaths_sum ?? 0);
  const assistsSum = Number(agg?.assists_sum ?? 0);
  const damageSum = Number(agg?.damage_sum ?? 0);
  const healingSum = Number(agg?.healing_sum ?? 0);

  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const currentPage = Math.min(
    Math.max(1, Math.trunc(options.page ?? 1) || 1),
    totalPages
  );

  const rows = await db
    .selectFrom("players as p")
    .innerJoin("matches as m", "m.id", "p.match_id")
    .selectAll("p")
    .select([
      "m.public_id as match_public_id",
      "m.title",
      "m.created_at",
      "m.played_at",
      "m.ally_name",
      "m.enemy_name",
    ])
    .where("m.user_id", "=", userId)
    .where("p.name", "=", playerName)
    .orderBy(sql`coalesce(m.played_at, m.created_at)`, "desc")
    .orderBy("m.id", "desc")
    .orderBy("p.id", "desc")
    .limit(safeSize)
    .offset((currentPage - 1) * safeSize)
    .execute();

  return {
    name: playerName,
    summary: {
      matches: total,
      kills: (killsSum + springSum) / total,
      deaths: deathsSum / total,
      assists: assistsSum / total,
      playerDamage: damageSum / total,
      healing: healingSum / total,
      kda: kdaOf(killsSum, deathsSum, assistsSum, springSum),
      hasAnySpring: springCount > 0,
    },
    entries: rows.map((r) => ({
      matchId: r.match_public_id,
      matchTitle: r.title,
      createdAt: toIso(r.created_at),
      playedAt: r.played_at ? toIso(r.played_at) : null,
      side: r.side,
      guildName: r.side === 0 ? r.ally_name : r.enemy_name,
      opponentName: r.side === 0 ? r.enemy_name : r.ally_name,
      stats: toPlayer(r),
    })),
    total,
    page: currentPage,
    pageSize: safeSize,
    totalPages,
  };
}

export type RosterSortKey = "name" | "cls" | "matchCount";

export interface AllyRosterPage {
  entries: RosterEntry[];
  assignments: TeamMap; // 當頁玩家的統一配置
  totalFiltered: number;
  totalRoster: number;
  page: number;
  pageSize: number;
  totalPages: number;
  classes: string[];
  teamCounts: Record<string, number>;
  subCounts: Record<string, number>;
}

// 我方名單後端篩選、排序與分頁（職業取最近一場；統計人數涵蓋全部我方名單）
export async function getAllyRosterPage(
  userId: number,
  options: {
    teamNames: string[];
    subRoleNames: string[];
    teamFilter?: string | null; // null＝全部、UNASSIGNED_LABEL＝未分團、其他＝主團名稱
    clsFilter?: string;
    search?: string;
    sortKey?: RosterSortKey;
    sortDesc?: boolean;
    page?: number;
    pageSize?: number;
  }
): Promise<AllyRosterPage> {
  await ready();
  const safeSize = Math.max(1, Math.trunc(options.pageSize ?? 10));
  const q = options.search?.trim() ?? "";
  const clsFilter = options.clsFilter?.trim() ?? "";
  const sortKey: RosterSortKey = options.sortKey ?? "cls";
  const dir = options.sortDesc ? "desc" : "asc";

  const withAllyRoster = () =>
    db
      .with("ally_rows", (qb) =>
        qb
          .selectFrom("players as p")
          .innerJoin("matches as m", "m.id", "p.match_id")
          .select([
            "p.name",
            "p.cls",
            sql`coalesce(m.played_at, m.created_at)`.as("effective_at"),
            "m.id as match_id",
            "p.id as player_id",
          ])
          .where("m.user_id", "=", userId)
          .where("p.side", "=", 0)
      )
      .with("ally_counts", (qb) =>
        qb
          .selectFrom("ally_rows")
          .select(["name"])
          .select((eb) => eb.fn.countAll().as("match_count"))
          .groupBy("name")
      )
      .with("ally_latest", (qb) =>
        qb
          .selectFrom("ally_rows")
          .select([
            "name",
            "cls",
            sql<number>`row_number() over (partition by name order by effective_at desc, match_id desc, player_id desc)`.as(
              "rn"
            ),
          ])
      );

  const baseFiltered = () => {
    let qb = withAllyRoster()
      .selectFrom("ally_latest as l")
      .innerJoin("ally_counts as c", "c.name", "l.name")
      .leftJoin("team_assignments as ta", (join) =>
        join.onRef("ta.player_name", "=", "l.name").on("ta.user_id", "=", userId)
      )
      .where("l.rn", "=", 1);

    if (options.teamFilter === UNASSIGNED_LABEL) {
      if (options.teamNames.length > 0) {
        qb = qb.where((eb) =>
          eb.or([
            eb("ta.main_team", "is", null),
            eb("ta.main_team", "not in", options.teamNames),
          ])
        );
      }
    } else if (options.teamFilter) {
      qb = qb.where("ta.main_team", "=", options.teamFilter);
    }

    if (clsFilter) {
      qb = qb.where("l.cls", "=", clsFilter);
    }

    if (q) {
      const pattern = likePattern(q);
      qb = qb.where(
        (eb) => sql<boolean>`lower(${eb.ref("l.name")}) like ${pattern} escape '!'`
      );
    }
    return qb;
  };

  const [classRows, aggCountRows, filteredCountRow] = await Promise.all([
    withAllyRoster()
      .selectFrom("ally_latest as l")
      .select("l.cls")
      .distinct()
      .where("l.rn", "=", 1)
      .orderBy("l.cls", "asc")
      .execute(),
    withAllyRoster()
      .selectFrom("ally_latest as l")
      .leftJoin("team_assignments as ta", (join) =>
        join.onRef("ta.player_name", "=", "l.name").on("ta.user_id", "=", userId)
      )
      .select(["ta.main_team", "ta.sub_role"])
      .select((eb) => eb.fn.countAll().as("cnt"))
      .where("l.rn", "=", 1)
      .groupBy(["ta.main_team", "ta.sub_role"])
      .execute(),
    baseFiltered()
      .select((eb) => eb.fn.countAll().as("total"))
      .executeTakeFirst(),
  ]);

  const teamCounts: Record<string, number> = {};
  for (const name of options.teamNames) teamCounts[name] = 0;
  teamCounts[UNASSIGNED_LABEL] = 0;

  const subCounts: Record<string, number> = {};
  for (const name of options.subRoleNames) subCounts[name] = 0;

  let totalRoster = 0;
  for (const r of aggCountRows) {
    const cnt = Number(r.cnt);
    totalRoster += cnt;
    if (r.main_team && r.main_team in teamCounts) {
      teamCounts[r.main_team] += cnt;
    } else {
      teamCounts[UNASSIGNED_LABEL] += cnt;
    }
    if (r.sub_role && r.sub_role in subCounts) {
      subCounts[r.sub_role] += cnt;
    }
  }

  const totalFiltered = Number(filteredCountRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalFiltered / safeSize));
  const currentPage = Math.min(
    Math.max(1, Math.trunc(options.page ?? 1) || 1),
    totalPages
  );

  if (totalFiltered === 0) {
    return {
      entries: [],
      assignments: {},
      totalFiltered: 0,
      totalRoster,
      page: 1,
      pageSize: safeSize,
      totalPages: 1,
      classes: classRows.map((r) => r.cls),
      teamCounts,
      subCounts,
    };
  }

  let dataQuery = baseFiltered().select([
    "l.name",
    "l.cls",
    "c.match_count",
    "ta.main_team",
    "ta.sub_role",
  ]);
  if (sortKey === "name") {
    dataQuery = dataQuery.orderBy("l.name", dir);
  } else if (sortKey === "matchCount") {
    dataQuery = dataQuery.orderBy("c.match_count", dir).orderBy("l.name", "asc");
  } else {
    dataQuery = dataQuery.orderBy("l.cls", dir).orderBy("l.name", "asc");
  }

  const rows = await dataQuery
    .limit(safeSize)
    .offset((currentPage - 1) * safeSize)
    .execute();

  const entries: RosterEntry[] = [];
  const assignments: TeamMap = {};
  for (const r of rows) {
    entries.push({
      name: r.name,
      cls: r.cls,
      matchCount: Number(r.match_count),
    });
    if (r.main_team && r.main_team in teamCounts) {
      assignments[r.name] = {
        mainTeam: r.main_team,
        subRole: r.sub_role && r.sub_role in subCounts ? r.sub_role : null,
      };
    }
  }

  return {
    entries,
    assignments,
    totalFiltered,
    totalRoster,
    page: currentPage,
    pageSize: safeSize,
    totalPages,
    classes: classRows.map((r) => r.cls),
    teamCounts,
    subCounts,
  };
}

export async function getTeamAssignments(userId: number): Promise<TeamMap> {
  await ready();
  const rows = await db
    .selectFrom("team_assignments")
    .select(["player_name", "main_team", "sub_role"])
    .where("user_id", "=", userId)
    .execute();
  const map: TeamMap = {};
  for (const r of rows) {
    map[r.player_name] = { mainTeam: r.main_team, subRole: r.sub_role };
  }
  return map;
}

// 由 public id 反查場次的內部 id 與擁有者（找不到回 null）
async function resolveMatch(
  publicId: string
): Promise<{ id: number; userId: number } | null> {
  const row = await db
    .selectFrom("matches")
    .select(["id", "user_id"])
    .where("public_id", "=", publicId)
    .executeTakeFirst();
  return row ? { id: row.id, userId: row.user_id } : null;
}

// 分享頁用：由場次反查擁有者的分團設定
export async function getTeamAssignmentsByMatch(publicId: string): Promise<TeamMap> {
  await ready();
  const m = await resolveMatch(publicId);
  return m ? getTeamAssignments(m.userId) : {};
}

// 單場分團調整（優先級高於統一陣容配置）
export async function getMatchTeamOverrides(publicId: string): Promise<TeamMap> {
  await ready();
  const m = await resolveMatch(publicId);
  if (!m) return {};
  const rows = await db
    .selectFrom("match_team_assignments")
    .select(["player_name", "main_team", "sub_role"])
    .where("match_id", "=", m.id)
    .execute();
  const map: TeamMap = {};
  for (const r of rows) {
    map[r.player_name] = { mainTeam: r.main_team, subRole: r.sub_role };
  }
  return map;
}

// 使用者自訂的主團清單（依排序）
export async function getUserTeams(userId: number): Promise<UserTeam[]> {
  await ready();
  return db
    .selectFrom("user_teams")
    .select(["id", "name"])
    .where("user_id", "=", userId)
    .orderBy("sort_order")
    .orderBy("id")
    .execute();
}

// 分享頁用：由場次反查擁有者的主團清單
export async function getUserTeamsByMatch(publicId: string): Promise<UserTeam[]> {
  await ready();
  const m = await resolveMatch(publicId);
  return m ? getUserTeams(m.userId) : [];
}

// 使用者自訂的副職清單（依排序）
export async function getUserSubRoles(userId: number): Promise<UserSubRole[]> {
  await ready();
  return db
    .selectFrom("user_sub_roles")
    .select(["id", "name"])
    .where("user_id", "=", userId)
    .orderBy("sort_order")
    .orderBy("id")
    .execute();
}

// 分享頁用：由場次反查擁有者的副職清單
export async function getUserSubRolesByMatch(publicId: string): Promise<UserSubRole[]> {
  await ready();
  const m = await resolveMatch(publicId);
  return m ? getUserSubRoles(m.userId) : [];
}

export interface AccountInfo {
  username: string;
  createdAt: string;
  matchCount: number;
  activeSessions: number;
}

// 帳號設定頁資訊（含已上傳場次數與未過期登入工作階段數）
export async function getAccountInfo(userId: number): Promise<AccountInfo | null> {
  await ready();
  const now = Date.now();
  const [userRow, matchRow, sessionRow] = await Promise.all([
    db
      .selectFrom("users")
      .select(["username", "created_at"])
      .where("id", "=", userId)
      .executeTakeFirst(),
    db
      .selectFrom("matches")
      .select((eb) => eb.fn.countAll().as("total"))
      .where("user_id", "=", userId)
      .executeTakeFirst(),
    db
      .selectFrom("sessions")
      .select((eb) => eb.fn.countAll().as("total"))
      .where("user_id", "=", userId)
      .where("expires_at", ">=", now)
      .executeTakeFirst(),
  ]);
  if (!userRow) return null;
  return {
    username: userRow.username,
    createdAt: toIso(userRow.created_at),
    matchCount: Number(matchRow?.total ?? 0),
    activeSessions: Number(sessionRow?.total ?? 0),
  };
}
