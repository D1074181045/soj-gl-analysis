import bcrypt from "bcryptjs";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { sql } from "kysely";

const session = vi.hoisted(() => ({ token: "root" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: session.token }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(path); },
  notFound: () => { throw new Error("404"); },
}));

let store: typeof import("@/lib/db");
let actions: typeof import("@/lib/admin-actions");
let site: typeof import("@/lib/actions");
let data: typeof import("@/lib/admin-data");
let auth: typeof import("@/lib/auth");
let share: typeof import("@/lib/data");
const hash = bcrypt.hashSync("example-pass", 4);

beforeAll(async () => {
  process.env.DB_DIALECT = "sqlite";
  process.env.DATABASE_URL = ":memory:";
  store = await import("@/lib/db");
  await store.ready();
  actions = await import("@/lib/admin-actions");
  site = await import("@/lib/actions");
  data = await import("@/lib/admin-data");
  auth = await import("@/lib/auth");
  share = await import("@/lib/data");
});

beforeEach(async () => {
  session.token = "root";
  const { db } = store;
  await db.deleteFrom("admin_log").execute();
  await db.deleteFrom("class_settings").execute();
  await db.deleteFrom("users").execute();
  await db.updateTable("site_settings").set({
    registration: 1, maintenance: 0, match_limit: 0, upload_mb: 5, version: 0,
  }).execute();
  const names = ["root", "staff", "member"];
  const roles = ["superadmin", "admin", "user"] as const;
  await db.insertInto("users").values(names.map((username, i) => ({
    username, id: i + 1, role: roles[i], password_hash: hash,
  }))).execute();
  await db.insertInto("sessions").values(names.map((token, i) => ({
    token, user_id: i + 1, expires_at: Date.now() + 60000,
  }))).execute();
  await db.insertInto("matches").values({
    user_id: 3, public_id: "random-public-id", title: "測試%_戰報", share_token: "secret-link",
    note: "不應顯示的備註", ally_name: "甲", enemy_name: "乙", ally_count: 1, enemy_count: 1,
  }).execute();
});

afterAll(async () => { await store.db.destroy(); });

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
function run(operation: string, extra: Record<string, string> = {}) {
  return actions.adminAction(form({
    operation, target: "3", role: "user", username: "member", confirmed: "yes",
    reason: "驗證操作", password: "example-pass", ...extra,
  }));
}
const logs = () => store.db.selectFrom("admin_log").selectAll().execute();

it("denies direct reads and writes to members and expired sessions", async () => {
  session.token = "member";
  await expect(data.adminData("users", "", "", 1)).rejects.toThrow("404");
  expect((await run("disable")).error).toBeTruthy();
  await store.db.updateTable("sessions").set({ expires_at: 0 }).execute();
  session.token = "root";
  expect((await run("promote")).error).toBeTruthy();
  expect(await logs()).toHaveLength(0);
});

it("protects staff, the owner and restricted operations even with forged fields", async () => {
  session.token = "staff";
  for (const op of ["reset", "promote", "settings", "constructor"]) {
    expect((await run(op)).error).toBeTruthy();
  }
  await expect(data.adminData("settings", "", "", 1)).rejects.toThrow("404");
  expect((await run("disable", { target: "1", username: "root", role: "superadmin" })).error).toBeTruthy();
  session.token = "root";
  expect((await run("disable", { target: "1", username: "root", role: "superadmin" })).error).toBeTruthy();
  expect((await site.deleteAccountAction({}, form({ password: "example-pass", confirm: "on" }))).error).toBeTruthy();
  expect((await run("promote", { password: "wrong" })).error).toBeTruthy();
  expect((await run("disable", { reason: " " })).error).toBeTruthy();
  expect((await run("disable", { confirmed: "" })).error).toBeTruthy();
  expect(await logs()).toHaveLength(0);
});

it("changes privileges only after reauthentication and invalidates former sessions", async () => {
  expect((await run("promote")).message).toBeTruthy();
  expect(await auth.sessionUser(store.db, "member")).toBeNull();
  expect((await run("demote", { role: "admin" })).message).toBeTruthy();
  expect((await run("signout", { target: "2", username: "staff", role: "admin" })).message).toBeTruthy();
  expect(await auth.sessionUser(store.db, "staff")).toBeNull();
  expect(await logs()).toHaveLength(3);
});

it("revokes all sessions and shares on suspension without deleting matches", async () => {
  session.token = "staff";
  expect((await run("disable")).message).toBeTruthy();
  expect(await auth.sessionUser(store.db, "member")).toBeNull();
  const login = form({ username: "member", password: "example-pass" });
  expect((await site.loginAction({}, login)).error).toBeTruthy();
  expect((await run("enable")).message).toBeTruthy();
  expect(await share.getMatchByShareToken("secret-link")).toBeNull();
  expect(await store.db.selectFrom("matches").select("title").execute()).toHaveLength(1);
  expect(await logs()).toHaveLength(2);
});

