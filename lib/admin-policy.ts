import type { Role } from "./db";

export const roles = { user: "一般使用者", admin: "管理員", superadmin: "超級管理員" } as const;

export function isAdmin(role: Role) {
  return role === "admin" || role === "superadmin";
}

export const operations = {
  disable: "停用帳號", enable: "恢復帳號", signout: "強制登出",
  reset: "產生重設碼", promote: "指派管理員", demote: "撤銷管理員",
  revoke: "撤銷分享", editClass: "職業設定", settings: "變更系統設定",
} as const;

export type Operation = keyof typeof operations;
export function requiresOwnerPassword(op: Operation) {
  return op === "promote" || op === "demote" || op === "reset" || op === "settings" || op === "editClass";
}

export type AccountOperation = Exclude<Operation, "revoke" | "settings" | "editClass">;

export function accountOperations(
  actor: { id: number; role: Role },
  target: { id: number; role: Role; disabled: number },
): AccountOperation[] {
  if (!isAdmin(actor.role) || actor.id === target.id || target.role === "superadmin") return [];
  const owner = actor.role === "superadmin";
  if (target.role === "admin") return owner ? ["demote", "signout"] : [];
  if (target.role !== "user") return [];
  if (target.disabled) return ["enable"];
  return owner ? ["disable", "signout", "reset", "promote"] : ["disable", "signout"];
}
