import { describe, expect, it } from "vitest";
import {
  hasSpringData,
  metricAppliesToClass,
  teamLabel,
  totalKillsOf,
} from "@/lib/types";
import type { PlayerStats } from "@/lib/types";

function makePlayer(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return {
    name: "測試玩家",
    cls: "龍吟",
    kills: 10,
    springConsumed: null,
    assists: 20,
    resources: 0,
    playerDamage: 100000,
    buildingDamage: 0,
    healing: 0,
    damageTaken: 50000,
    deaths: 2,
    purify: 0,
    burn: 0,
    ...overrides,
  };
}

describe("domain type helpers", () => {
  it("distinguishes legacy (null) vs new-format (0 or positive) spring data", () => {
    expect(hasSpringData([])).toBe(false);
    expect(hasSpringData([makePlayer({ springConsumed: null })])).toBe(false);
    // 新版全場清泉皆為 0 時仍須識別為新版資料
    expect(hasSpringData([makePlayer({ springConsumed: 0 })])).toBe(true);
    expect(hasSpringData([makePlayer({ springConsumed: 3 })])).toBe(true);
  });

  it("computes totalKillsOf as kills + (springConsumed ?? 0)", () => {
    expect(totalKillsOf({ kills: 31, springConsumed: null })).toBe(31);
    expect(totalKillsOf({ kills: 12, springConsumed: 0 })).toBe(12);
    expect(totalKillsOf({ kills: 38, springConsumed: 6 })).toBe(44);
    expect(totalKillsOf({ kills: 1, springConsumed: 2 })).toBe(3);
  });

  it("restricts purify to 素問/潮光 and burn to 九靈 while allowing other metrics for all classes", () => {
    expect(metricAppliesToClass("purify", "素問")).toBe(true);
    expect(metricAppliesToClass("purify", "潮光")).toBe(true);
    expect(metricAppliesToClass("purify", "九靈")).toBe(false);
    expect(metricAppliesToClass("purify", "滄瀾")).toBe(false);

    expect(metricAppliesToClass("burn", "九靈")).toBe(true);
    expect(metricAppliesToClass("burn", "素問")).toBe(false);
    expect(metricAppliesToClass("burn", "滄瀾")).toBe(false);

    for (const cls of ["素問", "潮光", "九靈", "滄瀾", "碎夢", "鐵衣"]) {
      expect(metricAppliesToClass("kills", cls)).toBe(true);
    }
  });

  it("appends 團 suffix only when name does not already end with 團/隊/組/组", () => {
    expect(teamLabel("進攻")).toBe("進攻團");
    expect(teamLabel("第一團")).toBe("第一團");
    expect(teamLabel("機動隊")).toBe("機動隊");
    expect(teamLabel("拆塔組")).toBe("拆塔組");
    expect(teamLabel("拆塔组")).toBe("拆塔组");
  });
});
