"use client";

import ClassLabel, { useClasses } from "./ClassLabel";
import { useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AllyRosterPage, RosterSortKey } from "@/lib/data";
import type { TeamMap, UserSubRole, UserTeam } from "@/lib/types";
import { UNASSIGNED_LABEL } from "@/lib/types";
import {
  addSubRoleAction,
  addTeamAction,
  clearTeamAssignmentAction,
  deleteSubRoleAction,
  deleteTeamAction,
  renameSubRoleAction,
  renameTeamAction,
  setTeamAssignmentAction,
} from "@/lib/actions";
import Dropdown from "./Dropdown";
import Pagination, { buildPageHref } from "./Pagination";

interface NamedItem {
  id: number;
  name: string;
}
interface ListResult {
  error?: string;
  items?: NamedItem[];
}

function defaultDescFor(key: RosterSortKey): boolean {
  return key === "matchCount";
}

function buildTeamsParams({
  team,
  cls,
  q,
  sort,
  desc,
}: {
  team: string | null;
  cls: string;
  q: string;
  sort: RosterSortKey;
  desc: boolean;
}): Record<string, string | undefined> {
  const isDefaultSort = sort === "cls" && !desc;
  return {
    team: team ?? undefined,
    cls: cls || undefined,
    q: q || undefined,
    sort: isDefaultSort ? undefined : sort,
    dir: isDefaultSort ? undefined : desc ? "desc" : "asc",
  };
}

