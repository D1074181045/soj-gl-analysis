"use client";

import ClassLabel, { useClasses } from "./ClassLabel";
import { useEffect, useMemo, useState } from "react";
import type { PlayerStats, TeamMap } from "@/lib/types";
import { hasSpringData, metricAppliesToClass, teamLabel, totalKillsOf } from "@/lib/types";
import { fmtAvg, fmtCompact, fmtInt, fmtKda } from "@/lib/format";
import { ALLY_COLOR, ENEMY_COLOR, CompareRow, ContributionMeter, SeriesLegend, StatTile } from "./viz";

// 全隊/本團貢獻佔比：不含化羽/焚骨（職業專屬指標，跨職業佔比無意義）
const CONTRIB_METRICS: { key: keyof PlayerStats; label: string }[] = [
  { key: "kills", label: "擊敗" },
  { key: "assists", label: "助攻" },
  { key: "playerDamage", label: "對玩家傷害" },
  { key: "buildingDamage", label: "對建築傷害" },
  { key: "healing", label: "治療值" },
  { key: "damageTaken", label: "承受傷害" },
  { key: "resources", label: "資源" },
];

// 與同職業平均比較：依職業設定顯示化羽/清泉或焚骨
const VS_CLASS_METRICS: { key: keyof PlayerStats; label: string }[] = [
  { key: "kills", label: "擊敗" },
  { key: "deaths", label: "重傷" },
  { key: "assists", label: "助攻" },
  { key: "playerDamage", label: "對玩家傷害" },
  { key: "healing", label: "治療值" },
  { key: "damageTaken", label: "承受傷害" },
  { key: "purify", label: "化羽/清泉" },
  { key: "burn", label: "焚骨" },
];

// 與對方同職業平均比較的指標（化羽/焚骨依職業過濾）
const VS_ENEMY_METRICS: {
  key: keyof PlayerStats;
  label: string;
  fmt: (n: number) => string;
}[] = [
  { key: "kills", label: "擊敗", fmt: fmtAvg },
  { key: "deaths", label: "重傷", fmt: fmtAvg },
  { key: "assists", label: "助攻", fmt: fmtAvg },
  { key: "playerDamage", label: "對玩家傷害", fmt: fmtCompact },
  { key: "buildingDamage", label: "對建築傷害", fmt: fmtCompact },
  { key: "healing", label: "治療值", fmt: fmtCompact },
  { key: "damageTaken", label: "承受傷害", fmt: fmtCompact },
  { key: "purify", label: "化羽/清泉", fmt: fmtAvg },
  { key: "burn", label: "焚骨", fmt: fmtAvg },
];

function numOf(p: PlayerStats, key: keyof PlayerStats): number {
  if (key === "kills") return totalKillsOf(p);
  return Number(p[key] ?? 0);
}

