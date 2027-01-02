import Link from "next/link";
import { Icon } from "@/components/Icon";
import LocalTime from "@/components/LocalTime";
import Pagination, { firstQueryValue, parsePageParam } from "@/components/Pagination";
import { adminData, filters, sections, type Section } from "@/lib/admin-data";
import { accountOperations, roles } from "@/lib/admin-policy";
import { fmtInt } from "@/lib/format";
import Controls from "./Controls";
import ClassManager from "./ClassManager";
import "./admin.css";

const shortNames = { overview: "總覽", users: "帳號", matches: "戰報", logs: "紀錄", classes: "職業", settings: "設定" };

function href(tab: Section, filter = "") {
  return tab === "overview" ? "/admin" : `/admin?tab=${tab}${filter ? "&filter=" + filter : ""}`;
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const rawTab = firstQueryValue(params.tab) ?? "";
  const tab = Object.hasOwn(sections, rawTab) ? rawTab as Section : "overview";
  const q = firstQueryValue(params.q)?.trim().slice(0, 100) ?? "";
  const filter = firstQueryValue(params.filter) ?? "";
  const { actor, counts, accounts, reports, history, settings, classes } = await adminData(tab, q, filter, parsePageParam(params.page));
  const list = accounts ?? reports ?? history;
  const cards = counts && [
    ["帳號總數", counts.users, "person", href("users")],
    ["戰報總數", counts.matches, "chart", href("matches")],
    ["分享中", counts.shared, "share", href("matches", "shared")],
    ["已停用帳號", counts.disabled, "shield", href("users", "disabled")],
  ] as const;
  const options = tab === "overview" || tab === "settings" || tab === "classes" ? null : filters[tab];
  const searchLabel = tab === "users" ? "搜尋帳號" : tab === "matches" ? "搜尋標題或上傳者" : "搜尋操作者、對象或原因";
  return (
    <div className="admin">
      <nav className="admin-tabs" aria-label="管理後台">
        {(Object.keys(sections) as Section[]).map(key =>
          (key === "settings" || key === "classes") && actor.role !== "superadmin" ? null : (
            <Link key={key} href={href(key)} aria-label={sections[key]} aria-current={tab === key ? "page" : undefined}>
              <span className="hidden sm:inline">{sections[key]}</span>
              <span className="sm:hidden">{shortNames[key]}</span>
            </Link>
          )
        )}
      </nav>
      <header className="landscape page-intro">
        <span className="text-sm tracking-widest text-ink2">管理後台 · {roles[actor.role]}</span>
        <h1>{sections[tab]}</h1>
      </header>
      {cards && (
        <div className="admin-cards">
          {cards.map(([label, count, icon, url]) => (
            <Link key={label} className="admin-box" href={url}>
              <div>{label}<strong>{fmtInt(count)}</strong></div>
              <span><Icon name={icon} size={22} /></span>
            </Link>
          ))}
        </div>
      )}
      {options && list && (
        <form key={JSON.stringify([tab, q, filter])} className="admin-search" action="/admin">
          <input name="tab" value={tab} type="hidden" />
          <input name="q" type="search" aria-label={searchLabel} placeholder={searchLabel} maxLength={100} defaultValue={q} />
          <select name="filter" aria-label="篩選" defaultValue={filter}>
            <option value="">全部{tab === "logs" ? "操作" : "狀態"}</option>
            {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <button className="primary-action">查詢</button>
          {(q || filter) && <Link href={href(tab)}>清除</Link>}
          <span className="text-ink2">共 {fmtInt(list.total)} 筆</span>
        </form>
      )}
      <div className={counts ? "admin-pair" : undefined}>
        {classes && <ClassManager classes={classes} />}
        {accounts && (
          <section className="admin-box">
            <h2>帳號清單</h2>
            {accounts.rows.map(u => {
              const actions = accountOperations(actor, u);
              return (
                <div className="admin-row" key={u.id}>
                  <div>
                    <b>{u.username}{u.id === actor.id && "（你）"}</b> · {roles[u.role]}
                    <small>註冊於 <LocalTime iso={u.created_at} /> · {fmtInt(u.matches)} 場戰報 · {fmtInt(u.shared)} 場分享中</small>
                  </div>
                  <span className={u.disabled ? "text-bad" : "text-good"}>{u.disabled ? "已停用" : "正常"}</span>
                  {actions.length > 0 && <Controls
                    key={actions.join()} actions={actions} name={u.username} shared={u.shared}
                    fields={{ target: String(u.id), role: u.role, username: u.username }} />}
                </div>
              );
            })}
            {!accounts.total && <p>找不到符合條件的帳號。</p>}
          </section>
        )}
        {reports && (
          <section className="admin-box">
            <div className="admin-head">
              <h2>{counts ? "最近上傳" : "戰報清單"}</h2>
              {counts && <Link href={href("matches")}>查看全部 →</Link>}
            </div>
            {reports.rows.map(m => (
              <div className="admin-row" key={m.public_id}>
                <div>
                  <b>{m.title}</b>
                  <small>{m.username} · <LocalTime iso={m.created_at} /> 上傳</small>
                </div>
                <span className={m.revision ? "text-good" : "text-ink2"}>{m.revision ? "分享中" : "未分享"}</span>
                {m.revision ? <Controls actions={["revoke"]} name={m.username + "／" + m.title}
                  fields={{ target: m.public_id, revision: m.revision }} /> : <span aria-hidden className="admin-empty">—</span>}
              </div>
            ))}
            {!reports.total && <p>目前沒有符合條件的戰報。</p>}
          </section>
        )}
        {history && (
          <section className="admin-box">
            <div className="admin-head">
              <h2>{counts ? "近期操作" : "操作明細"}</h2>
              {counts && <Link href={href("logs")}>查看全部 →</Link>}
            </div>
            {history.rows.map(entry => (
              <div key={entry.id} className="admin-entry">
                <div className="admin-head"><b>{entry.operation}</b><LocalTime iso={entry.created_at} /></div>
                <p className={counts ? "line-clamp-1" : undefined}>{entry.target}</p>
                <small className={counts ? "line-clamp-1" : undefined}>{entry.actor} · {entry.reason}</small>
              </div>
            ))}
            {!history.total && <p>目前沒有符合條件的紀錄。</p>}
          </section>
        )}
        {settings && (
          <section className="admin-box">
            <div className="admin-head">
              <h2>全站設定</h2>
              <Controls key={settings.version} actions={["settings"]} name="全站" settings={settings}
                fields={{ version: String(settings.version) }} />
            </div>
            <dl>
              {[
                ["帳號註冊", settings.registration ? "開放" : "關閉"],
                ["維護模式", settings.maintenance ? "開啟" : "關閉"],
                ["CSV 上限", `${settings.upload_mb} MB`],
                ["每帳號戰報上限", settings.match_limit ? fmtInt(settings.match_limit) + " 場" : "不限"],
              ].map(([label, value]) => (
                <div key={label} className="admin-row"><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            <p className="text-sm text-ink2">維護期間會暫停註冊。降低場次上限只會限制新增戰報，仍可編輯舊場次。</p>
          </section>
        )}
      </div>
      {!counts && list && <Pagination basePath="/admin" page={list.page} totalPages={list.totalPages}
        params={{ tab, q, filter }} compact />}
    </div>
  );
}
