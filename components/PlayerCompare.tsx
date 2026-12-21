"use client";

import LocalTime from "./LocalTime";
import ClassLabel from "./ClassLabel";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  PlayerDetailPage,
  PlayerHistoryEntry,
  PlayerListPage,
} from "@/lib/data";
import { totalKillsOf } from "@/lib/types";
import { fmtAvg, fmtCompact, fmtInt, fmtKda, fmtKills } from "@/lib/format";
import Pagination, { buildPageHref } from "./Pagination";
import { ChartTooltip, StatTile } from "./viz";

type MetricKey =
  | "kills"
  | "deaths"
  | "assists"
  | "playerDamage"
  | "buildingDamage"
  | "healing"
  | "damageTaken"
  | "resources";

const METRICS: { key: MetricKey; label: string }[] = [
  { key: "kills", label: "擊敗" },
  { key: "deaths", label: "重傷" },
  { key: "assists", label: "助攻" },
  { key: "playerDamage", label: "對玩家傷害" },
  { key: "buildingDamage", label: "對建築傷害" },
  { key: "healing", label: "治療值" },
  { key: "damageTaken", label: "承受傷害" },
  { key: "resources", label: "資源" },
];

function metricValue(e: PlayerHistoryEntry, k: MetricKey): number {
  if (k === "kills") return totalKillsOf(e.stats);
  return e.stats[k];
}

