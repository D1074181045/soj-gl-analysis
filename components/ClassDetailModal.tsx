"use client";

import ClassLabel from "./ClassLabel";
import { useEffect, useMemo } from "react";
import type { PlayerStats } from "@/lib/types";
import { hasSpringData, metricAppliesToClass, totalKillsOf } from "@/lib/types";
import { fmtAvg, fmtCompact, fmtInt, fmtKda, fmtKills } from "@/lib/format";
import {
  ALLY_COLOR,
  ENEMY_COLOR,
  CompareRow,
  ContributionMeter,
  SeriesLegend,
  StatTile,
} from "./viz";
import { SortTh, useSortedPlayers } from "./sortable";

const SHARE_METRICS: { key: keyof PlayerStats; label: string }[] = [
  { key: "kills", label: "擊敗" },
  { key: "assists", label: "助攻" },
  { key: "playerDamage", label: "對玩家傷害" },
  { key: "buildingDamage", label: "對建築傷害" },
  { key: "healing", label: "治療值" },
  { key: "damageTaken", label: "承受傷害" },
  { key: "resources", label: "資源" },
  { key: "purify", label: "化羽/清泉" },
  { key: "burn", label: "焚骨" },
];

function numOf(p: PlayerStats, key: keyof PlayerStats): number {
  if (key === "kills") return totalKillsOf(p);
  return Number(p[key] ?? 0);
}

// 與對方同職業比較的指標（平均值；化羽/焚骨依職業過濾）
const VS_ENEMY_METRICS: {
  key: keyof PlayerStats;
  label: string;
  fmt: (n: number) => string;
}[] = [
  { key: "kills", label: "平均擊敗", fmt: fmtAvg },
  { key: "deaths", label: "平均重傷", fmt: fmtAvg },
  { key: "assists", label: "平均助攻", fmt: fmtAvg },
  { key: "playerDamage", label: "平均對玩家傷害", fmt: fmtCompact },
  { key: "buildingDamage", label: "平均對建築傷害", fmt: fmtCompact },
  { key: "healing", label: "平均治療值", fmt: fmtCompact },
  { key: "damageTaken", label: "平均承受傷害", fmt: fmtCompact },
  { key: "purify", label: "平均化羽/清泉", fmt: fmtAvg },
  { key: "burn", label: "平均焚骨", fmt: fmtAvg },
];

