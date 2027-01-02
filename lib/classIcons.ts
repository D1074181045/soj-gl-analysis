export const classMetrics = { none: "無", purify: "化羽/清泉", burn: "焚骨" } as const;
export type ClassMetric = keyof typeof classMetrics;

export interface GameClass {
  id: string;
  name: string;
  aliases: string[];
  metric: ClassMetric;
  position: number;
  enabled: boolean;
  tile: number;
  iconId: string | null;
  version: number;
}

// 圖集按列排列，每列四格。內建識別碼及圖格不可隨顯示順序改動。
export const fallbackTile = 11;
const glyphs = [
  ["九靈", "九灵"], ["神相"], ["素問", "素问"], ["玄機", "玄机"],
  ["潮光"], ["滄瀾", "沧澜"], ["鴻音", "鸿音"], ["龍吟", "龙吟"],
  ["碎夢", "碎梦"], ["鐵衣", "铁衣"], ["血河"],
];

export const builtinClasses: GameClass[] = glyphs.map(([name, ...aliases], tile) => ({
  id: `builtin-${tile}`, name, aliases, tile, enabled: true, position: (tile + 1) * 10,
  metric: name === "九靈" ? "burn" : name === "素問" || name === "潮光" ? "purify" : "none",
  iconId: null, version: 0,
}));

export function classKey(name: string) {
  return name.normalize("NFKC").trim().toLowerCase();
}

// 別名對應相同圖示及統計規則，保留 CSV 的原始名稱與分組。
export function makeClassIndex(entries: GameClass[]) {
  const byName = new Map<string, GameClass>();
  for (const item of entries) {
    if (!item.enabled) continue;
    for (const name of [item.name, ...item.aliases]) byName.set(classKey(name), item);
  }
  const find = (name: string) => byName.get(classKey(name));
  const compare = (a: string, b: string) =>
    (find(a)?.position ?? Number.MAX_SAFE_INTEGER) - (find(b)?.position ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b, "zh-TW");
  return { find, compare };
}

export const defaultIndex = makeClassIndex(builtinClasses);

export function classIconIndex(name: string) {
  return defaultIndex.find(name)?.tile ?? fallbackTile;
}