export default function PlayerCompare({
  playerList,
  detail,
  search,
  selected,
}: {
  playerList: PlayerListPage;
  detail: PlayerDetailPage | null;
  search: string;
  selected: string | null;
}) {
  const router = useRouter();
  const [metric, setMetric] = useState<MetricKey>("kills");

  const hasAnySpring = detail?.summary.hasAnySpring ?? false;
  const killsLabel = hasAnySpring ? "擊敗/清泉" : "擊敗";
  const metrics = useMemo(
    () =>
      METRICS.map((m) => (m.key === "kills" ? { ...m, label: killsLabel } : m)),
    [killsLabel]
  );

  // entries 為由新到舊，圖表反轉為左→右時間順序並標示真實場次序號
  const chartData = useMemo(() => {
    if (!detail) return [];
    const pageStartSeq = detail.total - (detail.page - 1) * detail.pageSize;
    return detail.entries
      .map((e, i) => ({
        label: `#${pageStartSeq - i} vs ${e.opponentName}`,
        value: metricValue(e, metric),
      }))
      .reverse();
  }, [detail, metric]);

  const listPageParam = playerList.page > 1 ? String(playerList.page) : undefined;
  const detailPageParam =
    detail && detail.page > 1 ? String(detail.page) : undefined;

  const listPaginationParams = {
    q: search || undefined,
    player: selected ?? undefined,
    mp: detailPageParam,
  };
  const detailPaginationParams = {
    q: search || undefined,
    p: listPageParam,
    player: detail?.name,
  };

  if (!playerList.hasAnyData) {
    return (
      <p className="rounded-xl border border-dashed border-baseline p-8 text-center text-sm text-muted">
        尚無資料可比較，請先到
        <Link href="/dashboard" className="mx-1 text-accent hover:underline">
          我的場次
        </Link>
        上傳幫戰結算 CSV。
      </p>
    );
  }

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const nextQ = String(formData.get("q") ?? "").trim();
    router.push(
      buildPageHref("/players", 1, {
        pageParam: "p",
        params: {
          q: nextQ || undefined,
          player: selected ?? undefined,
          mp: detailPageParam,
        },
      })
    );
  };

  const detailStart = detail ? (detail.page - 1) * detail.pageSize + 1 : 0;
  const detailEnd = detail ? detailStart + detail.entries.length - 1 : 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="landscape page-intro">
        <h1 className="text-xl font-semibold">玩家跨場比較</h1>
        <p className="mt-1 text-sm text-ink2">
          搜尋並選擇玩家，比較其在各場幫戰中的表現。
        </p>
      </header>

      <div className="flex flex-col gap-5 lg:flex-row">
        <aside className="w-full shrink-0 rounded-xl border border-bdr bg-surface p-4 lg:w-64">
          <form onSubmit={handleSearchSubmit} className="mb-3 flex gap-1.5">
            <input
              key={search}
              name="q"
              defaultValue={search}
              placeholder="搜尋玩家名字…"
              className="min-w-0 flex-1 rounded-md border border-bdr bg-page px-3 py-1.5 text-sm outline-none focus:border-accent"
            />
            <button
              type="submit"
              className="shrink-0 rounded-md border border-bdr bg-page px-2.5 py-1.5 text-xs text-ink2 hover:bg-wash cursor-pointer"
            >
              搜尋
            </button>
          </form>

          <div className="mb-2 flex items-center justify-between text-xs text-muted tabular-nums">
            <span>共 {playerList.total} 位玩家</span>
            {search && (
              <Link
                href={buildPageHref("/players", 1, {
                  pageParam: "p",
                  params: {
                    player: selected ?? undefined,
                    mp: detailPageParam,
                  },
                })}
                className="text-accent hover:underline"
              >
                清除搜尋
              </Link>
            )}
          </div>

          <div className="flex flex-col gap-0.5">
            {playerList.players.map((item) => {
              const isActive = selected === item.name;
              return (
                <Link
                  key={item.name}
                  href={buildPageHref("/players", 1, {
                    pageParam: "mp",
                    params: {
                      q: search || undefined,
                      p: listPageParam,
                      player: item.name,
                    },
                  })}
                  className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm ${
                    isActive ? "bg-accent text-white" : "hover:bg-wash"
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  <span
                    className={`ml-2 shrink-0 text-xs tabular-nums ${
                      isActive ? "text-white/80" : "text-muted"
                    }`}
                  >
                    {item.matchCount} 場
                  </span>
                </Link>
              );
            })}
            {playerList.players.length === 0 && (
              <p className="px-2 py-4 text-center text-xs text-muted">
                找不到符合的玩家
              </p>
            )}
          </div>

          <Pagination
            basePath="/players"
            pageParam="p"
            page={playerList.page}
            totalPages={playerList.totalPages}
            params={listPaginationParams}
            compact
            className="mt-3 border-t border-grid pt-3"
            ariaLabel="玩家清單分頁"
          />
        </aside>

        <div className="min-w-0 flex-1">
          {!selected ? (
            <p className="rounded-xl border border-dashed border-baseline p-10 text-center text-sm text-muted">
              請從清單選擇一位玩家
            </p>
          ) : !detail ? (
            <p className="rounded-xl border border-dashed border-baseline p-10 text-center text-sm text-muted">
              找不到「{selected}」的場次資料
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <StatTile label="場次" value={detail.summary.matches} />
                <StatTile
                  label={hasAnySpring ? "場均擊敗/清泉" : "場均擊敗"}
                  value={fmtAvg(detail.summary.kills)}
                />
                <StatTile
                  label="場均重傷"
                  value={fmtAvg(detail.summary.deaths)}
                />
                <StatTile
                  label="場均助攻"
                  value={fmtAvg(detail.summary.assists)}
                />
                <StatTile
                  label="總 KDA"
                  value={detail.summary.kda.toFixed(1)}
                />
                <StatTile
                  label="場均對玩家傷害"
                  value={fmtCompact(detail.summary.playerDamage)}
                />
              </div>

              <section className="rounded-xl border border-bdr bg-surface p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">
                    {detail.name} — 各場次「
                    {metrics.find((m) => m.key === metric)!.label}」
                    {detail.totalPages > 1 && `（第 ${detail.page} 頁）`}
                  </h2>
                  {detail.totalPages > 1 && (
                    <span className="text-xs text-muted tabular-nums">
                      圖表顯示本頁 {detail.entries.length} 場；上方場均與總 KDA 為全部{" "}
                      {detail.total} 場統計
                    </span>
                  )}
                </div>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {metrics.map((m) => (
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
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={chartData} margin={{ top: 8, right: 8 }}>
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--grid)"
                      strokeWidth={1}
                    />
                    <XAxis
                      dataKey="label"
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
                      content={<ChartTooltip fmt={fmtInt} />}
                    />
                    <Bar
                      dataKey="value"
                      name={metrics.find((m) => m.key === metric)!.label}
                      fill="var(--accent)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </section>

              <section className="rounded-xl border border-bdr bg-surface p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">各場次明細</h2>
                  {detail.totalPages > 1 && (
                    <p className="text-xs text-muted tabular-nums">
                      第 {detail.page} / {detail.totalPages} 頁 · 顯示第{" "}
                      {detailStart}–{detailEnd} 筆（共 {detail.total} 筆，由新到舊）
                    </p>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-bdr text-left text-xs text-muted">
                        <th className="py-2 pr-3 font-normal">場次</th>
                        <th className="py-2 pr-3 font-normal">陣營</th>
                        <th className="py-2 pr-3 font-normal">職業</th>
                        <th className="py-2 pr-3 text-right font-normal">
                          {killsLabel}
                        </th>
                        <th className="py-2 pr-3 text-right font-normal">重傷</th>
                        <th className="py-2 pr-3 text-right font-normal">助攻</th>
                        <th className="py-2 pr-3 text-right font-normal">KDA</th>
                        <th className="py-2 pr-3 text-right font-normal">
                          對玩家傷害
                        </th>
                        <th className="py-2 pr-3 text-right font-normal">
                          治療值
                        </th>
                        <th className="py-2 text-right font-normal">承受傷害</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {detail.entries.map((e) => (
                        <tr
                          key={`${e.matchId}-${e.stats.id}`}
                          className="border-b border-grid"
                        >
                          <td className="py-2 pr-3">
                            <Link
                              href={`/match/${e.matchId}`}
                              className="hover:text-accent"
                            >
                              {e.matchTitle}
                            </Link>
                            <span className="block text-xs text-muted">
                              <LocalTime iso={e.playedAt ?? e.createdAt} />
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-ink2">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="inline-block size-2 rounded-full"
                                style={{
                                  background:
                                    e.side === 0 ? "var(--ally)" : "var(--enemy)",
                                }}
                              />
                              {e.guildName}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-ink2"><ClassLabel name={e.stats.cls} /></td>
                          <td
                            className="py-2 pr-3 text-right"
                            title={
                              e.stats.springConsumed !== null
                                ? `合計 ${fmtInt(totalKillsOf(e.stats))}`
                                : undefined
                            }
                          >
                            {fmtKills(e.stats.kills, e.stats.springConsumed)}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            {fmtInt(e.stats.deaths)}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            {fmtInt(e.stats.assists)}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            {fmtKda(
                              e.stats.kills,
                              e.stats.deaths,
                              e.stats.assists,
                              e.stats.springConsumed
                            )}
                          </td>
                          <td
                            className="py-2 pr-3 text-right"
                            title={fmtInt(e.stats.playerDamage)}
                          >
                            {fmtCompact(e.stats.playerDamage)}
                          </td>
                          <td
                            className="py-2 pr-3 text-right"
                            title={fmtInt(e.stats.healing)}
                          >
                            {fmtCompact(e.stats.healing)}
                          </td>
                          <td
                            className="py-2 text-right"
                            title={fmtInt(e.stats.damageTaken)}
                          >
                            {fmtCompact(e.stats.damageTaken)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  basePath="/players"
                  pageParam="mp"
                  page={detail.page}
                  totalPages={detail.totalPages}
                  params={detailPaginationParams}
                  ariaLabel="場次明細分頁"
                />
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
