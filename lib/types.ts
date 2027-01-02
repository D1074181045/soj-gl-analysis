import { defaultIndex } from "./classIcons";

export interface PlayerStats {
  id?: number;
  name: string;
  cls: string;
  kills: number;
  springConsumed: number | null; // 新版「擊敗/清泉」的清泉擊殺數；舊版為 null；總擊敗為 kills + (springConsumed ?? 0)
  assists: number;
  resources: number;
  playerDamage: number;
  buildingDamage: number;
  healing: number;
  damageTaken: number;
  deaths: number;
  purify: number; // 化羽/清泉（新版 CSV 標題為「復活/清泉」，顯示維持「化羽/清泉」）
  burn: number; // 焚骨
}

export interface GuildSection {
  guildName: string;
  memberCount: number;
  players: PlayerStats[];
}

export interface ParsedMatch {
  ally: GuildSection;
  enemy: GuildSection;
}

export interface MatchSummary {
  id: string; // 對外的隨機 public id（非資料庫自增 id）
  title: string;
  allyName: string;
  allyCount: number;
  enemyName: string;
  enemyCount: number;
  shareToken: string | null;
  createdAt: string;
  playedAt: string | null; // 比賽日期時間（可空；排序以 playedAt ?? createdAt 計算）
  note: string | null; // 備註（同步顯示於公開分享頁）
}

export interface MatchDetail extends MatchSummary {
  ally: PlayerStats[];
  enemy: PlayerStats[];
}

export const METRIC_LABELS: Record<string, string> = {
  kills: "擊敗",
  deaths: "重傷",
  assists: "助攻",
  playerDamage: "對玩家傷害",
  buildingDamage: "對建築傷害",
  healing: "治療值",
  damageTaken: "承受傷害",
  resources: "資源",
  purify: "化羽/清泉",
  burn: "焚骨",
};

// 判斷玩家資料是否包含新版「擊敗/清泉」數據
export function hasSpringData(players: PlayerStats[]): boolean {
  return players.some((p) => p.springConsumed !== null);
}

// 總擊敗數：新版為「擊敗 + 清泉」，舊版（springConsumed 為 null）即為擊敗數
export function totalKillsOf(
  p: Pick<PlayerStats, "kills" | "springConsumed">
): number {
  return p.kills + (p.springConsumed ?? 0);
}

// 只有同職業比較使用專屬指標，未設定的職業仍顯示通用指標。
export function metricAppliesToClass(key: string, cls: string, index = defaultIndex): boolean {
  return (key !== "purify" && key !== "burn") || index.find(cls)?.metric === key;
}

// 分團：主團與副職皆由使用者自訂（每人各自的清單；預設主團進攻/機動/防守、預設副職保鑣/扛拆/空拆）
// 主團必選、單選；副職可不選、選則單選
export type MainTeam = string;
export type SubRole = string;
export const UNASSIGNED_LABEL = "未分團"; // 保留字，不可作為主團名稱

export interface UserTeam {
  id: number;
  name: string;
}

export interface UserSubRole {
  id: number;
  name: string;
}

// 顯示用：名稱未以「團/隊/組」結尾時補「團」（進攻 → 進攻團、第一團 → 第一團）
export function teamLabel(name: string): string {
  return /[團隊组組]$/.test(name) ? name : `${name}團`;
}

export interface TeamAssignment {
  mainTeam: MainTeam;
  subRole: SubRole | null;
}

// 玩家名字 → 分團設定（以名字為鍵、跨場次共用）
export type TeamMap = Record<string, TeamAssignment>;

export interface RosterEntry {
  name: string;
  cls: string; // 最近一場的職業
  matchCount: number;
}
