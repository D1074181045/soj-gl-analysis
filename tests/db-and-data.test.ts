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
      expect.arrayContaining(["public_id", "team_defaults_loaded"])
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
});
