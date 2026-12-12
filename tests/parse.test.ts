import { describe, expect, it } from "vitest";
import { decodeCsv, parseGuildWarCsv } from "@/lib/parse";

const OLD_CSV = [
  '"歲歲有今朝","2"',
  '"玩家名字","職業","擊敗","助攻","資源","對玩家傷害","對建築傷害","治療值","承受傷害","重傷","化羽/清泉","焚骨"',
  '"云云乄","碎夢","31","90","780","40,352,237","94344","8000","20575447","2","0","0"',
  '"鈴雨","素問","0","33","0","1158092","345324","60103109","36190921","8","13","0"',
  "",
  '"雨夢江南","1"',
  '"玩家名字","職業","擊敗","助攻","資源","對玩家傷害","對建築傷害","治療值","承受傷害","重傷","化羽/清泉","焚骨"',
  '"君紫宸","九靈","14","116","0","64005354","430670","0","20893284","6","0","20"',
].join("\r\n");

const NEW_CSV = [
  '"歲歲有今朝","3"',
  '"玩家名字","職業","擊敗/清泉","助攻","資源","對玩家傷害","對建築傷害","治療值","承受傷害","重傷","復活/清泉","焚骨"',
  '"莫言殤寂天涯","碎夢"," 38/6","90","0","68688712","313061","6000","36012404","5","0","0"',
  '"帝久","滄瀾"," 20/3","104","0","73677072","32614226","0","81921583","6","0","0"',
  '"殊辭胖嘟嘟","素問"," 0/0","524","0","1625589","0","142872176","50797336","1","16","0"',
  "",
  '"雨夢江南","2"',
  '"玩家名字","職業","擊敗/清泉","助攻","資源","對玩家傷害","對建築傷害","治療值","承受傷害","重傷","復活/清泉","焚骨"',
  '"外功攻擊","滄瀾"," 1/2","23","0","13029138","21503962","345593","46659314","17","0","0"',
  '"竹蘭","九靈"," 19/8","149","0","116054818","189129","38000","54924446","8","0","38"',
].join("\n");

