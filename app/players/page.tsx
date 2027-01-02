import ClassScope from "@/components/ClassScope";
import { redirect } from "next/navigation";
import PlayerCompare from "@/components/PlayerCompare";
import {
  buildPageHref,
  firstQueryValue,
  parsePageParam,
} from "@/components/Pagination";
import { getCurrentUser } from "@/lib/auth";
import { getPlayerDetailPage, getPlayerNamesPage } from "@/lib/data";

const PAGE_SIZE = 10;

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    p?: string | string[];
    player?: string | string[];
    mp?: string | string[];
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const rawQ = firstQueryValue(params.q);
  const search = rawQ?.trim() ?? "";
  const rawP = firstQueryValue(params.p);
  const requestedListPage = parsePageParam(params.p);
  const rawPlayer = firstQueryValue(params.player);
  const selected = rawPlayer?.trim() || null;
  const rawMp = firstQueryValue(params.mp);
  const requestedDetailPage = parsePageParam(params.mp);

  const [playerList, detail] = await Promise.all([
    getPlayerNamesPage(user.id, {
      search,
      page: requestedListPage,
      pageSize: PAGE_SIZE,
    }),
    selected
      ? getPlayerDetailPage(user.id, selected, {
          page: requestedDetailPage,
          pageSize: PAGE_SIZE,
        })
      : Promise.resolve(null),
  ]);

  const listPageInvalid =
    rawP !== undefined &&
    (String(playerList.page) !== rawP || requestedListPage !== playerList.page);
  const detailPageInvalid =
    rawMp !== undefined &&
    (!detail ||
      String(detail.page) !== rawMp ||
      requestedDetailPage !== detail.page);

  if (listPageInvalid || detailPageInvalid) {
    redirect(
      buildPageHref("/players", playerList.page, {
        pageParam: "p",
        params: {
          q: search || undefined,
          player: selected ?? undefined,
          mp: detail && detail.page > 1 ? String(detail.page) : undefined,
        },
      })
    );
  }

  return (
    <ClassScope>
      <PlayerCompare
        playerList={playerList}
        detail={detail}
        search={search}
        selected={selected}
      />
    </ClassScope>
  );
}
