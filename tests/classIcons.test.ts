import { describe, expect, it } from "vitest";
import { classIconIndex } from "@/lib/classIcons";

describe("classIconIndex", () => {
  it("matches both spellings to the same tile in the 4 × 3 atlas", () => {
    const names = ["九靈", "神相", "素問", "玄機", "潮光", "滄瀾", "鴻音", "龍吟", "碎夢", "鐵衣", "血河"];
    const aliases = ["九灵", "神相", "素问", "玄机", "潮光", "沧澜", "鸿音", "龙吟", "碎梦", "铁衣", "血河"];
    names.forEach((name, index) => {
      expect(classIconIndex(name)).toBe(index);
      expect(classIconIndex(aliases[index])).toBe(index);
    });
  });

  it("uses the last tile for unrecognized names", () => {
    expect(classIconIndex(" 新流派 ")).toBe(11);
    expect(classIconIndex("")).toBe(11);
    expect(classIconIndex(" 鴻音 ")).toBe(6);
  });
});
