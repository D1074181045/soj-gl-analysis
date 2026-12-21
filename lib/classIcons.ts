// 圖集按列排列，每列四格。別名僅用於圖示，不影響戰報中的名稱與分組。
const glyphs = [
  ["九靈", "九灵"], ["神相"], ["素問", "素问"], ["玄機", "玄机"],
  ["潮光"], ["滄瀾", "沧澜"], ["鴻音", "鸿音"], ["龍吟", "龙吟"],
  ["碎夢", "碎梦"], ["鐵衣", "铁衣"], ["血河"],
];
const byName = new Map<string, number>();
glyphs.forEach((names, index) => {
  names.forEach(name => byName.set(name, index));
});

export function classIconIndex(name: string) {
  return byName.get(name.trim()) ?? 11; // 斗笠
}