export default function TeamConfig({
  rosterPage,
  teams,
  subRoles,
  teamFilter,
  clsFilter,
  search,
  sortKey,
  sortDesc,
}: {
  rosterPage: AllyRosterPage;
  teams: UserTeam[];
  subRoles: UserSubRole[];
  teamFilter: string | null;
  clsFilter: string;
  search: string;
  sortKey: RosterSortKey;
  sortDesc: boolean;
}) {
  const router = useRouter();
  const { compare } = useClasses();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [assignments, applyOptimistic] = useOptimistic<
    TeamMap,
    { name: string; value: TeamMap[string] | null }
  >(rosterPage.assignments, (state, action) => {
    if (action.value === null) {
      const next = { ...state };
      delete next[action.name];
      return next;
    }
    return { ...state, [action.name]: action.value };
  });

  const teamNames = teams.map((t) => t.name);
  const subRoleNames = subRoles.map((s) => s.name);
  const counts = rosterPage.teamCounts;
  const subCounts = rosterPage.subCounts;

  const baseParams = buildTeamsParams({
    team: teamFilter,
    cls: clsFilter,
    q: search,
    sort: sortKey,
    desc: sortDesc,
  });

  const hrefWith = (
    overrides: Partial<{
      team: string | null;
      cls: string;
      q: string;
      sort: RosterSortKey;
      desc: boolean;
    }>,
    page = 1
  ) =>
    buildPageHref("/teams", page, {
      params: buildTeamsParams({
        team: overrides.team !== undefined ? overrides.team : teamFilter,
        cls: overrides.cls !== undefined ? overrides.cls : clsFilter,
        q: overrides.q !== undefined ? overrides.q : search,
        sort: overrides.sort !== undefined ? overrides.sort : sortKey,
        desc: overrides.desc !== undefined ? overrides.desc : sortDesc,
      }),
    });

  const sortHref = (key: RosterSortKey) => {
    const nextDesc = sortKey === key ? !sortDesc : defaultDescFor(key);
    return hrefWith({ sort: key, desc: nextDesc }, 1);
  };

  // ===== 玩家分團（樂觀更新＋Server Action 重新驗證後端資料）=====
  const setMain = (name: string, mainTeam: string) => {
    const prev = assignments[name];
    if (prev?.mainTeam === mainTeam) return; // 主團必選，不允許點擊取消
    const subRole = prev?.subRole ?? null;
    setError(null);
    startTransition(async () => {
      applyOptimistic({ name, value: { mainTeam, subRole } });
      const res = await setTeamAssignmentAction(name, mainTeam, subRole);
      if (res.error) setError(res.error);
    });
  };

  const setSub = (name: string, subRole: string) => {
    const prev = assignments[name];
    if (!prev) return; // 副職需先有主團
    const next = prev.subRole === subRole ? null : subRole; // 再點一次取消
    setError(null);
    startTransition(async () => {
      applyOptimistic({ name, value: { ...prev, subRole: next } });
      const res = await setTeamAssignmentAction(name, prev.mainTeam, next);
      if (res.error) setError(res.error);
    });
  };

  const clear = (name: string) => {
    if (!assignments[name]) return;
    setError(null);
    startTransition(async () => {
      applyOptimistic({ name, value: null });
      await clearTeamAssignmentAction(name);
    });
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const nextQ = String(formData.get("q") ?? "").trim();
    router.push(hrefWith({ q: nextQ }, 1));
  };

  const filterChips: [string | null, string][] = [
    [null, `全部（${rosterPage.totalRoster}）`],
    [UNASSIGNED_LABEL, `${UNASSIGNED_LABEL}（${counts[UNASSIGNED_LABEL] ?? 0}）`],
    ...teamNames.map((n): [string, string] => [n, `${n}（${counts[n] ?? 0}）`]),
  ];

  const start =
    rosterPage.totalFiltered === 0
      ? 0
      : (rosterPage.page - 1) * rosterPage.pageSize + 1;
  const end = start + rosterPage.entries.length - 1;

  return (
    <div className="flex flex-col gap-5">
      <header className="landscape page-intro">
        <h1 className="text-xl font-semibold">陣容配置</h1>
        <p className="mt-1 text-sm text-ink2">
          每位玩家需選一個主團，另可選一個副職，再點一次即可取消。配置套用至所有場次，也能在單場戰報中個別調整。
        </p>
      </header>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <NameListEditor
          title="主團管理"
          hint="點名稱可改名，改名會同步更新所有已分配的玩家"
          placeholder="新主團名稱"
          items={teams}
          counts={counts}
          add={async (n) => {
            const r = await addTeamAction(n);
            return { error: r.error, items: r.teams };
          }}
          rename={async (id, n) => {
            const r = await renameTeamAction(id, n);
            return { error: r.error, items: r.teams };
          }}
          remove={async (id) => {
            const r = await deleteTeamAction(id);
            return { error: r.error, items: r.teams };
          }}
          confirmDelete={(item) => {
            const n = counts[item.name] ?? 0;
            return (
              `確定刪除主團「${item.name}」？` +
              (n > 0
                ? `\n已分到此團的 ${n} 位玩家（含各場的本場調整）將變為未分團。`
                : "")
            );
          }}
          onRenamed={(oldName, newName) => {
            if (teamFilter === oldName) {
              router.replace(hrefWith({ team: newName }, 1));
            }
          }}
          onDeleted={(name) => {
            if (teamFilter === name) {
              router.replace(hrefWith({ team: null }, 1));
            }
          }}
        />
        <NameListEditor
          title="副職管理"
          hint="副職為選填，刪除後引用它的玩家改為無副職"
          placeholder="新副職名稱"
          items={subRoles}
          counts={subCounts}
          add={async (n) => {
            const r = await addSubRoleAction(n);
            return { error: r.error, items: r.subRoles };
          }}
          rename={async (id, n) => {
            const r = await renameSubRoleAction(id, n);
            return { error: r.error, items: r.subRoles };
          }}
          remove={async (id) => {
            const r = await deleteSubRoleAction(id);
            return { error: r.error, items: r.subRoles };
          }}
          confirmDelete={(item) => {
            const n = subCounts[item.name] ?? 0;
            return (
              `確定刪除副職「${item.name}」？` +
              (n > 0 ? `\n引用此副職的 ${n} 位玩家將改為無副職（主團不變）。` : "")
            );
          }}
        />
      </div>

      {rosterPage.totalRoster === 0 ? (
        <p className="rounded-xl border border-dashed border-baseline p-8 text-center text-sm text-muted">
          尚無我方玩家名單，請先到
          <Link href="/dashboard" className="mx-1 text-accent hover:underline">
            我的場次
          </Link>
          上傳幫戰結算 CSV。
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {filterChips.map(([key, label]) => (
              <Link
                key={key ?? "__all__"}
                href={hrefWith({ team: key }, 1)}
                className={`rounded-full px-3 py-1 text-xs ${
                  teamFilter === key
                    ? "bg-accent text-white"
                    : "border border-bdr text-ink2 hover:bg-wash"
                }`}
              >
                {label}
              </Link>
            ))}
            <Dropdown
              showClassIcons
              value={clsFilter}
              onChange={(next) => router.push(hrefWith({ cls: next }, 1))}
              className="w-32"
              options={[
                { value: "", label: "全部職業" },
                ...[...rosterPage.classes].sort(compare).map((c) => ({ value: c, label: c })),
              ]}
            />
            <form
              onSubmit={handleSearchSubmit}
              className="inline-flex items-center gap-1.5"
            >
              <input
                key={search}
                name="q"
                defaultValue={search}
                placeholder="搜尋玩家名字…"
                className="w-40 rounded-md border border-bdr bg-surface px-3 py-1.5 text-sm outline-none focus:border-accent"
              />
              <button
                type="submit"
                className="rounded-md border border-bdr bg-surface px-2.5 py-1.5 text-xs text-ink2 hover:bg-wash cursor-pointer"
              >
                搜尋
              </button>
              {search && (
                <Link
                  href={hrefWith({ q: "" }, 1)}
                  className="text-xs text-accent hover:underline"
                >
                  清除
                </Link>
              )}
            </form>
            <span className="ml-auto text-xs text-muted tabular-nums">
              {isPending
                ? "儲存中…"
                : rosterPage.totalPages > 1
                  ? `第 ${rosterPage.page} / ${rosterPage.totalPages} 頁 · 顯示第 ${start}–${end} 筆（共 ${rosterPage.totalFiltered} 筆）`
                  : "變更會即時儲存"}
            </span>
          </div>

          {error && <p className="text-sm text-bad">{error}</p>}

          <div className="overflow-x-auto rounded-xl border border-bdr bg-surface">
            <table className="roster w-full text-sm">
              <thead>
                <tr className="border-b border-bdr text-left text-xs text-muted">
                  <th className="px-4 py-2.5 font-normal">
                    <Link
                      href={sortHref("name")}
                      className="hover:text-ink"
                    >
                      玩家{sortKey === "name" && (sortDesc ? " ↓" : " ↑")}
                    </Link>
                  </th>
                  <th className="px-3 py-2.5 font-normal">
                    <Link
                      href={sortHref("cls")}
                      className="hover:text-ink"
                    >
                      職業{sortKey === "cls" && (sortDesc ? " ↓" : " ↑")}
                    </Link>
                  </th>
                  <th className="px-3 py-2.5 text-right font-normal">
                    <Link
                      href={sortHref("matchCount")}
                      className="hover:text-ink"
                    >
                      場次{sortKey === "matchCount" && (sortDesc ? " ↓" : " ↑")}
                    </Link>
                  </th>
                  <th className="px-3 py-2.5 font-normal">主團（必選）</th>
                  <th className="px-3 py-2.5 font-normal">副職（可不選）</th>
                  <th className="px-3 py-2.5 font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {rosterPage.entries.map((r) => {
                  const a = assignments[r.name];
                  return (
                    <tr key={r.name} className="border-b border-grid">
                      <td className="px-4 py-2 font-medium">{r.name}</td>
                      <td className="px-3 py-2 text-ink2"><ClassLabel name={r.cls} /></td>
                      <td className="px-3 py-2 text-right text-ink2 tabular-nums">
                        {r.matchCount}
                      </td>
                      <td className="px-3 py-2">
                        <span className="role-label">主團</span>
                        {teamNames.length === 0 ? (
                          <span className="text-xs text-muted">
                            請先在上方新增主團
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {teamNames.map((t) => (
                              <button
                                key={t}
                                onClick={() => setMain(r.name, t)}
                                className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                                  a?.mainTeam === t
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
                      <td className="px-3 py-2">
                        <span className="role-label">副職</span>
                        {subRoleNames.length === 0 ? (
                          <span className="text-xs text-muted">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {subRoleNames.map((s) => (
                              <button
                                key={s}
                                onClick={() => setSub(r.name, s)}
                                disabled={!a}
                                title={a ? undefined : "請先選擇主團"}
                                className={`rounded-md px-2.5 py-1 text-xs ${
                                  a?.subRole === s
                                    ? "bg-accent text-white cursor-pointer"
                                    : a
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
                      <td className="px-3 py-2">
                        {a && (
                          <button
                            onClick={() => clear(r.name)}
                            className="text-xs text-muted hover:text-bad cursor-pointer"
                            title="清除此玩家的分團設定"
                          >
                            清除
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {rosterPage.entries.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-sm text-muted"
                    >
                      沒有符合條件的玩家
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            basePath="/teams"
            page={rosterPage.page}
            totalPages={rosterPage.totalPages}
            params={baseParams}
            ariaLabel="陣容名單分頁"
          />
        </>
      )}
    </div>
  );
}

// 名稱清單管理（主團／副職共用）：新增、點名稱改名、刪除
function NameListEditor({
  title,
  hint,
  placeholder,
  items,
  counts,
  add,
  rename,
  remove,
  confirmDelete,
  onRenamed,
  onDeleted,
}: {
  title: string;
  hint: string;
  placeholder: string;
  items: NamedItem[];
  counts: Record<string, number>;
  add: (name: string) => Promise<ListResult>;
  rename: (id: number, name: string) => Promise<ListResult>;
  remove: (id: number) => Promise<ListResult>;
  confirmDelete: (item: NamedItem) => string;
  onRenamed?: (oldName: string, newName: string) => void;
  onDeleted?: (name: string) => void;
}) {
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const cancelRef = useRef(false);

  const handleAdd = () => {
    const name = newName.trim();
    if (!name) return;
    setError(null);
    startTransition(async () => {
      const res = await add(name);
      if (res.error) setError(res.error);
      else if (res.items) setNewName("");
    });
  };

  const commitRename = (item: NamedItem) => {
    const name = editingName.trim();
    setEditingId(null);
    if (!name || name === item.name) return;
    setError(null);
    startTransition(async () => {
      const res = await rename(item.id, name);
      if (res.error) setError(res.error);
      else if (res.items) onRenamed?.(item.name, name);
    });
  };

  const handleDelete = (item: NamedItem) => {
    if (!confirm(confirmDelete(item))) return;
    setError(null);
    startTransition(async () => {
      const res = await remove(item.id);
      if (res.error) setError(res.error);
      else if (res.items) onDeleted?.(item.name);
    });
  };

  return (
    <section className="rounded-xl border border-bdr bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-xs text-muted">
          {items.length} 個・{hint}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="inline-flex items-center gap-1.5 rounded-md border border-bdr bg-page px-2 py-1 text-sm"
          >
            {editingId === item.id ? (
              <input
                autoFocus
                value={editingName}
                maxLength={12}
                onChange={(e) => setEditingName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    cancelRef.current = true;
                    e.currentTarget.blur();
                  }
                }}
                onBlur={() => {
                  if (cancelRef.current) {
                    cancelRef.current = false;
                    setEditingId(null);
                    return;
                  }
                  commitRename(item);
                }}
                className="w-24 rounded border border-bdr bg-surface px-1.5 py-0.5 text-sm outline-none focus:border-accent"
              />
            ) : (
              <button
                onClick={() => {
                  setEditingId(item.id);
                  setEditingName(item.name);
                }}
                title="點擊改名"
                className="cursor-pointer hover:text-accent"
              >
                {item.name}
              </button>
            )}
            <span className="text-xs text-muted tabular-nums">
              {counts[item.name] ?? 0} 人
            </span>
            <button
              onClick={() => handleDelete(item)}
              aria-label={`刪除 ${item.name}`}
              title="刪除"
              className="ml-0.5 text-muted hover:text-bad cursor-pointer"
            >
              ✕
            </button>
          </div>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAdd();
          }}
          className="inline-flex items-center gap-1.5"
        >
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={placeholder}
            maxLength={12}
            className="w-32 rounded-md border border-bdr bg-page px-2.5 py-1 text-sm outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={!newName.trim() || isPending}
            className="rounded-md bg-accent px-3 py-1 text-sm text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            新增
          </button>
        </form>
      </div>
      {error && <p className="mt-2 text-sm text-bad">{error}</p>}
    </section>
  );
}