export default function PlayerDetailModal({
  player,
  team,
  guildName,
  sideLabel,
  opponents,
  opponentName,
  teams,
  teamNames,
  onClose,
}: {
  player: PlayerStats;
  team: PlayerStats[];
  guildName: string;
  sideLabel: "我方" | "對方";
  opponents: PlayerStats[];
  opponentName: string;
  teams?: TeamMap;
  teamNames?: string[];
  onClose: () => void;
}) {
  const classIndex = useClasses();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const hasSpring =
    player.springConsumed !== null || hasSpringData(team) || hasSpringData(opponents);
  const spring = player.springConsumed ?? 0;
  const totalKills = totalKillsOf(player);
  const killsLabel = hasSpring ? "擊敗/清泉" : "擊敗";

  const contribMetrics = useMemo(
    () =>
      CONTRIB_METRICS.map((m) =>
        m.key === "kills" ? { ...m, label: killsLabel } : m
      ),
    [killsLabel]
  );

  const contributions = useMemo(() => {
    return contribMetrics.map(({ key, label }) => {
      const value = numOf(player, key);
      const total = team.reduce((s, p) => s + numOf(p, key), 0);
      const rank =
        team.filter((p) => numOf(p, key) > value).length + 1;
      return {
        key,
        label,
        value,
        ratio: total > 0 ? value / total : 0,
        rank,
        teamTotal: total,
      };
    }).filter((c) => c.teamTotal > 0);
  }, [contribMetrics, player, team]);

  const classmates = useMemo(
    () => team.filter((p) => p.cls === player.cls),
    [team, player.cls]
  );

  const vsClass = useMemo(() => {
    return VS_CLASS_METRICS.filter(({ key }) =>
      metricAppliesToClass(key, player.cls, classIndex)
    ).map(({ key, label }) => {
      const value = numOf(player, key);
      const avg =
        classmates.reduce((s, p) => s + numOf(p, key), 0) /
        Math.max(classmates.length, 1);
      return { key, label: key === "kills" ? killsLabel : label, value, avg };
    });
  }, [killsLabel, player, classmates, classIndex]);

  const enemyClassmates = useMemo(
    () => opponents.filter((p) => p.cls === player.cls),
    [opponents, player.cls]
  );

  const vsEnemy = useMemo(() => {
    return VS_ENEMY_METRICS.filter(({ key }) =>
      metricAppliesToClass(key, player.cls, classIndex)
    ).map(({ key, label, fmt }) => {
      const value = numOf(player, key);
      const avg =
        enemyClassmates.reduce((s, p) => s + numOf(p, key), 0) /
        Math.max(enemyClassmates.length, 1);
      return {
        key,
        label: key === "kills" ? killsLabel : label,
        fmt,
        value,
        avg,
      };
    });
  }, [killsLabel, player, enemyClassmates, classIndex]);

  // 本人長條用自己陣營的顏色，對方平均用另一方顏色
  const ownColor = sideLabel === "我方" ? ALLY_COLOR : ENEMY_COLOR;
  const oppColor = sideLabel === "我方" ? ENEMY_COLOR : ALLY_COLOR;

  // ===== 分團（僅我方且已在陣容配置設定時顯示）=====
  const assignment = sideLabel === "我方" ? teams?.[player.name] : undefined;
  const [teamMetric, setTeamMetric] = useState<keyof PlayerStats>("playerDamage");

  const teamGroups = useMemo(() => {
    const g = new Map<string, PlayerStats[]>();
    for (const t of teamNames ?? []) g.set(t, []);
    if (sideLabel === "我方" && teams) {
      for (const p of team) {
        const a = teams[p.name];
        if (!a) continue;
        if (!g.has(a.mainTeam)) g.set(a.mainTeam, []);
        g.get(a.mainTeam)!.push(p);
      }
    }
    return g;
  }, [team, teams, sideLabel, teamNames]);

  const mates = useMemo(
    () => assignment ? teamGroups.get(assignment.mainTeam) ?? [] : [],
    [assignment, teamGroups]
  );

  // 本團貢獻：通用指標以全團為比較對象；化羽/清泉、焚骨只與本團「同職業」比較
  const teamContributions = useMemo(() => {
    if (!assignment) return [];
    const metrics: { key: keyof PlayerStats; label: string }[] = [
      ...contribMetrics,
      { key: "purify", label: "化羽/清泉" },
      { key: "burn", label: "焚骨" },
    ];
    return metrics
      .filter(({ key }) => metricAppliesToClass(key, player.cls, classIndex))
      .map(({ key, label }) => {
        const classSpecific = key === "purify" || key === "burn";
        const peers = classSpecific
          ? mates.filter((p) => p.cls === player.cls)
          : mates;
        const value = numOf(player, key);
        const total = peers.reduce((s, p) => s + numOf(p, key), 0);
        const rank = peers.filter((p) => numOf(p, key) > value).length + 1;
        return {
          key,
          label,
          value,
          ratio: total > 0 ? value / total : 0,
          rank,
          teamTotal: total,
          peerCount: peers.length,
          scope: classSpecific ? `本團${player.cls}` : "本團",
        };
      })
      .filter((c) => c.teamTotal > 0);
  }, [assignment, contribMetrics, player, mates, classIndex]);

  // 與各團對比：依職業設定顯示專屬指標
  const TEAM_COMPARE_METRICS: { key: keyof PlayerStats; label: string; fmt: (n: number) => string }[] = ([
    { key: "playerDamage", label: "對玩家傷害", fmt: fmtCompact },
    { key: "buildingDamage", label: "對建築傷害", fmt: fmtCompact },
    { key: "healing", label: "治療值", fmt: fmtCompact },
    { key: "damageTaken", label: "承受傷害", fmt: fmtCompact },
    { key: "kills", label: killsLabel, fmt: fmtInt },
    { key: "assists", label: "助攻", fmt: fmtInt },
    { key: "purify", label: "化羽/清泉", fmt: fmtInt },
    { key: "burn", label: "焚骨", fmt: fmtInt },
  ] as { key: keyof PlayerStats; label: string; fmt: (n: number) => string }[]).filter(
    (m) => metricAppliesToClass(m.key, player.cls, classIndex)
  );
  const teamMetricDef =
    TEAM_COMPARE_METRICS.find((m) => m.key === teamMetric) ?? TEAM_COMPARE_METRICS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:py-12"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-bdr bg-surface p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold">{player.name}</h3>
            <p className="mt-0.5 text-sm text-ink2">
              <ClassLabel name={player.cls} /> ·{" "}
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{
                    background: sideLabel === "我方" ? "var(--ally)" : "var(--enemy)",
                  }}
                />
                {guildName}（{sideLabel}）
              </span>
              {assignment && (
                <span className="ml-2 inline-flex gap-1">
                  <span className="rounded border border-bdr px-1.5 py-0.5 text-xs text-ink2">
                    {teamLabel(assignment.mainTeam)}
                  </span>
                  {assignment.subRole && (
                    <span className="rounded border border-bdr px-1.5 py-0.5 text-xs text-ink2">
                      {assignment.subRole}
                    </span>
                  )}
                </span>
              )}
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

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile
            label={killsLabel}
            value={fmtInt(totalKills)}
            sub={hasSpring ? `擊敗 ${fmtInt(player.kills)} / 清泉 ${fmtInt(spring)}` : undefined}
          />
          <StatTile label="重傷（死亡）" value={fmtInt(player.deaths)} />
          <StatTile label="助攻" value={fmtInt(player.assists)} />
          <StatTile
            label="KDA"
            value={fmtKda(player.kills, player.deaths, player.assists, player.springConsumed)}
            sub={hasSpring ? "（擊敗＋清泉＋助攻）÷ 重傷" : "（擊敗＋助攻）÷ 重傷"}
          />
        </div>

        <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
          全隊貢獻佔比（{guildName}）
        </h4>
        <div className="flex flex-col gap-3.5">
          {contributions.map((c) => (
            <ContributionMeter
              key={c.key}
              label={c.label}
              value={c.value}
              ratio={c.ratio}
              rank={c.rank}
              total={team.length}
              fmt={fmtCompact}
            />
          ))}
        </div>

        <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
          與同職業平均比較（{player.cls}，同隊 {classmates.length} 人）
        </h4>
        <div className="flex flex-col gap-2.5">
          {vsClass.map((m) => {
            const max = Math.max(m.value, m.avg, 1);
            const diff = m.avg > 0 ? (m.value - m.avg) / m.avg : 0;
            return (
              <div key={m.key} className="flex items-center gap-3">
                <span className="w-24 shrink-0 text-sm text-ink2">{m.label}</span>
                <div className="flex flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1">
                      <div
                        className="h-full rounded-r bg-accent"
                        style={{ width: `${(m.value / max) * 100}%` }}
                      />
                    </div>
                    <span className="w-16 text-right text-xs tabular-nums" title="本人">
                      {fmtCompact(m.value)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1">
                      <div
                        className="h-full rounded-r bg-deemph"
                        style={{ width: `${(m.avg / max) * 100}%` }}
                      />
                    </div>
                    <span
                      className="w-16 text-right text-xs text-muted tabular-nums"
                      title="同職業平均"
                    >
                      {fmtCompact(m.avg)}
                    </span>
                  </div>
                </div>
                <span
                  className={`w-14 shrink-0 text-right text-xs tabular-nums ${
                    m.avg === 0 ? "text-muted" : diff >= 0 ? "text-good" : "text-bad"
                  }`}
                >
                  {m.avg === 0 ? "—" : `${diff >= 0 ? "+" : ""}${(diff * 100).toFixed(0)}%`}
                </span>
              </div>
            );
          })}
          <p className="mt-1 text-xs text-muted">
            上排（藍）為本人，下排（灰）為同職業平均；右側為相對差異。
          </p>
        </div>

        <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
          與對方同職業平均比較（{opponentName} {player.cls}）
        </h4>
        {enemyClassmates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-baseline px-4 py-5 text-center text-sm text-muted">
            {opponentName} 沒有{player.cls}玩家，無法比較。
          </p>
        ) : (
          <div className="flex flex-col gap-3.5">
            <SeriesLegend
              items={[
                { label: `${player.name}（本人）`, color: ownColor },
                {
                  label: `${opponentName} ${player.cls}平均（${enemyClassmates.length} 人）`,
                  color: oppColor,
                },
              ]}
            />
            {vsEnemy.map((m) => (
              <CompareRow
                key={m.key}
                label={m.label}
                a={m.value}
                b={m.avg}
                fmt={m.fmt}
                colors={[ownColor, oppColor]}
              />
            ))}
          </div>
        )}

        {assignment && (
          <>
            <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
              本團貢獻（{teamLabel(assignment.mainTeam)} {mates.length} 人
              {assignment.subRole && `・副職 ${assignment.subRole}`}）
            </h4>
            <div className="flex flex-col gap-3.5">
              {teamContributions.map((c) => (
                <ContributionMeter
                  key={c.key}
                  label={c.label}
                  value={c.value}
                  ratio={c.ratio}
                  rank={c.rank}
                  total={c.peerCount}
                  fmt={fmtCompact}
                  scope={c.scope}
                />
              ))}
            </div>

            <h4 className="mb-3 mt-6 text-sm font-semibold text-ink2">
              與各團對比
            </h4>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {TEAM_COMPARE_METRICS.map((m) => (
                <button
                  key={m.key}
                  onClick={() => setTeamMetric(m.key)}
                  className={`rounded-full px-3 py-1 text-xs cursor-pointer ${
                    teamMetric === m.key
                      ? "bg-accent text-white"
                      : "border border-bdr text-ink2 hover:bg-wash"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2.5">
              {(() => {
                // 化羽/清泉、焚骨只與各團「同職業」成員比較，其餘與全團比較
                const classSpecific =
                  teamMetricDef.key === "purify" || teamMetricDef.key === "burn";
                const rows = [...teamGroups.keys()]
                  .map((t) => {
                    const all = teamGroups.get(t) ?? [];
                    const members = classSpecific
                      ? all.filter((p) => p.cls === player.cls)
                      : all;
                    return {
                      team: t,
                      count: members.length,
                      total: members.reduce(
                        (s, p) => s + numOf(p, teamMetricDef.key),
                        0
                      ),
                    };
                  })
                  .filter((r) => r.count > 0);
                const max = Math.max(...rows.map((r) => r.total), 1);
                const own = numOf(player, teamMetricDef.key);
                return rows.map((r) => (
                  <div key={r.team} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 text-sm text-ink2">
                      {teamLabel(r.team)}
                      <span className="ml-1 text-xs text-muted">
                        {r.count}
                        {classSpecific ? `位${player.cls}` : "人"}
                      </span>
                    </span>
                    <div className="h-3.5 flex-1">
                      <div
                        className={`h-full rounded-r ${
                          r.team === assignment.mainTeam ? "bg-accent" : "bg-deemph"
                        }`}
                        style={{
                          width: `${Math.max((r.total / max) * 100, r.total > 0 ? 0.8 : 0)}%`,
                        }}
                      />
                    </div>
                    <span
                      className="w-40 shrink-0 text-right text-xs text-ink tabular-nums"
                      title={r.total.toLocaleString("zh-TW")}
                    >
                      {teamMetricDef.fmt(r.total)}
                      <span className="ml-1.5 text-muted">
                        本人佔 {r.total > 0 ? ((own / r.total) * 100).toFixed(1) : "0.0"}%
                      </span>
                    </span>
                  </div>
                ));
              })()}
              <p className="mt-1 text-xs text-muted">
                藍色為本人所屬的{teamLabel(assignment.mainTeam)}
                ，灰色為其他團；「本人佔」為本人數值相對該團總量的比例。化羽/清泉與焚骨只與各團同職業成員比較。
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
