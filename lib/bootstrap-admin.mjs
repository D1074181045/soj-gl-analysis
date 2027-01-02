// 僅能在伺服器上初始化，不能透過註冊順序或帳號名稱自動取得權限。
import db, { ready } from "./db.ts";

async function bootstrap(username) {
  if (!username) throw new Error("請指定已註冊的帳號名稱");
  await ready();
  await db.transaction().execute(async trx => {
    await trx.updateTable("site_settings").set({ id: 1 }).where("id", "=", 1).execute();
    const existing = await trx.selectFrom("users").select("id").where("role", "=", "superadmin").executeTakeFirst();
    if (existing) throw new Error("已存在超級管理員，無法重複初始化");
    const user = await trx.selectFrom("users").select(["id", "username"])
      .where("username", "=", username).where("disabled", "=", 0).executeTakeFirst();
    if (!user || user.username !== username) throw new Error("找不到名稱完全相符的有效帳號");
    const result = await trx.updateTable("users").set({ role: "superadmin" })
      .where("id", "=", user.id).where("username", "=", username).executeTakeFirst();
    if (!Number(result.numUpdatedRows)) throw new Error("帳號已變更，請重新確認");
    await trx.deleteFrom("sessions").where("user_id", "=", user.id).execute();
    await trx.deleteFrom("password_resets").where("user_id", "=", user.id).execute();
    await trx.insertInto("admin_log").values({
      actor: "伺服器", operation: "初始化超級管理員", target: username, reason: "首次設定",
    }).execute();
  });
  console.log("已設定超級管理員，請重新登入並開啟 /admin。");
}
try {
  await bootstrap(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
