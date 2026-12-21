"use client";

import { useSyncExternalStore } from "react";
import { fmtDate } from "@/lib/format";

const subscribe = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => "UTC";

// 伺服器和第一次瀏覽器渲染使用相同時區，接手後改用裝置的本地時間。
export default function LocalTime({ iso, dateOnly = false }: { iso: string; dateOnly?: boolean }) {
  const zone = useSyncExternalStore(subscribe, browserZone, serverZone);
  const text = fmtDate(iso, zone);
  return <time dateTime={iso}>{dateOnly ? text.split(" ")[0] : text}</time>;
}
