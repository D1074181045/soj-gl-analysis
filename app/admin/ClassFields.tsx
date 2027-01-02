"use client";

import { useEffect, useState } from "react";
import { ClassIcon } from "@/components/ClassLabel";
import { classMetrics, type GameClass } from "@/lib/classIcons";

export default function ClassFields({ item }: { item: GameClass }) {
  const [preview, setPreview] = useState("");
  const [clear, setClear] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  return (
    <>
      <div className="class-fields">
        <label>職業名稱<input name="name" required maxLength={20} defaultValue={item.name} /></label>
        <label>顯示順序<input name="position" type="number" min={0} max={9999} required defaultValue={item.position} /></label>
        <label>專屬統計
          <select name="metric" defaultValue={item.metric}>
            {Object.entries(classMetrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="self-end pb-2"><input type="checkbox" name="enabled" defaultChecked={item.enabled} /> 啟用職業設定</label>
      </div>
      <label>別名（以逗號分隔）
        <input name="aliases" defaultValue={item.aliases.join("、")} placeholder="例如 素问" maxLength={440} />
        <small>改名時會保留原名作為別名。停用後仍顯示原始紀錄，改用斗笠圖示與通用統計。</small>
      </label>
      <div className="flex items-center gap-3">
        <span className="class-emblem"><ClassIcon item={clear ? { ...item, iconId: null } : item} preview={preview} /></span>
        <label className="min-w-0 flex-1">職業圖示（選填）
          <input name="icon" type="file" accept="image/png,image/webp" disabled={clear}
            onChange={e => {
              const file = e.target.files?.[0];
              const invalid = file && (file.size > 512 * 1024 || !["image/png", "image/webp"].includes(file.type));
              e.target.setCustomValidity(invalid ? "請使用 512 KB 以內的 PNG 或 WebP" : "");
              if (invalid) e.target.reportValidity();
              setPreview(file && !invalid ? URL.createObjectURL(file) : "");
            }} />
          <small>靜態 PNG、WebP，限 512 KB，長寬各不超過 2048 像素。</small>
        </label>
      </div>
      {item.iconId && (
        <label><input type="checkbox" name="clearIcon" disabled={!!preview} checked={clear}
          onChange={e => setClear(e.target.checked)} /> 還原預設圖示</label>
      )}
    </>
  );
}
