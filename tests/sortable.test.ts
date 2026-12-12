import { describe, expect, it } from "vitest";
import { playerSortValue, sortBy } from "@/components/sortable";
import type { PlayerStats } from "@/lib/types";

const players: PlayerStats[] = [
  {
    name: "乙玩家",
    cls: "碎夢",
    kills: 20,
    springConsumed: 2, // 總擊敗 = 22
    assists: 10,
    resources: 0,
    playerDamage: 30000,
    buildingDamage: 0,
    healing: 0,
    damageTaken: 10000,
    deaths: 5, // KDA = (20 + 2 + 10) / 5 = 6.4
    purify: 0,
    burn: 0,
  },
  {
    name: "甲玩家",
    cls: "龍吟",
    kills: 15,
    springConsumed: 10, // 總擊敗 = 25（原始擊敗較低，但加上清泉後最高）
    assists: 20,
    resources: 0,
    playerDamage: 50000,
    buildingDamage: 0,
    healing: 0,
    damageTaken: 15000,
    deaths: 0, // KDA = (15 + 10 + 20) / 1 = 45
    purify: 0,
    burn: 0,
  },
  {
    name: "丙玩家",
    cls: "素問",
    kills: 0,
    springConsumed: null, // 總擊敗 = 0
    assists: 40,
    resources: 0,
    playerDamage: 1000,
    buildingDamage: 0,
    healing: 90000,
    damageTaken: 20000,
    deaths: 2, // KDA = (0 + 0 + 40) / 2 = 20
    purify: 12,
    burn: 0,
  },
];

describe("sortable helpers", () => {
  it("extracts total kills (kills + spring), spring-inclusive kda, and string values", () => {
    expect(playerSortValue(players[0], "kills")).toBe(22);
    expect(playerSortValue(players[1], "kills")).toBe(25);
    expect(playerSortValue(players[2], "kills")).toBe(0);
    expect(playerSortValue(players[0], "kda")).toBeCloseTo(6.4);
    expect(playerSortValue(players[1], "kda")).toBe(45);
    expect(playerSortValue(players[2], "kda")).toBe(20);
    expect(playerSortValue(players[0], "name")).toBe("乙玩家");
  });

  it("sorts players by kills + spring and KDA without mutating the original array", () => {
    const originalNames = players.map((p) => p.name);

    const byKillsDesc = sortBy(players, (p) => playerSortValue(p, "kills"), true);
    expect(byKillsDesc.map((p) => p.name)).toEqual(["甲玩家", "乙玩家", "丙玩家"]);

    const byKillsAsc = sortBy(players, (p) => playerSortValue(p, "kills"), false);
    expect(byKillsAsc.map((p) => p.name)).toEqual(["丙玩家", "乙玩家", "甲玩家"]);

    const byKdaDesc = sortBy(players, (p) => playerSortValue(p, "kda"), true);
    expect(byKdaDesc.map((p) => p.name)).toEqual(["甲玩家", "丙玩家", "乙玩家"]);

    expect(players.map((p) => p.name)).toEqual(originalNames);
  });

  it("applies tiebreak when primary sort values are equal", () => {
    const items = [
      { id: 2, score: 10 },
      { id: 1, score: 10 },
      { id: 3, score: 20 },
    ];
    const sorted = sortBy(
      items,
      (x) => x.score,
      true,
      (a, b) => a.id - b.id
    );
    expect(sorted.map((x) => x.id)).toEqual([3, 1, 2]);
  });
});