export default function ClassDetailModal({
  cls,
  team,
  guildName,
  sideLabel,
  opponents,
  opponentName,
  onClose,
  onSelectPlayer,
}: {
  cls: string;
  team: PlayerStats[];
  guildName: string;
  sideLabel: "我方" | "對方";
  opponents: PlayerStats[];
  opponentName: string;
  onClose: () => void;
  onSelectPlayer: (p: PlayerStats) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const hasSpring = hasSpringData(team) || hasSpringData(opponents);
  const killsLabel = hasSpring ? "擊敗/清泉" : "擊敗";

  const rawMembers = useMemo(
    () => team.filter((p) => p.cls === cls),
    [team, cls]
  );
  const { sorted: members, sort } = useSortedPlayers(rawMembers, "kills");

  const allClasses = useMemo(
    () => [...new Set(team.map((p) => p.cls))],
    [team]
  );

  // 該職業各指標的全隊佔比與職業間排名
  const shares = useMemo(() => {
    const totalOf = (players: PlayerStats[], key: keyof PlayerStats) =>
      players.reduce((s, p) => s + numOf(p, key), 0);
    return SHARE_METRICS.filter(({ key }) =>
      metricAppliesToClass(key as string, cls)
    )
      .map(({ key, label }) => {
        const value = totalOf(members, key);
        const teamTotal = totalOf(team, key);
        const classTotals = allClasses.map((c) =>
          totalOf(team.filter((p) => p.cls === c), key)
        );
        const rank = classTotals.filter((t) => t > value).length + 1;
        return {
          key,
          label: key === "kills" ? killsLabel : label,
          value,
          ratio: teamTotal > 0 ? value / teamTotal : 0,
          rank,
          teamTotal,
        };
      })
      .filter((s) => s.teamTotal > 0);
  }, [killsLabel, members, team, allClasses, cls]);

  const rawKills = members.reduce((s, p) => s + p.kills, 0);
  const springConsumed = members.reduce((s, p) => s + (p.springConsumed ?? 0), 0);
  const totalKills = rawKills + springConsumed;
  const deaths = members.reduce((s, p) => s + p.deaths, 0);
  const assists = members.reduce((s, p) => s + p.assists, 0);

  const enemyMembers = useMemo(
    () => opponents.filter((p) => p.cls === cls),
    [opponents, cls]
  );

  const vsEnemy = useMemo(() => {
    const avgOf = (players: PlayerStats[], key: keyof PlayerStats) =>
      players.length
        ? players.reduce((s, p) => s + numOf(p, key), 0) / players.length
        : 0;
    return VS_ENEMY_METRICS.filter(({ key }) =>
      metricAppliesToClass(key as string, cls)
    ).map(({ key, label, fmt }) => ({
      key,
      label: key === "kills" && hasSpring ? "平均擊敗/清泉" : label,
      fmt,
      a: avgOf(members, key),
      b: avgOf(enemyMembers, key),
    }));
  }, [hasSpring, members, enemyMembers, cls]);

  const ownColor = sideLabel === "我方" ? ALLY_COLOR : ENEMY_COLOR;
  const oppColor = sideLabel === "我方" ? ENEMY_COLOR : ALLY_COLOR;

  // 成員表格的職業專屬欄位
  const showPurify = metricAppliesToClass("purify", cls);
  const showBurn = metricAppliesToClass("burn", cls);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:py-12"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-xl border border-bdr bg-surface p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold"><ClassLabel name={cls} /></h3>
            <p className="mt-0.5 text-sm text-ink2">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{
                    background: sideLabel === "我方" ? "var(--ally)" : "var(--enemy)",
                  }}
                />
                {guildName}（{sideLabel}）
              </span>
              ・共 {members.length} 人
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="關閉"
            className="rounded-md border border-bdr px-2.5 py-1 text-sm text-ink2 hover:bg-wash cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <StatTile label="人數" value={members.length} />
          <StatTile
            label={hasSpring ? "總擊敗/清泉" : "總擊敗"}
            value={fmtInt(totalKills)}
            sub={
              hasSpring
                ? `擊敗 ${fmtInt(rawKills)} / 清泉 ${fmtInt(springConsumed)}`
                : undefined
            }
          />
          <StatTile label="總重傷" value={fmtInt(deaths)} />
          <StatTile label="總助攻" value={fmtInt(assists)} />
          <StatTile
            label="職業 KDA"
            value={fmtKda(totalKills, deaths, assists)}
            sub={hasSpring ? "（擊敗＋清泉＋助攻）÷ 重傷" : "（擊敗＋助攻）÷ 重傷"}
          />
        </div>

        <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
          全隊貢獻佔比（{guildName}，排名為 {allClasses.length} 個職業間比較）
        </h4>
        <div className="flex flex-col gap-3.5">
          {shares.map((s) => (
            <ContributionMeter
              key={s.key}
              label={s.label}
              value={s.value}
              ratio={s.ratio}
              rank={s.rank}
              total={allClasses.length}
              fmt={fmtCompact}
            />
          ))}
        </div>

        <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
          與對方{cls}對比（{opponentName}）
        </h4>
        {enemyMembers.length === 0 ? (
          <p className="rounded-lg border border-dashed border-baseline px-4 py-5 text-center text-sm text-muted">
            {opponentName} 沒有{cls}玩家，無法比較。
          </p>
        ) : (
          <div className="flex flex-col gap-3.5">
            <SeriesLegend
              items={[
                { label: `${guildName}（${members.length} 人）`, color: ownColor },
                {
                  label: `${opponentName}（${enemyMembers.length} 人）`,
                  color: oppColor,
                },
              ]}
            />
            <CompareRow
              label="人數"
              a={members.length}
              b={enemyMembers.length}
              fmt={fmtInt}
              colors={[ownColor, oppColor]}
            />
            {vsEnemy.map((m) => (
              <CompareRow
                key={m.key}
                label={m.label}
                a={m.a}
                b={m.b}
                fmt={m.fmt}
                colors={[ownColor, oppColor]}
              />
            ))}
          </div>
        )}

        <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
          職業成員（點欄位標題可排序，點選成員看個人詳情）
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-bdr text-left text-xs text-muted">
                <SortTh label="玩家" k="name" sort={sort} numeric={false} />
                <SortTh label={killsLabel} k="kills" sort={sort} />
                <SortTh label="重傷" k="deaths" sort={sort} />
                <SortTh label="助攻" k="assists" sort={sort} />
                <SortTh label="KDA" k="kda" sort={sort} />
                <SortTh label="對玩家傷害" k="playerDamage" sort={sort} />
                <SortTh label="治療值" k="healing" sort={sort} />
                <SortTh
                  label="承受傷害"
                  k="damageTaken"
                  sort={sort}
                  last={!showPurify && !showBurn}
                />
                {showPurify && (
                  <SortTh label="化羽/清泉" k="purify" sort={sort} last />
                )}
                {showBurn && <SortTh label="焚骨" k="burn" sort={sort} last />}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {members.map((p) => (
                <tr
                  key={p.id ?? p.name}
                  onClick={() => onSelectPlayer(p)}
                  className="cursor-pointer border-b border-grid hover:bg-wash"
                >
                  <td className="py-2 pr-3 font-medium">{p.name}</td>
                  <td
                    className="py-2 pr-3 text-right"
                    title={hasSpring ? `合計 ${fmtInt(totalKillsOf(p))}` : undefined}
                  >
                    {fmtKills(p.kills, hasSpring ? (p.springConsumed ?? 0) : null)}
                  </td>
                  <td className="py-2 pr-3 text-right">{fmtInt(p.deaths)}</td>
                  <td className="py-2 pr-3 text-right">{fmtInt(p.assists)}</td>
                  <td className="py-2 pr-3 text-right">
                    {fmtKda(p.kills, p.deaths, p.assists, p.springConsumed)}
                  </td>
                  <td className="py-2 pr-3 text-right" title={fmtInt(p.playerDamage)}>
                    {fmtCompact(p.playerDamage)}
                  </td>
                  <td className="py-2 pr-3 text-right" title={fmtInt(p.healing)}>
                    {fmtCompact(p.healing)}
                  </td>
                  <td
                    className={`py-2 text-right ${showPurify || showBurn ? "pr-3" : ""}`}
                    title={fmtInt(p.damageTaken)}
                  >
                    {fmtCompact(p.damageTaken)}
                  </td>
                  {showPurify && (
                    <td className="py-2 text-right">{fmtInt(p.purify)}</td>
                  )}
                  {showBurn && (
                    <td className="py-2 text-right">{fmtInt(p.burn)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
