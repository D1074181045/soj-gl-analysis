"use client";

import { useMemo, useState, useTransition } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MatchDetail, PlayerStats, TeamMap } from "@/lib/types";
import { UNASSIGNED_LABEL, hasSpringData, teamLabel, totalKillsOf } from "@/lib/types";
import {
  clearMatchTeamAssignmentAction,
  loadMatchTeamDefaultsAction,
  setMatchTeamAssignmentAction,
} from "@/lib/actions";
import { fmtAvg, fmtCompact, fmtDate, fmtInt, fmtKda, fmtKills } from "@/lib/format";
import {
  ALLY_COLOR,
  ENEMY_COLOR,
  ChartTooltip,
  CompareRow,
  SeriesLegend,
  StatTile,
} from "./viz";
import PlayerDetailModal from "./PlayerDetailModal";
import ClassDetailModal from "./ClassDetailModal";
import MatchEditModal from "./MatchEditModal";
import Dropdown from "./Dropdown";
import { SortTh, playerSortValue, useSortable, useSortedPlayers } from "./sortable";

type Tab = "overview" | "class" | "players" | "teams";
type MetricKey =
  | "kills"
  | "deaths"
  | "assists"
  | "playerDamage"
  | "buildingDamage"
  | "healing"
  | "damageTaken"
  | "resources";

const OVERVIEW_METRICS: { key: MetricKey; label: string; fmt: (n: number) => string }[] = [
  { key: "kills", label: "擊敗", fmt: fmtInt },
  { key: "deaths", label: "重傷", fmt: fmtInt },
  { key: "assists", label: "助攻", fmt: fmtInt },
  { key: "playerDamage", label: "對玩家傷害", fmt: fmtCompact },
  { key: "buildingDamage", label: "對建築傷害", fmt: fmtCompact },
  { key: "healing", label: "治療值", fmt: fmtCompact },
  { key: "damageTaken", label: "承受傷害", fmt: fmtCompact },
  { key: "resources", label: "資源", fmt: fmtInt },
];

const CLASS_METRICS: { key: MetricKey; label: string }[] = [
  { key: "kills", label: "平均擊敗" },
  { key: "deaths", label: "平均重傷" },
  { key: "assists", label: "平均助攻" },
  { key: "playerDamage", label: "平均對玩家傷害" },
  { key: "buildingDamage", label: "平均對建築傷害" },
  { key: "healing", label: "平均治療值" },
  { key: "damageTaken", label: "平均承受傷害" },
];

function sum(players: PlayerStats[], key: MetricKey): number {
  if (key === "kills") return players.reduce((s, p) => s + totalKillsOf(p), 0);
  return players.reduce((s, p) => s + Number(p[key] ?? 0), 0);
}

function avg(players: PlayerStats[], key: MetricKey): number {
  return players.length ? sum(players, key) / players.length : 0;
}