describe("parseGuildWarCsv", () => {
  it("parses legacy CSV format with springConsumed set to null", () => {
    const match = parseGuildWarCsv(OLD_CSV);
    expect(match.ally.guildName).toBe("歲歲有今朝");
    expect(match.ally.memberCount).toBe(2);
    expect(match.ally.players).toHaveLength(2);
    expect(match.enemy.guildName).toBe("雨夢江南");
    expect(match.enemy.players).toHaveLength(1);

    expect(match.ally.players[0]).toEqual({
      name: "云云乄",
      cls: "碎夢",
      kills: 31,
      springConsumed: null,
      assists: 90,
      resources: 780,
      playerDamage: 40352237,
      buildingDamage: 94344,
      healing: 8000,
      damageTaken: 20575447,
      deaths: 2,
      purify: 0,
      burn: 0,
    });
    expect(match.ally.players[1].purify).toBe(13);
    expect(match.ally.players[1].springConsumed).toBeNull();
    expect(match.enemy.players[0].burn).toBe(20);
    expect(match.enemy.players[0].springConsumed).toBeNull();
  });

  it("parses new CSV format with kills/spring splitting, 0/0 as 0, spring > kills, and 復活/清泉 -> purify", () => {
    const match = parseGuildWarCsv(NEW_CSV);
    expect(match.ally.players).toHaveLength(3);
    expect(match.enemy.players).toHaveLength(2);

    expect(match.ally.players[0]).toMatchObject({
      name: "莫言殤寂天涯",
      cls: "碎夢",
      kills: 38,
      springConsumed: 6,
    });
    expect(match.ally.players[1]).toMatchObject({
      name: "帝久",
      cls: "滄瀾",
      kills: 20,
      springConsumed: 3,
    });
    // 新版 0/0 必須為 0（不可為 null），且「復活/清泉」寫入 purify
    expect(match.ally.players[2]).toMatchObject({
      name: "殊辭胖嘟嘟",
      cls: "素問",
      kills: 0,
      springConsumed: 0,
      purify: 16,
    });
    // 清泉數可大於一般擊敗數（1/2，總擊敗 3）
    expect(match.enemy.players[0]).toMatchObject({
      name: "外功攻擊",
      cls: "滄瀾",
      kills: 1,
      springConsumed: 2,
    });
    expect(match.enemy.players[1]).toMatchObject({
      name: "竹蘭",
      cls: "九靈",
      kills: 19,
      springConsumed: 8,
      burn: 38,
    });
  });

  it("normalizes missing spring values to 0 when match contains new-format rows", () => {
    const csv = [
      '"甲幫","1"',
      '"玩家名字","職業","擊敗/清泉","助攻","資源","對玩家傷害","對建築傷害","治療值","承受傷害","重傷","復活/清泉","焚骨"',
      '"玩家A","龍吟","10","20","0","1000","0","0","500","1","0","0"',
      '"乙幫","1"',
      '"玩家B","碎夢"," 5/2","10","0","2000","0","0","600","2","0","0"',
    ].join("\n");

    const match = parseGuildWarCsv(csv);
    expect(match.ally.players[0].kills).toBe(10);
    expect(match.ally.players[0].springConsumed).toBe(0);
    expect(match.enemy.players[0].kills).toBe(5);
    expect(match.enemy.players[0].springConsumed).toBe(2);
  });

  it("unescapes doubled quotes inside CSV fields", () => {
    const csv = [
      '"我方""一隊""","1"',
      '"玩家""A""","血河","5","10","0","100","0","0","100","1","0","0"',
      '"對方幫會","1"',
      '"玩家B","鐵衣","0","5","0","50","0","0","500","0","0","0"',
    ].join("\n");

    const match = parseGuildWarCsv(csv);
    expect(match.ally.guildName).toBe('我方"一隊"');
    expect(match.ally.players[0].name).toBe('玩家"A"');
  });

  it("throws on malformed kills/spring cell", () => {
    const csv = [
      '"甲幫","1"',
      '"玩家A","龍吟","1/2/3","0","0","0","0","0","0","0","0","0"',
      '"乙幫","1"',
      '"玩家B","龍吟","0/0","0","0","0","0","0","0","0","0","0"',
    ].join("\n");
    expect(() => parseGuildWarCsv(csv)).toThrow(/擊敗\/清泉/);
  });

  it("throws when player rows appear before guild header", () => {
    const csv = '"玩家A","龍吟","1","0","0","0","0","0","0","0","0","0"';
    expect(() => parseGuildWarCsv(csv)).toThrow(/幫會標頭之前/);
  });

  it("throws when section count is not 2 or a section has no players", () => {
    expect(() => parseGuildWarCsv('"甲幫","1"\n"玩家A","龍吟","1","0","0","0","0","0","0","0","0","0"')).toThrow(
      /預期 2 個幫會區塊/
    );
    expect(() => parseGuildWarCsv('"甲幫","1"\n"乙幫","1"\n"玩家B","龍吟","1","0","0","0","0","0","0","0","0","0"')).toThrow(
      /沒有玩家資料/
    );
  });
});

describe("decodeCsv", () => {
  it("strips UTF-8 BOM", () => {
    const buf = Buffer.from('\uFEFF"歲歲有今朝","58"', "utf8");
    expect(decodeCsv(buf)).toBe('"歲歲有今朝","58"');
  });

  it("falls back to GB18030 when UTF-8 decoding produces replacement characters", () => {
    // GB18030 編碼的「玩家」：0xCD 0xE6 0xBC 0xD2
    const gbBuf = Buffer.from([0x22, 0xcd, 0xe6, 0xbc, 0xd2, 0x22]);
    expect(decodeCsv(gbBuf)).toBe('"玩家"');
  });
});
