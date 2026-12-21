import { describe, expect, it } from "vitest";
import {
  fmtAvg,
  fmtCompact,
  fmtDate,
  fmtInt,
  fmtKda,
  fmtKills,
  fmtPct,
  kdaOf,
} from "@/lib/format";

describe("format helpers", () => {
  it("formats integers with zh-TW thousands separators", () => {
    expect(fmtInt(0)).toBe("0");
    expect(fmtInt(1234567)).toBe("1,234,567");
  });

  it("formats kills as plain integer for legacy and kills/spring for new format", () => {
    expect(fmtKills(31, null)).toBe("31");
    expect(fmtKills(0, 0)).toBe("0/0");
    expect(fmtKills(38, 6)).toBe("38/6");
    expect(fmtKills(1234, 56)).toBe("1,234/56");
  });

  it("compacts numbers >= 10,000 while keeping smaller values intact", () => {
    expect(fmtCompact(9999)).toBe("9,999");
    expect(fmtCompact(-9999)).toBe("-9,999");
    expect(fmtCompact(10000)).toBe("1萬");
    expect(fmtCompact(25134000)).toBe("2513.4萬");
    expect(fmtCompact(1720000000)).toBe("17.2億");
  });

  it("computes KDA using (kills + spring + assists) / max(deaths, 1)", () => {
    expect(kdaOf(10, 0, 20)).toBe(30);
    expect(kdaOf(10, 1, 20)).toBe(30);
    expect(kdaOf(10, 4, 20)).toBe(7.5);
    expect(kdaOf(10, 4, 20, null)).toBe(7.5);
    expect(kdaOf(10, 4, 20, 6)).toBe(9);
    expect(fmtKda(10, 0, 20)).toBe("30.0");
    expect(fmtKda(10, 4, 20, 6)).toBe("9.0");
    expect(fmtKda(0, 0, 0, 0)).toBe("0.0");
  });

  it("formats averages cleanly without trailing .0 and compacts large values", () => {
    expect(fmtAvg(12)).toBe("12");
    expect(fmtAvg(12.34)).toBe("12.3");
    expect(fmtAvg(15000)).toBe("1.5萬");
  });

  it("formats ratios as 1-decimal percentages", () => {
    expect(fmtPct(0)).toBe("0.0%");
    expect(fmtPct(0.1234)).toBe("12.3%");
    expect(fmtPct(1)).toBe("100.0%");
  });

  it("renders an explicit local time with a consistent date separator", () => {
    expect(fmtDate("2026-12-06T16:30:00Z", "Asia/Taipei")).toBe("2026/12/07 00:30");
    expect(fmtDate("2026-12-06 16:30:00", "UTC")).toBe("2026/12/06 16:30");
  });

  it("parses both SQLite UTC timestamps and ISO strings in fmtDate", () => {
    const fromSqlite = fmtDate("2026-12-06 10:30:00");
    const fromIso = fmtDate("2026-12-06T10:30:00Z");
    expect(fromSqlite).toBe(fromIso);
    expect(fromSqlite.length).toBeGreaterThan(0);
  });
});