it("does not expose private data or revoke a replacement link from a stale page", async () => {
  const { reports } = await data.adminData("matches", "%_", "shared", 1);
  expect(reports?.total).toBe(1);
  const row = reports!.rows[0];
  expect(Object.keys(row).sort()).toEqual(["created_at", "public_id", "revision", "title", "username"]);
  expect(JSON.stringify(row)).not.toContain("secret-link");
  const fields = { target: row.public_id, revision: row.revision! };
  await store.db.updateTable("matches").set({ share_token: "changed" }).execute();
  expect((await run("revoke", fields)).error).toBeTruthy();
  const { reports: updated } = await data.adminData("matches", "", "", 1);
  expect((await run("revoke", { ...fields, revision: updated!.rows[0].revision! })).message).toBeTruthy();
  expect(await share.getMatchByShareToken("changed")).toBeNull();
  expect(JSON.stringify(await logs())).not.toContain("changed");
});

it("rolls back an account suspension when the audit write fails", async () => {
  await sql`CREATE TRIGGER fail_log BEFORE INSERT ON admin_log BEGIN SELECT RAISE(ABORT, 'test failure'); END`.execute(store.db);
  try {
    await expect(run("disable")).rejects.toThrow("test failure");
    expect(await auth.sessionUser(store.db, "member")).toBeTruthy();
    expect(await share.getMatchByShareToken("secret-link")).toBeTruthy();
  } finally { await sql`DROP TRIGGER fail_log`.execute(store.db); }
});

it("limits reset codes to one use, with expiry and no plaintext in logs or storage", async () => {
  const { code } = await run("reset");
  expect(code).toBeTruthy();
  const rows = await store.db.selectFrom("password_resets").selectAll().execute();
  expect(JSON.stringify([rows, await logs()])).not.toContain(code);
  const redeem = (code: string) => actions.redeemResetCode({}, form({ code, password: "new-pass", confirm: "new-pass" }));
  await store.db.updateTable("password_resets").set({ expires_at: 0 }).execute();
  expect((await redeem(code!)).error).toBeTruthy();
  const next = await run("reset");
  expect((await redeem(next.code!)).message).toBeTruthy();
  expect((await redeem(next.code!)).error).toBeTruthy();
  expect(await auth.createSession(3, hash, "user")).toBe(false);
});

it("enforces maintenance for login, registration, current members and public shares", async () => {
  const fields = { version: "0", upload_mb: "3", match_limit: "0", maintenance: "on" };
  expect((await run("settings", fields)).message).toBeTruthy();
  expect((await run("settings", fields)).error).toBeTruthy();
  expect(await auth.sessionUser(store.db, "member")).toBeNull();
  expect(await auth.sessionUser(store.db, "staff")).toBeTruthy();
  expect(await share.getMatchByShareToken("secret-link")).toBeNull();
  expect((await site.loginAction({}, form({ username: "member", password: "example-pass" }))).error).toContain("維護");
  expect((await site.registerAction({}, form({ username: "another", password: "pass123" }))).error).toContain("暫停");
});

it("enforces upload limits independently of client input", async () => {
  const fields = { version: "0", upload_mb: "1", match_limit: "1" };
  expect((await run("settings", { ...fields, upload_mb: "6" })).error).toBeTruthy();
  expect((await run("settings", fields)).message).toBeTruthy();
  session.token = "member";
  const input = new FormData();
  input.set("file", new File([new Uint8Array(1048577)], "large.csv"));
  expect((await site.uploadMatchAction({}, input)).error).toContain("1MB");
  const player = '"甲","素問","1","0","0","1","1","1","1","0","0","0"';
  input.set("file", new File([['"我方","1"', player, '"對方","1"', player].join("\n")], "ok.csv"));
  expect((await site.uploadMatchAction({}, input)).error).toContain("上限");
});

function classForm(extra: Record<string, string> = {}) {
  return form({
    operation: "editClass", target: "", password: "example-pass", confirmed: "yes", reason: "更新流派",
    name: "新流派", aliases: "流派甲，别名", metric: "purify", enabled: "on", position: "1", ...extra,
  });
}

it("restricts class changes and class settings to reauthenticated superadmins", async () => {
  for (const token of ["member", "staff"]) {
    session.token = token;
    await expect(data.adminData("classes", "", "", 1)).rejects.toThrow("404");
    expect((await actions.adminAction(classForm())).error).toBeTruthy();
  }
  session.token = "root";
  expect((await actions.adminAction(classForm({ password: "" }))).error).toBeTruthy();
  expect(await logs()).toHaveLength(0);
});