export default function MatchView({
  match,
  teams = {},
  matchTeams = {},
  teamNames = [],
  subRoleNames = [],
  shareBanner = false,
}: {
  match: MatchDetail;
  teams?: TeamMap; // 統一陣容配置
  matchTeams?: TeamMap; // 本場調整（優先）
  teamNames?: string[]; // 使用者自訂主團清單（依排序）
  subRoleNames?: string[]; // 使用者自訂副職清單（依排序）
  shareBanner?: boolean;
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const [editingMatch, setEditingMatch] = useState(false);
  // 本場調整以樂觀更新維護；生效設定 = 統一配置被本場調整覆蓋
  const [overrides, setOverrides] = useState<TeamMap>(matchTeams);
  const effectiveTeams = useMemo(
    () => ({ ...teams, ...overrides }),
    [teams, overrides]
  );
  // 主團順序依清單；設定中出現但清單沒有的名稱補在最後（防呆）
  const allTeamNames = useMemo(() => {
    const extra: string[] = [];
    for (const a of Object.values(effectiveTeams)) {
      if (!teamNames.includes(a.mainTeam) && !extra.includes(a.mainTeam)) {
        extra.push(a.mainTeam);
      }
    }
    return [...teamNames, ...extra];
  }, [teamNames, effectiveTeams]);
  const hasSpring = useMemo(
    () => hasSpringData(match.ally) || hasSpringData(match.enemy),
    [match]
  );
  const legendItems = [
    { label: match.allyName, color: ALLY_COLOR },
    { label: match.enemyName, color: ENEMY_COLOR },
  ];
  const hasTeams = match.ally.some((p) => effectiveTeams[p.name]);
  const tabList: [Tab, string][] = [
    ["overview", "總覽"],
    ["class", "職業統計"],
    ["players", "玩家數據"],
  ];
  // 分享檢視只在擁有者有設定分團時才顯示此分頁
  if (!shareBanner || hasTeams) tabList.push(["teams", "分團分析"]);

  return (
    <div className="flex flex-col gap-5">
      {shareBanner && (
        <p className="rounded-lg border border-bdr bg-surface px-4 py-2.5 text-sm text-ink2">
          此為分享的唯讀戰報檢視。
        </p>
      )}

      <header>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">{match.title}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-ink2">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-ally" />
                {match.allyName}（{match.allyCount} 人）
              </span>
              <span className="text-muted">vs</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-enemy" />
                {match.enemyName}（{match.enemyCount} 人）
              </span>
              <span className="text-xs text-muted">
                ・
                {match.playedAt
                  ? `${fmtDate(match.playedAt)} 比賽（${fmtDate(match.createdAt)} 上傳）`
                  : `${fmtDate(match.createdAt)} 上傳`}
              </span>
            </p>
          </div>
          {!shareBanner && (
            <button
              type="button"
              onClick={() => setEditingMatch(true)}
              className="shrink-0 rounded-md border border-bdr bg-surface px-3 py-1.5 text-sm text-ink2 hover:bg-wash hover:text-ink cursor-pointer"
            >
              編輯場次
            </button>
          )}
        </div>
        {match.note && (
          <div className="mt-3 rounded-lg border border-bdr bg-surface px-4 py-3 text-sm text-ink2">
            <p className="mb-1 text-xs font-medium text-muted">備註</p>
            <p className="whitespace-pre-wrap">{match.note}</p>
          </div>
        )}
      </header>

      {editingMatch && (
        <MatchEditModal
          match={match}
          onClose={() => setEditingMatch(false)}
        />
      )}

      <nav className="flex gap-1 border-b border-bdr">
        {tabList.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm cursor-pointer ${
              tab === key
                ? "border-accent font-medium text-ink"
                : "border-transparent text-ink2 hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <OverviewTab match={match} hasSpring={hasSpring} legendItems={legendItems} />
      )}
      {tab === "class" && (
        <ClassTab
          match={match}
          hasSpring={hasSpring}
          teams={effectiveTeams}
          teamNames={allTeamNames}
          legendItems={legendItems}
        />
      )}
      {tab === "players" && (
        <PlayersTab
          match={match}
          hasSpring={hasSpring}
          teams={effectiveTeams}
          teamNames={allTeamNames}
        />
      )}
      {tab === "teams" && (
        <TeamsTab
          match={match}
          hasSpring={hasSpring}
          teams={effectiveTeams}
          overrides={overrides}
          setOverrides={setOverrides}
          teamNames={allTeamNames}
          subRoleNames={subRoleNames}
          isOwner={!shareBanner}
        />
      )}
    </div>
  );
}

function OverviewTab({
  match,
  hasSpring,
  legendItems,
}: {
  match: MatchDetail;
  hasSpring: boolean;
  legendItems: { label: string; color: string }[];
}) {
  const classData = useMemo(() => {
    const classes = new Map<string, { cls: string; ally: number; enemy: number }>();
    for (const p of match.ally) {
      const e = classes.get(p.cls) ?? { cls: p.cls, ally: 0, enemy: 0 };
      e.ally += 1;
      classes.set(p.cls, e);
    }
    for (const p of match.enemy) {
      const e = classes.get(p.cls) ?? { cls: p.cls, ally: 0, enemy: 0 };
      e.enemy += 1;
      classes.set(p.cls, e);
    }
    return [...classes.values()].sort(
      (a, b) => b.ally + b.enemy - (a.ally + a.enemy)
    );
  }, [match]);

  const allyRawKills = match.ally.reduce((s, p) => s + p.kills, 0);
  const allySpring = match.ally.reduce((s, p) => s + (p.springConsumed ?? 0), 0);
  const allyTotalKills = allyRawKills + allySpring;
  const enemyRawKills = match.enemy.reduce((s, p) => s + p.kills, 0);
  const enemySpring = match.enemy.reduce((s, p) => s + (p.springConsumed ?? 0), 0);
  const enemyTotalKills = enemyRawKills + enemySpring;
  const allyDeaths = sum(match.ally, "deaths");
  const allyAssists = sum(match.ally, "assists");
  const enemyDeaths = sum(match.enemy, "deaths");
  const enemyAssists = sum(match.enemy, "assists");

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label="我方 KDA"
          value={fmtKda(allyTotalKills, allyDeaths, allyAssists)}
          sub={`${fmtInt(allyTotalKills)} / ${fmtInt(allyDeaths)} / ${fmtInt(allyAssists)}`}
        />
        <StatTile
          label="對方 KDA"
          value={fmtKda(enemyTotalKills, enemyDeaths, enemyAssists)}
          sub={`${fmtInt(enemyTotalKills)} / ${fmtInt(enemyDeaths)} / ${fmtInt(enemyAssists)}`}
        />
        <StatTile
          label="我方對玩家傷害"
          value={fmtCompact(sum(match.ally, "playerDamage"))}
        />
        <StatTile
          label="對方對玩家傷害"
          value={fmtCompact(sum(match.enemy, "playerDamage"))}
        />
      </div>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">全隊數據對比</h2>
          <SeriesLegend items={legendItems} />
        </div>
        <div className="flex flex-col gap-3.5">
          {OVERVIEW_METRICS.map((m) => (
            <CompareRow
              key={m.key}
              label={hasSpring && m.key === "kills" ? "擊敗/清泉" : m.label}
              a={sum(match.ally, m.key)}
              b={sum(match.enemy, m.key)}
              fmt={m.fmt}
              valueWidth={hasSpring ? "w-28" : "w-20"}
              labels={
                hasSpring && m.key === "kills"
                  ? [
                      `${fmtInt(allyTotalKills)} (${fmtInt(allyRawKills)}/${fmtInt(allySpring)})`,
                      `${fmtInt(enemyTotalKills)} (${fmtInt(enemyRawKills)}/${fmtInt(enemySpring)})`,
                    ]
                  : undefined
              }
              titles={
                hasSpring && m.key === "kills"
                  ? [
                      `合計 ${fmtInt(allyTotalKills)}（擊敗 ${fmtInt(allyRawKills)}＋清泉 ${fmtInt(allySpring)}）`,
                      `合計 ${fmtInt(enemyTotalKills)}（擊敗 ${fmtInt(enemyRawKills)}＋清泉 ${fmtInt(enemySpring)}）`,
                    ]
                  : undefined
              }
            />
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">職業構成（人數）</h2>
          <SeriesLegend items={legendItems} />
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={classData} barGap={2} margin={{ top: 8, right: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis
              dataKey="cls"
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={{ stroke: "var(--baseline)" }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              width={32}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "var(--wash)" }}
              content={<ChartTooltip fmt={fmtInt} />}
            />
            <Bar
              dataKey="ally"
              name={match.allyName}
              fill={ALLY_COLOR}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
            />
            <Bar
              dataKey="enemy"
              name={match.enemyName}
              fill={ENEMY_COLOR}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
            />
          </BarChart>
        </ResponsiveContainer>
      </section>
    </div>
  );
}

function ClassTab({
  match,
  hasSpring,
  teams,
  teamNames,
  legendItems,
}: {
  match: MatchDetail;
  hasSpring: boolean;
  teams: TeamMap;
  teamNames: string[];
  legendItems: { label: string; color: string }[];
}) {
  const [metric, setMetric] = useState<MetricKey>("kills");
  const [tableSide, setTableSide] = useState<0 | 1>(0);
  const [selectedCls, setSelectedCls] = useState<string | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerStats | null>(null);
  const classMetrics = useMemo(
    () =>
      CLASS_METRICS.map((m) =>
        hasSpring && m.key === "kills" ? { ...m, label: "平均擊敗/清泉" } : m
      ),
    [hasSpring]
  );
  const metricLabel = classMetrics.find((m) => m.key === metric)!.label;

  const classes = useMemo(() => {
    const set = new Set<string>();
    for (const p of [...match.ally, ...match.enemy]) set.add(p.cls);
    return [...set].sort();
  }, [match]);

  const chartData = useMemo(
    () =>
      classes.map((cls) => ({
        cls,
        ally: avg(match.ally.filter((p) => p.cls === cls), metric),
        enemy: avg(match.enemy.filter((p) => p.cls === cls), metric),
      })),
    [classes, match, metric]
  );

  const sidePlayers = tableSide === 0 ? match.ally : match.enemy;
  const tableRows = useMemo(
    () =>
      classes
        .map((cls) => {
          const group = sidePlayers.filter((p) => p.cls === cls);
          if (group.length === 0) return null;
          const rawKills = group.reduce((s, p) => s + p.kills, 0) / group.length;
          const spring =
            group.reduce((s, p) => s + (p.springConsumed ?? 0), 0) / group.length;
          return {
            cls,
            count: group.length,
            rawKills,
            spring,
            totalKills: rawKills + spring,
            deaths: avg(group, "deaths"),
            assists: avg(group, "assists"),
            playerDamage: avg(group, "playerDamage"),
            buildingDamage: avg(group, "buildingDamage"),
            healing: avg(group, "healing"),
            damageTaken: avg(group, "damageTaken"),
          };
        })
        .filter((r) => r !== null),
    [classes, sidePlayers]
  );

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-xl border border-bdr bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">各職業平均對比</h2>
          <SeriesLegend items={legendItems} />
        </div>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {classMetrics.map((m) => (
            <button
              key={m.key}
              onClick={() => setMetric(m.key)}
              className={`rounded-full px-3 py-1 text-xs cursor-pointer ${
                metric === m.key
                  ? "bg-accent text-white"
                  : "border border-bdr text-ink2 hover:bg-wash"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={chartData} barGap={2} margin={{ top: 8, right: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis
              dataKey="cls"
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={{ stroke: "var(--baseline)" }}
              tickLine={false}
            />
            <YAxis
              width={56}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => fmtCompact(v)}
            />
            <Tooltip
              cursor={{ fill: "var(--wash)" }}
              content={<ChartTooltip fmt={fmtAvg} />}
            />
            <Bar
              dataKey="ally"
              name={match.allyName}
              fill={ALLY_COLOR}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
            />
            <Bar
              dataKey="enemy"
              name={match.enemyName}
              fill={ENEMY_COLOR}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
            />
          </BarChart>
        </ResponsiveContainer>
        <p className="mt-2 text-xs text-muted">目前指標：{metricLabel}</p>
      </section>

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">職業平均一覽</h2>
          <div className="flex gap-1">
            {(
              [
                [0, match.allyName],
                [1, match.enemyName],
              ] as [0 | 1, string][]
            ).map(([side, name]) => (
              <button
                key={side}
                onClick={() => setTableSide(side)}
                className={`rounded-md px-3 py-1 text-xs cursor-pointer ${
                  tableSide === side
                    ? "bg-accent text-white"
                    : "border border-bdr text-ink2 hover:bg-wash"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-bdr text-left text-xs text-muted">
                <th className="py-2 pr-3 font-normal">職業</th>
                <th className="py-2 pr-3 text-right font-normal">人數</th>
                <th className="py-2 pr-3 text-right font-normal">
                  {hasSpring ? "擊敗/清泉" : "擊敗"}
                </th>
                <th className="py-2 pr-3 text-right font-normal">重傷</th>
                <th className="py-2 pr-3 text-right font-normal">助攻</th>
                <th className="py-2 pr-3 text-right font-normal">對玩家傷害</th>
                <th className="py-2 pr-3 text-right font-normal">對建築傷害</th>
                <th className="py-2 pr-3 text-right font-normal">治療值</th>
                <th className="py-2 text-right font-normal">承受傷害</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {tableRows.map((r) => (
                <tr
                  key={r.cls}
                  onClick={() => setSelectedCls(r.cls)}
                  className="cursor-pointer border-b border-grid hover:bg-wash"
                >
                  <td className="py-2 pr-3 font-medium">{r.cls}</td>
                  <td className="py-2 pr-3 text-right">{r.count}</td>
                  <td
                    className="py-2 pr-3 text-right"
                    title={hasSpring ? `平均合計 ${fmtAvg(r.totalKills)}` : undefined}
                  >
                    {hasSpring
                      ? `${fmtAvg(r.rawKills)}/${fmtAvg(r.spring)}`
                      : fmtAvg(r.rawKills)}
                  </td>
                  <td className="py-2 pr-3 text-right">{fmtAvg(r.deaths)}</td>
                  <td className="py-2 pr-3 text-right">{fmtAvg(r.assists)}</td>
                  <td className="py-2 pr-3 text-right">{fmtAvg(r.playerDamage)}</td>
                  <td className="py-2 pr-3 text-right">{fmtAvg(r.buildingDamage)}</td>
                  <td className="py-2 pr-3 text-right">{fmtAvg(r.healing)}</td>
                  <td className="py-2 text-right">{fmtAvg(r.damageTaken)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">
          表內數值皆為該職業平均，點選職業列可查看詳細與成員名單。
        </p>
      </section>

      {selectedCls && !selectedPlayer && (
        <ClassDetailModal
          cls={selectedCls}
          team={sidePlayers}
          guildName={tableSide === 0 ? match.allyName : match.enemyName}
          sideLabel={tableSide === 0 ? "我方" : "對方"}
          opponents={tableSide === 0 ? match.enemy : match.ally}
          opponentName={tableSide === 0 ? match.enemyName : match.allyName}
          onClose={() => setSelectedCls(null)}
          onSelectPlayer={(p) => setSelectedPlayer(p)}
        />
      )}
      {selectedPlayer && (
        <PlayerDetailModal
          player={selectedPlayer}
          team={sidePlayers}
          guildName={tableSide === 0 ? match.allyName : match.enemyName}
          sideLabel={tableSide === 0 ? "我方" : "對方"}
          opponents={tableSide === 0 ? match.enemy : match.ally}
          opponentName={tableSide === 0 ? match.enemyName : match.allyName}
          teams={teams}
          teamNames={teamNames}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </div>
  );
}

type SortKey =
  | "name"
  | "cls"
  | "kda"
  | MetricKey;

const PLAYER_COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "name", label: "玩家", numeric: false },
  { key: "cls", label: "職業", numeric: false },
  { key: "kills", label: "擊敗", numeric: true },
  { key: "deaths", label: "重傷", numeric: true },
  { key: "assists", label: "助攻", numeric: true },
  { key: "kda", label: "KDA", numeric: true },
  { key: "playerDamage", label: "對玩家傷害", numeric: true },
  { key: "buildingDamage", label: "對建築傷害", numeric: true },
  { key: "healing", label: "治療值", numeric: true },
  { key: "damageTaken", label: "承受傷害", numeric: true },
  { key: "resources", label: "資源", numeric: true },
];

function PlayersTab({
  match,
  hasSpring,
  teams,
  teamNames,
}: {
  match: MatchDetail;
  hasSpring: boolean;
  teams: TeamMap;
  teamNames: string[];
}) {
  const [side, setSide] = useState<0 | 1>(0);
  const [clsFilter, setClsFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("kills");
  const [sortDesc, setSortDesc] = useState(true);
  const [selected, setSelected] = useState<PlayerStats | null>(null);
  const [clsDetail, setClsDetail] = useState<string | null>(null);

  const playerColumns = useMemo(
    () =>
      PLAYER_COLUMNS.map((c) =>
        hasSpring && c.key === "kills" ? { ...c, label: "擊敗/清泉" } : c
      ),
    [hasSpring]
  );

  const team = side === 0 ? match.ally : match.enemy;
  const guildName = side === 0 ? match.allyName : match.enemyName;

  const classes = useMemo(
    () => [...new Set(team.map((p) => p.cls))].sort(),
    [team]
  );

  const rows = useMemo(() => {
    let list = team;
    if (clsFilter) list = list.filter((p) => p.cls === clsFilter);
    if (search.trim())
      list = list.filter((p) => p.name.includes(search.trim()));
    return [...list].sort((a, b) => {
      const va = playerSortValue(a, sortKey);
      const vb = playerSortValue(b, sortKey);
      const cmp =
        typeof va === "string"
          ? va.localeCompare(String(vb), "zh-TW")
          : Number(va) - Number(vb);
      return sortDesc ? -cmp : cmp;
    });
  }, [team, clsFilter, search, sortKey, sortDesc]);

  const toggleSort = (key: SortKey, numeric: boolean) => {
    if (sortKey === key) {
      setSortDesc((d) => !d);
    } else {
      setSortKey(key);
      setSortDesc(numeric); // 數值欄預設由大到小，文字欄由小到大
    }
  };

  return (
    <section className="rounded-xl border border-bdr bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {(
            [
              [0, match.allyName],
              [1, match.enemyName],
            ] as [0 | 1, string][]
          ).map(([s, name]) => (
            <button
              key={s}
              onClick={() => {
                setSide(s);
                setClsFilter("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm cursor-pointer ${
                side === s
                  ? "bg-accent text-white"
                  : "border border-bdr text-ink2 hover:bg-wash"
              }`}
            >
              <span
                className="inline-block size-2 rounded-full"
                style={{
                  background: s === 0 ? "var(--ally)" : "var(--enemy)",
                  outline: side === s ? "2px solid rgba(255,255,255,0.6)" : "none",
                }}
              />
              {name}
            </button>
          ))}
        </div>
        <Dropdown
          value={clsFilter}
          onChange={setClsFilter}
          className="w-36"
          options={[
            { value: "", label: "全部職業" },
            ...classes.map((c) => ({ value: c, label: c })),
          ]}
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜尋玩家名字…"
          className="w-44 rounded-md border border-bdr bg-page px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
        <span className="ml-auto text-xs text-muted">
          {rows.length} 位玩家 · 點選列看玩家詳情，點職業看職業詳情
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-bdr text-left text-xs text-muted">
              {playerColumns.map((c) => (
                <th
                  key={c.key}
                  className={`py-2 pr-3 font-normal ${c.numeric ? "text-right" : ""}`}
                >
                  <button
                    onClick={() => toggleSort(c.key, c.numeric)}
                    className="cursor-pointer hover:text-ink"
                  >
                    {c.label}
                    {sortKey === c.key && (sortDesc ? " ↓" : " ↑")}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((p) => (
              <tr
                key={p.id ?? p.name}
                onClick={() => setSelected(p)}
                className="cursor-pointer border-b border-grid hover:bg-wash"
              >
                <td className="py-2 pr-3 font-medium">{p.name}</td>
                <td className="py-2 pr-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setClsDetail(p.cls);
                    }}
                    className="text-ink2 underline decoration-dotted underline-offset-2 hover:text-accent cursor-pointer"
                  >
                    {p.cls}
                  </button>
                </td>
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
                <td className="py-2 pr-3 text-right" title={fmtInt(p.buildingDamage)}>
                  {fmtCompact(p.buildingDamage)}
                </td>
                <td className="py-2 pr-3 text-right" title={fmtInt(p.healing)}>
                  {fmtCompact(p.healing)}
                </td>
                <td className="py-2 pr-3 text-right" title={fmtInt(p.damageTaken)}>
                  {fmtCompact(p.damageTaken)}
                </td>
                <td className="py-2 text-right">{fmtInt(p.resources)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {clsDetail && !selected && (
        <ClassDetailModal
          cls={clsDetail}
          team={team}
          guildName={guildName}
          sideLabel={side === 0 ? "我方" : "對方"}
          opponents={side === 0 ? match.enemy : match.ally}
          opponentName={side === 0 ? match.enemyName : match.allyName}
          onClose={() => setClsDetail(null)}
          onSelectPlayer={(p) => setSelected(p)}
        />
      )}
      {selected && (
        <PlayerDetailModal
          player={selected}
          team={team}
          guildName={guildName}
          sideLabel={side === 0 ? "我方" : "對方"}
          opponents={side === 0 ? match.enemy : match.ally}
          opponentName={side === 0 ? match.enemyName : match.allyName}
          teams={teams}
          teamNames={teamNames}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

const TEAM_METRICS: { key: MetricKey; label: string; fmt: (n: number) => string }[] = [
  { key: "playerDamage", label: "對玩家傷害", fmt: fmtCompact },
  { key: "buildingDamage", label: "對建築傷害", fmt: fmtCompact },
  { key: "healing", label: "治療值", fmt: fmtCompact },
  { key: "damageTaken", label: "承受傷害", fmt: fmtCompact },
  { key: "kills", label: "擊敗", fmt: fmtInt },
  { key: "deaths", label: "重傷", fmt: fmtInt },
  { key: "assists", label: "助攻", fmt: fmtInt },
  { key: "resources", label: "資源", fmt: fmtInt },
];

const labelOf = (t: string) => (t === UNASSIGNED_LABEL ? t : teamLabel(t));

function TeamsTab({
  match,
  hasSpring,
  teams,
  overrides,
  setOverrides,
  teamNames,
  subRoleNames,
  isOwner,
}: {
  match: MatchDetail;
  hasSpring: boolean;
  teams: TeamMap; // 生效設定（統一配置 + 本場調整）
  overrides: TeamMap;
  setOverrides: React.Dispatch<React.SetStateAction<TeamMap>>;
  teamNames: string[]; // 使用者自訂主團清單（依排序）
  subRoleNames: string[]; // 使用者自訂副職清單（依排序）
  isOwner: boolean;
}) {
  const [metric, setMetric] = useState<MetricKey>("playerDamage");
  const [mode, setMode] = useState<"total" | "avg">("total");
  const [selected, setSelected] = useState<PlayerStats | null>(null);
  const [activeTeam, setActiveTeam] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editSearch, setEditSearch] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const editSort = useSortable("team", false);
  const [isPending, startTransition] = useTransition();

  const openEditor = () => {
    setEditError(null);
    startTransition(async () => {
      try {
        const saved = await loadMatchTeamDefaultsAction(match.id);
        setOverrides(saved);
        setEditMode(true);
      } catch {
        setEditError("載入分團配置失敗，請稍後再試。");
      }
    });
  };

  const setOverride = (name: string, mainTeam: string, subRole: string | null) => {
    const previous = overrides;
    setOverrides((m) => ({ ...m, [name]: { mainTeam, subRole } }));
    setEditError(null);
    startTransition(async () => {
      try {
        const res = await setMatchTeamAssignmentAction(
          match.id,
          name,
          mainTeam,
          subRole
        );
        if (res.error) {
          setOverrides(previous);
          setEditError(res.error);
        }
      } catch {
        setOverrides(previous);
        setEditError("儲存分團配置失敗，請稍後再試。");
      }
    });
  };

  const clearOverride = (name: string) => {
    const previous = overrides;
    setEditError(null);
    setOverrides((m) => {
      const next = { ...m };
      delete next[name];
      return next;
    });
    startTransition(async () => {
      try {
        await clearMatchTeamAssignmentAction(match.id, name);
      } catch {
        setOverrides(previous);
        setEditError("切換統一配置失敗，請稍後再試。");
      }
    });
  };

  // 依主團清單順序分組；未分團另列
  const groups = useMemo(() => {
    const g = new Map<string, PlayerStats[]>();
    for (const t of teamNames) g.set(t, []);
    g.set(UNASSIGNED_LABEL, []);
    for (const p of match.ally) {
      const a = teams[p.name];
      const key = a ? a.mainTeam : UNASSIGNED_LABEL;
      if (!g.has(key)) g.set(key, []);
      g.get(key)!.push(p);
    }
    for (const list of g.values()) {
      list.sort((a, b) => b.playerDamage - a.playerDamage);
    }
    return g;
  }, [match, teams, teamNames]);

  const unassigned = groups.get(UNASSIGNED_LABEL)!;
  const assignedCount = match.ally.length - unassigned.length;

  // 只顯示本場有成員的分團；未分團有人時附在最後
  const displayTeams = useMemo(() => {
    const present = [...groups.keys()].filter(
      (t) => t !== UNASSIGNED_LABEL && groups.get(t)!.length > 0
    );
    return unassigned.length ? [...present, UNASSIGNED_LABEL] : present;
  }, [groups, unassigned.length]);

  const activeMembers = activeTeam ? (groups.get(activeTeam) ?? []) : [];

  const teamMetrics = useMemo(
    () =>
      TEAM_METRICS.map((m) =>
        hasSpring && m.key === "kills" ? { ...m, label: "擊敗/清泉" } : m
      ),
    [hasSpring]
  );
  const metricDef =
    teamMetrics.find((m) => m.key === metric) ?? teamMetrics[0];
  const chartData = useMemo(
    () =>
      displayTeams.map((t) => {
        const members = groups.get(t)!;
        const total = sum(members, metricDef.key);
        return {
          team: labelOf(t),
          value: mode === "total" ? total : members.length ? total / members.length : 0,
        };
      }),
    [displayTeams, groups, metricDef.key, mode]
  );

  const teamOrderIndex = (name: string) => {
    const i = teamNames.indexOf(name);
    return i === -1 ? teamNames.length : i;
  };

  if (assignedCount === 0 && !editMode) {
    return (
      <div className="rounded-xl border border-dashed border-baseline p-10 text-center text-sm text-muted">
        本場成員尚未有任何分團設定。
        {isOwner && (
          <>
            可到「
            <a href="/teams" className="text-accent hover:underline">
              陣容配置
            </a>
            」統一設定，或
            <button
              onClick={openEditor}
              disabled={isPending}
              className="mx-1 text-accent hover:underline cursor-pointer disabled:opacity-50"
            >
              {isPending ? "載入中…" : "只調整本場分團"}
            </button>
            。
          </>
        )}
        {editError && <p className="mt-2 text-sm text-bad" role="alert">{editError}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {isOwner && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">
            分團優先級：本場調整 &gt; 統一陣容配置；帶「本場」標記者為此場專屬設定。只列出本場有成員的分團。
          </p>
          <div className="flex items-center gap-3">
            {editMode && (
              <span className="text-xs text-muted">
                {isPending ? "儲存中…" : "變更即時儲存"}
              </span>
            )}
            <button
              onClick={() => editMode ? setEditMode(false) : openEditor()}
              disabled={isPending}
              className={`rounded-md px-3 py-1.5 text-sm cursor-pointer disabled:opacity-50 ${
                editMode
                  ? "bg-accent text-white"
                  : "border border-bdr text-ink2 hover:bg-wash"
              }`}
            >
              {editMode ? "完成調整" : isPending ? "載入中…" : "調整本場分團"}
            </button>
          </div>
        </div>
      )}
      {editError && <p className="text-sm text-bad" role="alert">{editError}</p>}

      {editMode && isOwner && (
        <section className="rounded-xl border border-bdr bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">本場分團調整</h2>
            <input
              value={editSearch}
              onChange={(e) => setEditSearch(e.target.value)}
              placeholder="搜尋玩家名字…"
              className="w-44 rounded-md border border-bdr bg-page px-3 py-1.5 text-sm outline-none focus:border-accent"
            />
          </div>
          <p className="mb-3 text-xs text-muted">
            首次調整會依玩家帶入最近一次的本場配置；本場已有設定則保留，沒有歷史配置則使用統一配置。可逐位選擇「使用統一配置」，變更即時儲存。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-bdr text-left text-xs text-muted">
                  {(
                    [
                      ["name", "玩家"],
                      ["cls", "職業"],
                      ["team", "主團"],
                    ] as [string, string][]
                  ).map(([k, label]) => (
                    <th key={k} className="py-2 pr-3 font-normal">
                      <button
                        onClick={() => editSort.toggle(k, false)}
                        className="cursor-pointer hover:text-ink"
                      >
                        {label}
                        {editSort.key === k && (editSort.desc ? " ↓" : " ↑")}
                      </button>
                    </th>
                  ))}
                  <th className="py-2 pr-3 font-normal">副職</th>
                  <th className="py-2 pr-3 font-normal">來源</th>
                  <th className="py-2 font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {[...match.ally]
                  .filter(
                    (p) => !editSearch.trim() || p.name.includes(editSearch.trim())
                  )
                  .sort((a, b) => {
                    const teamOrder = (p: PlayerStats) => {
                      const t = teams[p.name];
                      return t ? teamOrderIndex(t.mainTeam) : teamNames.length + 1;
                    };
                    const valueOf = (p: PlayerStats): number | string =>
                      editSort.key === "name"
                        ? p.name
                        : editSort.key === "cls"
                          ? p.cls
                          : teamOrder(p);
                    const va = valueOf(a);
                    const vb = valueOf(b);
                    const cmp =
                      typeof va === "string"
                        ? va.localeCompare(String(vb), "zh-TW")
                        : Number(va) - Number(vb);
                    return (
                      (editSort.desc ? -cmp : cmp) ||
                      a.cls.localeCompare(b.cls, "zh-TW") ||
                      a.name.localeCompare(b.name, "zh-TW")
                    );
                  })
                  .map((p) => {
                    const eff = teams[p.name];
                    const isOverridden = !!overrides[p.name];
                    return (
                      <tr key={p.id ?? p.name} className="border-b border-grid">
                        <td className="py-1.5 pr-3 font-medium">{p.name}</td>
                        <td className="py-1.5 pr-3 text-ink2">{p.cls}</td>
                        <td className="py-1.5 pr-3">
                          {teamNames.length === 0 ? (
                            <span className="text-xs text-muted">
                              尚未建立分團，請先到「陣容配置」新增
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {teamNames.map((t) => (
                                <button
                                  key={t}
                                  disabled={isPending}
                                  aria-pressed={eff?.mainTeam === t}
                                  onClick={() => {
                                    if (eff?.mainTeam === t) return;
                                    setOverride(p.name, t, eff?.subRole ?? null);
                                  }}
                                  className={`rounded-md px-2.5 py-1 text-xs cursor-pointer disabled:opacity-50 ${
                                    eff?.mainTeam === t
                                      ? "bg-accent text-white"
                                      : "border border-bdr text-ink2 hover:bg-wash"
                                  }`}
                                >
                                  {t}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 pr-3">
                          {subRoleNames.length === 0 ? (
                            <span className="text-xs text-muted">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {subRoleNames.map((s) => (
                                <button
                                  key={s}
                                  onClick={() => {
                                    if (!eff) return;
                                    const next = eff.subRole === s ? null : s;
                                    setOverride(p.name, eff.mainTeam, next);
                                  }}
                                  disabled={!eff || isPending}
                                  aria-pressed={eff?.subRole === s}
                                  title={eff ? undefined : "請先選擇主團"}
                                  className={`rounded-md px-2.5 py-1 text-xs disabled:opacity-50 ${
                                    eff?.subRole === s
                                      ? "bg-accent text-white cursor-pointer"
                                      : eff
                                        ? "border border-bdr text-ink2 hover:bg-wash cursor-pointer"
                                        : "border border-bdr text-muted opacity-50 cursor-not-allowed"
                                  }`}
                                >
                                  {s}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 pr-3 text-xs">
                          {isOverridden ? (
                            <span className="text-accent">本場調整</span>
                          ) : (
                            <span className="text-muted">{eff ? "統一配置" : "統一配置（未分團）"}</span>
                          )}
                        </td>
                        <td className="py-1.5 text-right">
                          {isOverridden && (
                            <button
                              onClick={() => clearOverride(p.name)}
                              disabled={isPending}
                              className="text-xs text-muted hover:text-accent cursor-pointer disabled:opacity-50"
                              title="移除本場調整，回到統一配置"
                            >
                              使用統一配置
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {assignedCount > 0 && (
        <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {displayTeams.map((t) => {
          const members = groups.get(t)!;
          const isUn = t === UNASSIGNED_LABEL;
          const active = activeTeam === t;
          const rawK = members.reduce((s, p) => s + p.kills, 0);
          const spring = members.reduce((s, p) => s + (p.springConsumed ?? 0), 0);
          const k = rawK + spring;
          const d = sum(members, "deaths");
          const a = sum(members, "assists");
          const toggle = () => setActiveTeam(active ? null : t);
          return (
            <div
              key={t}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              onClick={toggle}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggle();
                }
              }}
              className={`rounded-xl border bg-surface p-4 cursor-pointer transition-colors hover:bg-wash ${
                active ? "border-accent ring-1 ring-accent" : "border-bdr"
              } ${isUn ? "opacity-80" : ""}`}
            >
              <div className="flex items-baseline justify-between">
                <h3 className="font-semibold">{labelOf(t)}</h3>
                <span className="text-xs text-muted">
                  {members.length} 人・{active ? "已展開" : "點選看成員"}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm tabular-nums">
                <dt className="text-muted">KDA</dt>
                <dd className="text-right">
                  {fmtKda(k, d, a)}
                  <span className="ml-1 text-xs text-muted">
                    ({fmtInt(k)}/{fmtInt(d)}/{fmtInt(a)})
                  </span>
                </dd>
                {hasSpring && (
                  <>
                    <dt className="text-muted">擊敗/清泉</dt>
                    <dd className="text-right" title={`合計 ${fmtInt(k)}`}>
                      {fmtInt(rawK)}/{fmtInt(spring)}
                    </dd>
                  </>
                )}
                <dt className="text-muted">對玩家傷害</dt>
                <dd className="text-right">{fmtCompact(sum(members, "playerDamage"))}</dd>
                <dt className="text-muted">對建築傷害</dt>
                <dd className="text-right">{fmtCompact(sum(members, "buildingDamage"))}</dd>
                <dt className="text-muted">治療值</dt>
                <dd className="text-right">{fmtCompact(sum(members, "healing"))}</dd>
                <dt className="text-muted">承受傷害</dt>
                <dd className="text-right">{fmtCompact(sum(members, "damageTaken"))}</dd>
              </dl>
            </div>
          );
        })}
      </div>

      {activeTeam && activeMembers.length > 0 ? (
        <TeamMemberSection
          key={activeTeam}
          title={labelOf(activeTeam)}
          members={activeMembers}
          hasSpring={hasSpring}
          teams={teams}
          overrides={overrides}
          onSelect={setSelected}
          onClose={() => setActiveTeam(null)}
        />
      ) : (
        <p className="text-center text-xs text-muted">
          點選上方分團卡片可展開該團成員列表，再點一次收合。
        </p>
      )}

      <section className="rounded-xl border border-bdr bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">各團對比（{match.allyName}）</h2>
          <div className="flex gap-1">
            {(
              [
                ["total", "總量"],
                ["avg", "人均"],
              ] as ["total" | "avg", string][]
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1 text-xs cursor-pointer ${
                  mode === m
                    ? "bg-accent text-white"
                    : "border border-bdr text-ink2 hover:bg-wash"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {teamMetrics.map((m) => (
            <button
              key={m.key}
              onClick={() => setMetric(m.key)}
              className={`rounded-full px-3 py-1 text-xs cursor-pointer ${
                metricDef.key === m.key
                  ? "bg-accent text-white"
                  : "border border-bdr text-ink2 hover:bg-wash"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={chartData} margin={{ top: 24, right: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis
              dataKey="team"
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={{ stroke: "var(--baseline)" }}
              tickLine={false}
            />
            <YAxis
              width={56}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => fmtCompact(v)}
            />
            <Tooltip
              cursor={{ fill: "var(--wash)" }}
              content={<ChartTooltip fmt={(n) => (mode === "avg" ? fmtAvg(n) : metricDef.fmt(n))} />}
            />
            <Bar
              dataKey="value"
              name={`${metricDef.label}（${mode === "total" ? "總量" : "人均"}）`}
              fill="var(--accent)"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
            >
              <LabelList
                dataKey="value"
                position="top"
                fill="var(--ink-2)"
                fontSize={12}
                formatter={(v) =>
                  mode === "avg" ? fmtAvg(Number(v)) : metricDef.fmt(Number(v))
                }
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </section>

        </>
      )}

      {selected && (
        <PlayerDetailModal
          player={selected}
          team={match.ally}
          guildName={match.allyName}
          sideLabel="我方"
          opponents={match.enemy}
          opponentName={match.enemyName}
          teams={teams}
          teamNames={teamNames}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

// 單一分團的成員表（欄位可排序）
function TeamMemberSection({
  title,
  members,
  hasSpring,
  teams,
  overrides,
  onSelect,
  onClose,
}: {
  title: string;
  members: PlayerStats[];
  hasSpring: boolean;
  teams: TeamMap;
  overrides: TeamMap;
  onSelect: (p: PlayerStats) => void;
  onClose?: () => void;
}) {
  const { sorted, sort } = useSortedPlayers(members, "playerDamage");
  return (
    <section className="rounded-xl border border-bdr bg-surface p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {title}
          <span className="ml-2 text-xs font-normal text-muted">
            {members.length} 人・點欄位標題可排序・點選列看玩家詳情
          </span>
        </h2>
        {onClose && (
          <button
            onClick={onClose}
            className="rounded-md border border-bdr px-2.5 py-1 text-xs text-ink2 hover:bg-wash cursor-pointer"
          >
            收合
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-bdr text-left text-xs text-muted">
              <SortTh label="玩家" k="name" sort={sort} numeric={false} />
              <SortTh label="職業" k="cls" sort={sort} numeric={false} />
              <th className="py-2 pr-3 font-normal">副職</th>
              <SortTh label={hasSpring ? "擊敗/清泉" : "擊敗"} k="kills" sort={sort} />
              <SortTh label="重傷" k="deaths" sort={sort} />
              <SortTh label="助攻" k="assists" sort={sort} />
              <SortTh label="KDA" k="kda" sort={sort} />
              <SortTh label="對玩家傷害" k="playerDamage" sort={sort} />
              <SortTh label="對建築傷害" k="buildingDamage" sort={sort} />
              <SortTh label="治療值" k="healing" sort={sort} />
              <SortTh label="承受傷害" k="damageTaken" sort={sort} last />
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {sorted.map((p) => (
              <tr
                key={p.id ?? p.name}
                onClick={() => onSelect(p)}
                className="cursor-pointer border-b border-grid hover:bg-wash"
              >
                <td className="py-2 pr-3 font-medium">
                  {p.name}
                  {overrides[p.name] && (
                    <span className="ml-1.5 rounded border border-bdr px-1 py-0.5 text-[10px] text-accent">
                      本場
                    </span>
                  )}
                </td>
                <td className="py-2 pr-3 text-ink2">{p.cls}</td>
                <td className="py-2 pr-3">
                  {teams[p.name]?.subRole ? (
                    <span className="rounded border border-bdr px-1.5 py-0.5 text-xs text-ink2">
                      {teams[p.name]!.subRole}
                    </span>
                  ) : (
                    <span className="text-xs text-muted">—</span>
                  )}
                </td>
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
                <td className="py-2 pr-3 text-right" title={fmtInt(p.buildingDamage)}>
                  {fmtCompact(p.buildingDamage)}
                </td>
                <td className="py-2 pr-3 text-right" title={fmtInt(p.healing)}>
                  {fmtCompact(p.healing)}
                </td>
                <td className="py-2 text-right" title={fmtInt(p.damageTaken)}>
                  {fmtCompact(p.damageTaken)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
