import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "soj-gl-unit-"));
const dbFile = path.join(tmpDir, "test.db");

// 預先建立「舊版資料庫」結構（缺少 public_id、team_defaults_loaded、updated_at、spring_consumed），
// 用來驗證 ready() 啟動遷移會自動補齊欄位並保留既有資料。
function seedLegacySchema(): void {
  const sqlite = new Database(dbFile);
  sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      ally_name TEXT NOT NULL,
      ally_count INTEGER NOT NULL,
      enemy_name TEXT NOT NULL,
      enemy_count INTEGER NOT NULL,
      share_token TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      side INTEGER NOT NULL,
      name TEXT NOT NULL,
      cls TEXT NOT NULL,
      kills INTEGER NOT NULL,
      assists INTEGER NOT NULL,
      resources INTEGER NOT NULL,
      player_damage INTEGER NOT NULL,
      building_damage INTEGER NOT NULL,
      healing INTEGER NOT NULL,
      damage_taken INTEGER NOT NULL,
      deaths INTEGER NOT NULL,
      purify INTEGER NOT NULL,
      burn INTEGER NOT NULL
    );
    CREATE TABLE match_team_assignments (
      match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      player_name TEXT NOT NULL,
      main_team TEXT NOT NULL,
      sub_role TEXT,
      PRIMARY KEY (match_id, player_name)
    );

    INSERT INTO users (id, username, password_hash) VALUES (1, 'owner', 'hash1');
    INSERT INTO users (id, username, password_hash) VALUES (2, 'other', 'hash2');

    INSERT INTO matches (id, user_id, title, ally_name, ally_count, enemy_name, enemy_count, share_token, created_at)
      VALUES (1, 1, '舊版場次', '我方幫會', 1, '對方幫會', 1, NULL, '2026-10-17 12:00:00');
    INSERT INTO players (match_id, side, name, cls, kills, assists, resources, player_damage, building_damage, healing, damage_taken, deaths, purify, burn)
      VALUES (1, 0, '阿明', '九靈', 15, 40, 0, 5000000, 10000, 0, 2000000, 3, 0, 25);
    INSERT INTO players (match_id, side, name, cls, kills, assists, resources, player_damage, building_damage, healing, damage_taken, deaths, purify, burn)
      VALUES (1, 1, '敵手', '素問', 0, 80, 0, 100000, 0, 8000000, 3000000, 2, 10, 0);
    INSERT INTO match_team_assignments (match_id, player_name, main_team, sub_role)
      VALUES (1, '阿明', '進攻', '保鑣');
  `);
  sqlite.close();
}

let dbModule: typeof import("@/lib/db");
let dataModule: typeof import("@/lib/data");

beforeAll(async () => {
  seedLegacySchema();
  process.env.DB_DIALECT = "sqlite";
  process.env.DATABASE_URL = dbFile;
  // 確保每個測試檔取得乾淨的 Kysely 單例連線
  const g = globalThis as typeof globalThis & {
    __appDb?: unknown;
    __appDbReady?: unknown;
  };
  delete g.__appDb;
  delete g.__appDbReady;

  dbModule = await import("@/lib/db");
  dataModule = await import("@/lib/data");
  await dbModule.ready();
});

afterAll(async () => {
  await dbModule?.db.destroy();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("db helpers and legacy schema migration", () => {
  it("preserves legacy accounts as active members and defaults to open registration", async () => {
    const users = await dbModule.db.selectFrom("users").select(["role", "disabled"]).execute();
    expect(users).toEqual(Array(2).fill({ role: "user", disabled: 0 }));
    expect(await dbModule.getSiteSettings()).toMatchObject({
      registration: 1, maintenance: 0, upload_mb: 5, match_limit: 0,
    });
  });

  it("normalizes timestamps with toIso", () => {
    expect(dbModule.toIso(null)).toBe("");
    expect(dbModule.toIso(undefined)).toBe("");
    expect(dbModule.toIso(new Date("2026-12-06T11:00:00.000Z"))).toBe("2026-12-06T11:00:00.000Z");
    expect(dbModule.toIso("2026-12-06 11:00:00")).toBe("2026-12-06T11:00:00Z");
    expect(dbModule.toIso("2026-12-06T11:00:00Z")).toBe("2026-12-06T11:00:00Z");
  });

  it("generates unique 22-char URL-safe public IDs", () => {
    const a = dbModule.newPublicId();
    const b = dbModule.newPublicId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(b).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a).not.toBe(b);
  });

  it("migrates legacy tables, backfills public_id, seeds default teams, and keeps legacy spring_consumed as NULL", async () => {
    const tables = await dbModule.db.introspection.getTables();
    const colsOf = (name: string) =>
      tables.find((t) => t.name === name)?.columns.map((c) => c.name) ?? [];

    expect(colsOf("matches")).toEqual(
      expect.arrayContaining(["public_id", "team_defaults_loaded", "played_at", "note"])
    );
    expect(colsOf("players")).toContain("spring_consumed");
    expect(colsOf("match_team_assignments")).toContain("updated_at");

    const teams = await dataModule.getUserTeams(1);
    const subRoles = await dataModule.getUserSubRoles(1);
    expect(teams.map((t) => t.name)).toEqual(dbModule.DEFAULT_TEAM_NAMES);
    expect(subRoles.map((s) => s.name)).toEqual(dbModule.DEFAULT_SUB_ROLE_NAMES);

    const matches = await dataModule.getUserMatches(1);
    expect(matches).toHaveLength(1);
    // 對外 id 必為隨機 public_id，不可是資料庫內部自增 id ("1")
    expect(matches[0].id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(matches[0].id).not.toBe("1");
    expect(matches[0].createdAt).toBe("2026-10-17T12:00:00Z");
    expect(matches[0].playedAt).toBeNull();
    expect(matches[0].note).toBeNull();

    const legacyDetail = await dataModule.getMatchForUser(matches[0].id, 1);
    expect(legacyDetail).not.toBeNull();
    expect(legacyDetail!.ally[0]).toMatchObject({
      name: "阿明",
      cls: "九靈",
      kills: 15,
      springConsumed: null,
      burn: 25,
    });

    const overrides = await dataModule.getMatchTeamOverrides(matches[0].id);
    expect(overrides["阿明"]).toEqual({ mainTeam: "進攻", subRole: "保鑣" });
  });
});

describe("data layer privacy, new-format spring persistence, and roster aggregation", () => {
  it("enforces owner isolation, share token access, new-format spring_consumed=0, and latest class in ally roster", async () => {
    const newPublicId = dbModule.newPublicId();
    const shareToken = dbModule.newPublicId();
    const newMatchId = await dbModule.insertReturningId("matches", {
      public_id: newPublicId,
      user_id: 1,
      title: "新版場次",
      ally_name: "我方幫會",
      ally_count: 2,
      enemy_name: "對方幫會",
      enemy_count: 1,
      share_token: shareToken,
      created_at: "2026-12-06 18:43:17",
    });

    await dbModule.db
      .insertInto("players")
      .values([
        {
          match_id: newMatchId,
          side: 0,
          name: "阿明",
          cls: "滄瀾", // 轉職後的最新職業
          kills: 20,
          spring_consumed: 4,
          assists: 50,
          resources: 0,
          player_damage: 8000000,
          building_damage: 100000,
          healing: 0,
          damage_taken: 3000000,
          deaths: 2,
          purify: 0,
          burn: 0,
        },
        {
          match_id: newMatchId,
          side: 0,
          name: "小花",
          cls: "素問",
          kills: 0,
          spring_consumed: 0, // 新版 0 次必須維持 0 而非 null
          assists: 120,
          resources: 0,
          player_damage: 200000,
          building_damage: 0,
          healing: 90000000,
          damage_taken: 40000000,
          deaths: 1,
          purify: 14,
          burn: 0,
        },
        {
          match_id: newMatchId,
          side: 1,
          name: "對方輸出",
          cls: "碎夢",
          kills: 1,
          spring_consumed: 2,
          assists: 10,
          resources: 0,
          player_damage: 4000000,
          building_damage: 0,
          healing: 0,
          damage_taken: 2000000,
          deaths: 5,
          purify: 0,
          burn: 0,
        },
      ])
      .execute();

    // 另一帳號不得讀取 owner 的場次，且以內部 id 查不到
    expect(await dataModule.getMatchForUser(newPublicId, 2)).toBeNull();
    expect(await dataModule.getMatchForUser(String(newMatchId), 1)).toBeNull();

    // 分享頁可透過 share_token 唯讀存取，且回傳 public_id 與完整新版數據
    const shared = await dataModule.getMatchByShareToken(shareToken);
    expect(shared).not.toBeNull();
    expect(shared!.id).toBe(newPublicId);
    expect(shared!.ally.find((p) => p.name === "阿明")?.springConsumed).toBe(4);
    expect(shared!.ally.find((p) => p.name === "小花")?.springConsumed).toBe(0);
    expect(shared!.enemy[0].springConsumed).toBe(2);
    expect(await dataModule.getMatchByShareToken("invalid-token")).toBeNull();

    // 我方名單只包含 side=0、合併場次數、取最近一場職業
    const roster = await dataModule.getAllyRoster(1);
    expect(roster).toEqual(
      expect.arrayContaining([
        { name: "阿明", cls: "滄瀾", matchCount: 2 },
        { name: "小花", cls: "素問", matchCount: 1 },
      ])
    );
    expect(roster.some((r) => r.name === "對方輸出" || r.name === "敵手")).toBe(false);

    // 跨場歷史索引只含該使用者的場次且使用 public_id
    const history = await dataModule.getPlayerHistoryIndex(1);
    expect(history.every((h) => h.matchId !== "1" && h.matchId !== String(newMatchId))).toBe(true);
    expect(await dataModule.getPlayerHistoryIndex(2)).toEqual([]);
  });

  it("paginates user matches with DB limit/offset, clamping, ordering, and public_id", async () => {
    const pagerUserId = await dbModule.insertReturningId("users", {
      username: "pager",
      password_hash: "hash3",
    });

    // 空使用者回傳 0 筆且總頁數至少為 1
    expect(await dataModule.getUserMatchesPage(pagerUserId, 1, 10)).toEqual({
      matches: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });

    // 建立 12 筆場次（其中 11、12 同時間，驗證 created_at DESC 與 id DESC 排序且跨頁不重不漏）
    for (let i = 1; i <= 12; i++) {
      const day = Math.min(i, 11);
      await dbModule.insertReturningId("matches", {
        public_id: dbModule.newPublicId(),
        user_id: pagerUserId,
        title: `場次 ${i}`,
        ally_name: "我方",
        ally_count: 1,
        enemy_name: "對方",
        enemy_count: 1,
        created_at: `2026-12-${String(day).padStart(2, "0")} 12:00:00`,
      });
    }

    const p1 = await dataModule.getUserMatchesPage(pagerUserId, 1, 10);
    expect(p1.total).toBe(12);
    expect(p1.totalPages).toBe(2);
    expect(p1.page).toBe(1);
    expect(p1.pageSize).toBe(10);
    expect(p1.matches.map((m) => m.title)).toEqual([
      "場次 12",
      "場次 11",
      "場次 10",
      "場次 9",
      "場次 8",
      "場次 7",
      "場次 6",
      "場次 5",
      "場次 4",
      "場次 3",
    ]);
    expect(p1.matches.every((m) => /^[A-Za-z0-9_-]{22}$/.test(m.id))).toBe(true);

    const p2 = await dataModule.getUserMatchesPage(pagerUserId, 2, 10);
    expect(p2.page).toBe(2);
    expect(p2.matches.map((m) => m.title)).toEqual(["場次 2", "場次 1"]);

    // 確保第 1 頁與第 2 頁無重複
    const allIds = [...p1.matches, ...p2.matches].map((m) => m.id);
    expect(new Set(allIds).size).toBe(12);

    // 超出範圍與非法頁碼皆夾回合法邊界
    expect((await dataModule.getUserMatchesPage(pagerUserId, 99, 10)).page).toBe(2);
    expect((await dataModule.getUserMatchesPage(pagerUserId, 0, 10)).page).toBe(1);
    expect((await dataModule.getUserMatchesPage(pagerUserId, -5, 10)).page).toBe(1);

    // 帳號隔離：不可混入 owner 的場次
    expect((await dataModule.getUserMatchesPage(2, 1, 10)).total).toBe(0);
  });

  it("paginates player names, aggregates full-history player detail, and filters/sorts/paginates ally roster", async () => {
    const bulkUserId = await dbModule.insertReturningId("users", {
      username: "bulkuser",
      password_hash: "hash4",
    });

    // 空使用者
    expect(await dataModule.getPlayerNamesPage(bulkUserId, { page: 1, pageSize: 10 })).toEqual({
      players: [],
      total: 0,
      hasAnyData: false,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
    expect(
      await dataModule.getAllyRosterPage(bulkUserId, {
        teamNames: [],
        subRoleNames: [],
        teamFilter: "未分團",
        page: 1,
        pageSize: 10,
      })
    ).toMatchObject({ entries: [], totalFiltered: 0, totalRoster: 0, totalPages: 1 });

    await dbModule.db
      .insertInto("user_teams")
      .values([
        { user_id: bulkUserId, name: "進攻", sort_order: 0 },
        { user_id: bulkUserId, name: "防守", sort_order: 1 },
      ])
      .execute();
    await dbModule.db
      .insertInto("user_sub_roles")
      .values([{ user_id: bulkUserId, name: "保鑣", sort_order: 0 }])
      .execute();

    // 建立 12 場比賽：
    // - 「主力」登場於全部 12 場（第 1~10 場舊版 NULL、第 11 場 0、第 12 場 2），且在第 12 場轉職為「龍吟」
    // - 「隊友02」..「隊友12」各登場 1 場（我方，總共 12 位不重複我方玩家）
    // - 「敵方01」登場 1 場（side=1，不該出現在我方名單，但要出現在 /players 列表）
    // - 「特殊_100%」登場 1 場（side=0，測試 LIKE 萬用字元跳脫）
    const playerRows: Array<{
      match_id: number;
      side: number;
      name: string;
      cls: string;
      kills: number;
      spring_consumed: number | null;
      assists: number;
      resources: number;
      player_damage: number;
      building_damage: number;
      healing: number;
      damage_taken: number;
      deaths: number;
      purify: number;
      burn: number;
    }> = [];

    for (let i = 1; i <= 12; i++) {
      const matchId = await dbModule.insertReturningId("matches", {
        public_id: dbModule.newPublicId(),
        user_id: bulkUserId,
        title: `第 ${i} 場`,
        ally_name: "我方幫",
        ally_count: 2,
        enemy_name: "對方幫",
        enemy_count: 1,
        created_at: `2026-11-${String(i).padStart(2, "0")} 12:00:00`,
      });
      playerRows.push({
        match_id: matchId,
        side: 0,
        name: "主力",
        cls: i === 12 ? "龍吟" : "碎夢",
        kills: 10,
        spring_consumed: i <= 10 ? null : i === 11 ? 0 : 2,
        assists: 20,
        resources: 0,
        player_damage: 1000000,
        building_damage: 0,
        healing: 0,
        damage_taken: 500000,
        deaths: 2,
        purify: 0,
        burn: 0,
      });
      if (i >= 2) {
        playerRows.push({
          match_id: matchId,
          side: 0,
          name: `隊友${String(i).padStart(2, "0")}`,
          cls: i % 2 === 0 ? "素問" : "鐵衣",
          kills: i,
          spring_consumed: null,
          assists: 5,
          resources: 0,
          player_damage: 200000,
          building_damage: 0,
          healing: 0,
          damage_taken: 100000,
          deaths: 1,
          purify: 0,
          burn: 0,
        });
      }
      if (i === 1) {
        playerRows.push({
          match_id: matchId,
          side: 0,
          name: "特殊_100%",
          cls: "九靈",
          kills: 3,
          spring_consumed: null,
          assists: 4,
          resources: 0,
          player_damage: 300000,
          building_damage: 0,
          healing: 0,
          damage_taken: 100000,
          deaths: 1,
          purify: 0,
          burn: 10,
        });
        playerRows.push({
          match_id: matchId,
          side: 1,
          name: "敵方01",
          cls: "神相",
          kills: 5,
          spring_consumed: null,
          assists: 8,
          resources: 0,
          player_damage: 400000,
          building_damage: 0,
          healing: 0,
          damage_taken: 100000,
          deaths: 2,
          purify: 0,
          burn: 0,
        });
      }
    }

    for (let i = 0; i < playerRows.length; i += 20) {
      await dbModule.db.insertInto("players").values(playerRows.slice(i, i + 20)).execute();
    }

    await dbModule.db
      .insertInto("team_assignments")
      .values([
        { user_id: bulkUserId, player_name: "主力", main_team: "進攻", sub_role: "保鑣" },
        { user_id: bulkUserId, player_name: "隊友02", main_team: "防守", sub_role: null },
        { user_id: bulkUserId, player_name: "隊友03", main_team: "進攻", sub_role: null },
      ])
      .execute();

    // /players 左側名單：13 我方 + 1 敵方 = 14 位，每頁 10 筆
    const namesP1 = await dataModule.getPlayerNamesPage(bulkUserId, { page: 1, pageSize: 10 });
    expect(namesP1.total).toBe(14);
    expect(namesP1.totalPages).toBe(2);
    expect(namesP1.hasAnyData).toBe(true);
    expect(namesP1.players).toHaveLength(10);
    expect(namesP1.players[0]).toEqual({ name: "主力", matchCount: 12 });

    const namesP2 = await dataModule.getPlayerNamesPage(bulkUserId, { page: 2, pageSize: 10 });
    expect(namesP2.players).toHaveLength(4);
    expect(new Set([...namesP1.players, ...namesP2.players].map((p) => p.name)).size).toBe(14);

    // 搜尋跳脫 % 和 _，且查無結果時 hasAnyData 仍為 true
    const special = await dataModule.getPlayerNamesPage(bulkUserId, { search: "_100%", page: 1, pageSize: 10 });
    expect(special.players.map((p) => p.name)).toEqual(["特殊_100%"]);
    const noMatch = await dataModule.getPlayerNamesPage(bulkUserId, { search: "不存在的玩家", page: 1, pageSize: 10 });
    expect(noMatch).toMatchObject({ players: [], total: 0, hasAnyData: true, totalPages: 1 });

    // /players 單一玩家明細：統計涵蓋全部 12 場（含清泉 2 次），明細由新到舊每頁 10 筆
    const detailP1 = await dataModule.getPlayerDetailPage(bulkUserId, "主力", { page: 1, pageSize: 10 });
    expect(detailP1).not.toBeNull();
    expect(detailP1!.total).toBe(12);
    expect(detailP1!.totalPages).toBe(2);
    expect(detailP1!.summary.matches).toBe(12);
    expect(detailP1!.summary.hasAnySpring).toBe(true);
    expect(detailP1!.summary.kills).toBeCloseTo((120 + 2) / 12);
    expect(detailP1!.summary.kda).toBeCloseTo((120 + 2 + 240) / 24);
    expect(detailP1!.entries[0].matchTitle).toBe("第 12 場");
    expect(detailP1!.entries[9].matchTitle).toBe("第 3 場");
    expect(detailP1!.entries.every((e) => /^[A-Za-z0-9_-]{22}$/.test(e.matchId))).toBe(true);

    const detailP2 = await dataModule.getPlayerDetailPage(bulkUserId, "主力", { page: 2, pageSize: 10 });
    expect(detailP2!.entries.map((e) => e.matchTitle)).toEqual(["第 2 場", "第 1 場"]);
    expect(await dataModule.getPlayerDetailPage(bulkUserId, "不存在", { page: 1, pageSize: 10 })).toBeNull();

    // 純舊版玩家 hasAnySpring 必須為 false
    const legacyPlayer = await dataModule.getPlayerDetailPage(bulkUserId, "敵方01", { page: 1, pageSize: 10 });
    expect(legacyPlayer!.summary.hasAnySpring).toBe(false);

    // /teams 我方陣容：排除敵方，共 13 位（主力 + 隊友02..12 + 特殊_100%）
    const rosterP1 = await dataModule.getAllyRosterPage(bulkUserId, {
      teamNames: ["進攻", "防守"],
      subRoleNames: ["保鑣"],
      sortKey: "matchCount",
      sortDesc: true,
      page: 1,
      pageSize: 10,
    });
    expect(rosterP1.totalRoster).toBe(13);
    expect(rosterP1.totalFiltered).toBe(13);
    expect(rosterP1.totalPages).toBe(2);
    expect(rosterP1.entries[0]).toEqual({ name: "主力", cls: "龍吟", matchCount: 12 }); // 取最近一場職業「龍吟」
    expect(rosterP1.teamCounts).toEqual({ 進攻: 2, 防守: 1, 未分團: 10 });
    expect(rosterP1.subCounts).toEqual({ 保鑣: 1 });
    expect(rosterP1.classes).toEqual(["九靈", "素問", "鐵衣", "龍吟"]);

    // 篩選未分團與職業
    const unassigned = await dataModule.getAllyRosterPage(bulkUserId, {
      teamNames: ["進攻", "防守"],
      subRoleNames: ["保鑣"],
      teamFilter: "未分團",
      page: 1,
      pageSize: 10,
    });
    expect(unassigned.totalFiltered).toBe(10);
    expect(unassigned.entries.some((e) => e.name === "主力" || e.name === "敵方01")).toBe(false);

    // 沒有建立任何主團時篩選「未分團」仍可正常查詢（不可產生空 NOT IN ()）
    const noTeamsUnassigned = await dataModule.getAllyRosterPage(bulkUserId, {
      teamNames: [],
      subRoleNames: [],
      teamFilter: "未分團",
      page: 1,
      pageSize: 10,
    });
    expect(noTeamsUnassigned.totalFiltered).toBe(13);
    expect(noTeamsUnassigned.entries).toHaveLength(10);

    // 篩選轉職後的最新職業「龍吟」，只應出現「主力」
    const dragons = await dataModule.getAllyRosterPage(bulkUserId, {
      teamNames: ["進攻", "防守"],
      subRoleNames: ["保鑣"],
      clsFilter: "龍吟",
      page: 1,
      pageSize: 10,
    });
    expect(dragons.entries.map((e) => e.name)).toEqual(["主力"]);
    expect(dragons.assignments["主力"]).toEqual({ mainTeam: "進攻", subRole: "保鑣" });
    expect(dragons.teamCounts).toEqual({ 進攻: 2, 防守: 1, 未分團: 10 }); // 統計仍涵蓋全部名單

    // 舊職業「碎夢」已無人使用，不應再出現在查詢結果
    const oldCls = await dataModule.getAllyRosterPage(bulkUserId, {
      teamNames: ["進攻", "防守"],
      subRoleNames: ["保鑣"],
      clsFilter: "碎夢",
      page: 1,
      pageSize: 10,
    });
    expect(oldCls.entries).toEqual([]);
  });

  it("orders matches and latest class by COALESCE(played_at, created_at), exposes note on share page, and counts active sessions", async () => {
    expect(dbModule.toDbTimestamp(new Date("2026-12-06T11:30:45.000Z"))).toBe(
      "2026-12-06 11:30:45"
    );

    const editUserId = await dbModule.insertReturningId("users", {
      username: "edituser",
      password_hash: "hash5",
    });
    const pubA = dbModule.newPublicId();
    const pubB = dbModule.newPublicId();
    const shareB = dbModule.newPublicId();

    const matchA = await dbModule.insertReturningId("matches", {
      public_id: pubA,
      user_id: editUserId,
      title: "上傳較早但比賽較晚",
      ally_name: "甲幫",
      ally_count: 1,
      enemy_name: "乙幫",
      enemy_count: 1,
      created_at: "2026-10-01 12:00:00",
      played_at: dbModule.toDbTimestamp(new Date("2026-12-20T12:00:00Z")),
      note: null,
    });
    const matchB = await dbModule.insertReturningId("matches", {
      public_id: pubB,
      user_id: editUserId,
      title: "上傳較晚但比賽較早",
      ally_name: "甲幫",
      ally_count: 1,
      enemy_name: "乙幫",
      enemy_count: 1,
      share_token: shareB,
      created_at: "2026-12-10 12:00:00",
      played_at: dbModule.toDbTimestamp(new Date("2026-10-10T12:00:00Z")),
      note: "本場重點：守好中路高地",
    });

    await dbModule.db
      .insertInto("players")
      .values([
        {
          match_id: matchA,
          side: 0,
          name: "測試員",
          cls: "龍吟", // 比賽較晚，應為最新職業
          kills: 10,
          spring_consumed: 0,
          assists: 20,
          resources: 0,
          player_damage: 100,
          building_damage: 0,
          healing: 0,
          damage_taken: 100,
          deaths: 1,
          purify: 0,
          burn: 0,
        },
        {
          match_id: matchB,
          side: 0,
          name: "測試員",
          cls: "素問", // 比賽較早
          kills: 0,
          spring_consumed: 0,
          assists: 50,
          resources: 0,
          player_damage: 10,
          building_damage: 0,
          healing: 100,
          damage_taken: 100,
          deaths: 1,
          purify: 5,
          burn: 0,
        },
      ])
      .execute();

    // 場次排序以 played_at 優先
    const listed = await dataModule.getUserMatchesPage(editUserId, 1, 10);
    expect(listed.matches.map((m) => m.id)).toEqual([pubA, pubB]);
    expect(listed.matches[0].playedAt).toBe("2026-12-20T12:00:00Z");
    expect(listed.matches[1].note).toBe("本場重點：守好中路高地");

    // 分享頁同步顯示備註與比賽時間
    const shared = await dataModule.getMatchByShareToken(shareB);
    expect(shared!.note).toBe("本場重點：守好中路高地");
    expect(shared!.playedAt).toBe("2026-10-10T12:00:00Z");

    // 最新職業以 played_at 較晚的「龍吟」為準
    const roster = await dataModule.getAllyRosterPage(editUserId, {
      teamNames: [],
      subRoleNames: [],
      page: 1,
      pageSize: 10,
    });
    expect(roster.entries[0]).toEqual({ name: "測試員", cls: "龍吟", matchCount: 2 });

    // /players 明細排序以 played_at DESC 為準
    const detail = await dataModule.getPlayerDetailPage(editUserId, "測試員", {
      page: 1,
      pageSize: 10,
    });
    expect(detail!.entries.map((e) => e.matchId)).toEqual([pubA, pubB]);

    // 帳號資訊僅統計未過期 session
    await dbModule.db
      .insertInto("sessions")
      .values([
        { token: "active-1", user_id: editUserId, expires_at: Date.now() + 60_000 },
        { token: "active-2", user_id: editUserId, expires_at: Date.now() + 120_000 },
        { token: "expired-1", user_id: editUserId, expires_at: Date.now() - 60_000 },
      ])
      .execute();

    const info = await dataModule.getAccountInfo(editUserId);
    expect(info).toMatchObject({
      username: "edituser",
      matchCount: 2,
      activeSessions: 2,
    });
    expect(info!.createdAt.length).toBeGreaterThan(0);
  });
});