it("supports adding, renaming and disabling classes without changing existing raw names", async () => {
  const { getClasses } = await import("@/lib/class-data");
  const { makeClassIndex, fallbackTile } = await import("@/lib/classIcons");
  const { metricAppliesToClass } = await import("@/lib/types");
  expect(await getClasses()).toHaveLength(11);
  expect((await actions.adminAction(classForm())).message).toBeTruthy();
  const classes = await getClasses();
  const entry = classes[0];
  expect(entry).toMatchObject({ name: "新流派", tile: fallbackTile, version: 1 });
  const index = makeClassIndex(classes);
  expect(index.find(" 流派甲 ")).toBe(entry);
  expect(metricAppliesToClass("purify", "别名", index)).toBe(true);
  expect(metricAppliesToClass("burn", "流派甲", index)).toBe(false);
  expect(["未知", "神相", "流派甲"].sort(index.compare)).toEqual(["流派甲", "神相", "未知"]);
  const update = classForm({ target: entry.id, version: "1", name: "流派乙", metric: "burn" });
  expect((await actions.adminAction(update)).message).toBeTruthy();
  expect((await actions.adminAction(update)).error).toBeTruthy();
  expect(makeClassIndex(await getClasses()).find("新流派")?.metric).toBe("burn");
  const disable = classForm({ target: entry.id, version: "2", enabled: "", name: "流派乙" });
  expect((await actions.adminAction(disable)).message).toBeTruthy();
  expect(makeClassIndex(await getClasses()).find("流派乙")).toBeUndefined();
  expect((await actions.adminAction(classForm({ name: "流派乙" }))).error).toBeTruthy();
  expect(await logs()).toHaveLength(3);
});

it("retains built-in tile identity when editing a built-in definition", async () => {
  const { getClasses } = await import("@/lib/class-data");
  const update = classForm({ target: "builtin-0", version: "0", name: "九靈", aliases: "九灵", metric: "burn" });
  expect((await actions.adminAction(update)).message).toBeTruthy();
  const classes = await getClasses();
  expect(classes).toHaveLength(11);
  expect(classes[0]).toMatchObject({ tile: 0, name: "九靈", metric: "burn", version: 1 });
  expect((await actions.adminAction(update)).error).toBeTruthy();
});

it("rejects invalid values, duplicate aliases and invalid image files without storing any changes", async () => {
  const invalidCases: Record<string, string>[] = [
    { name: "九灵" }, { name: " " }, { metric: "other" }, { position: "-2" },
    { aliases: "九靈" }, { aliases: "Ａ,A" }, { aliases: "新流派" },
  ];
  for (const invalid of invalidCases) {
    expect((await actions.adminAction(classForm(invalid))).error).toBeTruthy();
  }
  for (const bytes of [new Uint8Array(512 * 1024 + 1), "<svg/>", Buffer.from("89504e470d0a1a0a", "hex")]) {
    const f = classForm();
    f.set("icon", new File([bytes], "icon.png", { type: "image/png" }));
    expect((await actions.adminAction(f)).error).toBeTruthy();
  }
  expect(await logs()).toHaveLength(0);
  expect(await store.db.selectFrom("class_settings").selectAll().execute()).toHaveLength(0);
});

it("re-encodes icons, preserves them during edits, and supports replacing and clearing", async () => {
  const { getClasses } = await import("@/lib/class-data");
  const { GET } = await import("@/app/class-icons/[id]/route");
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile("public/icons/icon-192.png");
  const file = new File([new Uint8Array(bytes)], "icon.png", { type: "image/png" });
  const fetchIcon = (id: string) => GET(new Request("http://localhost"), { params: Promise.resolve({ id }) });
  const add = classForm();
  add.set("icon", file);
  expect((await actions.adminAction(add)).message).toBeTruthy();
  const [item] = await getClasses();
  const response = await fetchIcon(item.iconId!);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(Buffer.from(await response.arrayBuffer()).toString("ascii", 8, 12)).toBe("WEBP");
  const update = classForm({ target: item.id, version: "1" });
  await actions.adminAction(update);
  expect((await getClasses())[0].iconId).toBe(item.iconId);
  update.set("version", "2");
  update.set("icon", file);
  await actions.adminAction(update);
  const [replaced] = await getClasses();
  expect(replaced.iconId).not.toBe(item.iconId);
  expect((await fetchIcon(item.iconId!)).status).toBe(404);
  await actions.adminAction(classForm({ target: item.id, version: "3", clearIcon: "on" }));
  expect((await getClasses())[0].iconId).toBeNull();
  expect((await fetchIcon(replaced.iconId!)).status).toBe(404);
});
