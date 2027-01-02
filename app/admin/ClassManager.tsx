"use client";

import { useState } from "react";
import { ClassIcon } from "@/components/ClassLabel";
import { classKey, classMetrics, fallbackTile, type GameClass } from "@/lib/classIcons";
import Controls from "./Controls";

export default function ClassManager({ classes }: { classes: GameClass[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const filtered = classes.filter(c =>
    (status === "all" || c.enabled === (status === "active")) &&
    [c.name, ...c.aliases].some(s => classKey(s).includes(classKey(query)))
  );
  const empty: GameClass = {
    id: "", aliases: [], name: "", enabled: true, tile: fallbackTile, metric: "none", iconId: null,
    version: 0, position: Math.min(9999, (classes.at(-1)?.position ?? 0) + 10),
  };

  return (
    <section className="class-manager">
      <div className="admin-search">
        <input type="search" placeholder="搜尋職業或別名" aria-label="搜尋職業或別名"
          value={query} onChange={e => setQuery(e.target.value)} />
        <select value={status} aria-label="職業狀態" onChange={e => setStatus(e.target.value)}>
          <option value="all">全部狀態</option>
          <option value="active">已啟用</option>
          <option value="disabled">已停用</option>
        </select>
        <Controls actions={["editClass"]} fields={{ target: "" }} name="新增流派" classItem={empty} />
      </div>
      <div className="admin-head my-4 text-ink2">
        <span>共 {filtered.length} 個職業</span>
        <span>依顯示順序排列，數字越小越靠前。</span>
      </div>
      <div className="class-grid">
        {filtered.map(c => (
          <article key={c.id} className="admin-box">
            <header className="flex items-center gap-3">
              <span className="class-emblem"><ClassIcon item={c} /></span>
              <div className="min-w-0 flex-1">
                <h2>{c.name}</h2>
                <small>{c.iconId ? "自訂圖示" : c.tile === fallbackTile ? "預設斗笠" : "內建圖示"}</small>
              </div>
              <span className={c.enabled ? "text-good" : "text-ink2"}>{c.enabled ? "已啟用" : "已停用"}</span>
            </header>
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 py-4">
              <dt>別名</dt><dd>{c.aliases.join("、") || "—"}</dd>
              <dt>專屬統計</dt><dd>{classMetrics[c.metric]}</dd>
            </dl>
            <footer className="admin-head mt-auto border-t border-grid pt-3">
              <small>顯示順序 {c.position}</small>
              <Controls key={c.version} actions={["editClass"]} name={c.name}
                fields={{ target: c.id, version: String(c.version) }} classItem={c} />
            </footer>
          </article>
        ))}
      </div>
      {!filtered.length && <p className="admin-box text-center">找不到符合條件的職業。</p>}
    </section>
  );
}
