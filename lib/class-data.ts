import type { Kysely, Transaction } from "kysely";
import db, { ready, newPublicId, type Database } from "./db";
import { builtinClasses, classKey, classMetrics, fallbackTile, type ClassMetric, type GameClass } from "./classIcons";

export async function getClasses(conn: Kysely<Database> = db): Promise<GameClass[]> {
  await ready();
  const rows = await conn.selectFrom("class_settings")
    .select(["class_key", "name", "aliases", "metric", "position", "enabled", "icon_id", "version"]).execute();
  const items = new Map(builtinClasses.map(c => [c.id, c]));
  for (const row of rows) {
    items.set(row.class_key, {
      id: row.class_key, name: row.name, aliases: JSON.parse(row.aliases),
      metric: row.metric, position: row.position, enabled: !!row.enabled,
      tile: items.get(row.class_key)?.tile ?? fallbackTile, iconId: row.icon_id, version: row.version,
    });
  }
  return [...items.values()].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, "zh-TW"));
}

// 驗證實際檔案格式、限制解碼尺寸並重新編碼，不直接送出原始上傳檔。
async function encodeIcon(file: File) {
  if (file.size > 512 * 1024) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  const png = bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  const webp = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (!png && !webp) return null;
  const { default: sharp } = await import("sharp");
  try {
    const image = sharp(bytes, { limitInputPixels: 2048 * 2048, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== (png ? "png" : "webp") || (meta.pages ?? 1) !== 1 ||
      meta.width > 2048 || meta.height > 2048) return null;
    const buffer = await image.rotate().resize(96, 96, { fit: "inside" }).webp({ quality: 90 }).toBuffer();
    return buffer.toString("base64");
  } catch {
    return null;
  }
}

// 呼叫端已在站務交易內鎖定設定列，名稱與別名檢查也涵蓋停用中的職業。
export async function saveClass(tx: Transaction<Database>, data: FormData): Promise<{error: string} | {target: string}> {
  const classes = await getClasses(tx);
  const id = String(data.get("target") ?? "");
  const current = classes.find(c => c.id === id);
  if (id && (!current || String(current.version) !== data.get("version"))) {
    return { error: "職業資料已變更，請重新整理後再試" };
  }
  const name = String(data.get("name") ?? "").trim();
  const aliases = String(data.get("aliases") ?? "").split(/[,，、\n]/).map(a => a.trim()).filter(Boolean);
  const metric = String(data.get("metric") ?? "");
  const position = String(data.get("position") ?? "");
  const enabled = Number(data.get("enabled") === "on");
  if (!Object.hasOwn(classMetrics, metric) || !/^\d{1,4}$/.test(position)) return { error: "請確認專屬統計及顯示順序" };
  if (current && classKey(current.name) !== classKey(name) && !aliases.some(a => classKey(a) === classKey(current.name))) {
    aliases.push(current.name);
  }
  const names = [name, ...aliases];
  if (aliases.length > 20 || names.some(n => !n || n.length > 20 || /[,，、\p{C}]/u.test(n))) {
    return { error: "職業名稱和別名各限 1–20 字，別名最多 20 個（含改名前的名稱）" };
  }
  const keys = new Set(names.map(classKey));
  if (keys.size !== names.length) return { error: "職業名稱及別名不可重複" };
  for (const c of classes) {
    if (c.id !== id && [c.name, ...c.aliases].some(n => keys.has(classKey(n)))) {
      return { error: `名稱或別名已由「${c.name}」使用` };
    }
  }
  const file = data.get("icon");
  const clear = data.get("clearIcon") === "on";
  let icon: { icon_id: string | null; icon_webp: string | null } | undefined;
  if (file instanceof File && file.size) {
    if (clear) return { error: "請選擇上傳圖示或還原預設圖示其中一項" };
    const encoded = await encodeIcon(file);
    if (!encoded) return { error: "請使用有效的靜態 PNG 或 WebP，限制 512 KB、長寬各 2048 像素以內" };
    icon = { icon_id: newPublicId(), icon_webp: encoded };
  } else if (clear) {
    icon = { icon_id: null, icon_webp: null };
  }

  const values = {
    name, aliases: JSON.stringify(aliases), metric: metric as ClassMetric, enabled,
    position: Number(position), version: (current?.version ?? 0) + 1,
  };
  if (current?.version) {
    await tx.updateTable("class_settings").set({ ...values, ...icon }).where("class_key", "=", current.id).execute();
  } else {
    await tx.insertInto("class_settings").values({
      class_key: current?.id ?? newPublicId(), icon_id: null, icon_webp: null, ...values, ...icon,
    }).execute();
  }
  const label = current && current.name !== name ? `${current.name} → ${name}` : name;
  return { target: [
    current ? `編輯「${label}」` : `新增「${name}」`, enabled ? "啟用" : "停用",
    `順序 ${values.position}`, `專屬統計 ${classMetrics[values.metric]}`,
    aliases.length ? `別名 ${aliases.join("、")}` : "無別名", icon && (clear ? "還原圖示" : "上傳圖示"),
  ].filter(Boolean).join(" · ") };
}
