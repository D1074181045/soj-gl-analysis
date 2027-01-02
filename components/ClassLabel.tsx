"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { defaultIndex, fallbackTile, makeClassIndex, type GameClass } from "@/lib/classIcons";

const ClassContext = createContext(defaultIndex);

export function ClassProvider({ classes, children }: { classes: GameClass[]; children: ReactNode }) {
  const index = useMemo(() => makeClassIndex(classes), [classes]);
  return <ClassContext.Provider value={index}>{children}</ClassContext.Provider>;
}

export function useClasses() {
  return useContext(ClassContext);
}

export function ClassIcon({ item, preview }: { item?: GameClass; preview?: string }) {
  const index = item?.tile ?? fallbackTile;
  const url = preview || (item?.iconId && `/class-icons/${item.iconId}`);
  return (
    <span aria-hidden="true" className="class-icon" style={url
      ? { mask: "none", background: `url("${url}") center / contain no-repeat` }
      : { maskPosition: `${index % 4 * 100 / 3}% ${Math.floor(index / 4) * 50}%` }} />
  );
}

export default function ClassLabel({ name }: { name: string }) {
  const item = useClasses().find(name);
  return (
    <span className="class-label">
      <ClassIcon item={item} />
      {name}
    </span>
  );
}
