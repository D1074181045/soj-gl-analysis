import db, { ready } from "@/lib/db";

// 每次替換都會產生新網址，戰報只需要載入有用到的圖示。
export async function GET(_request: Request, { params }: RouteContext<"/class-icons/[id]">) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) return new Response(null, { status: 404 });
  await ready();
  const item = await db.selectFrom("class_settings").select("icon_webp")
    .where("icon_id", "=", id).executeTakeFirst();
  if (!item?.icon_webp) return new Response(null, { status: 404 });
  return new Response(Buffer.from(item.icon_webp, "base64"), {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
