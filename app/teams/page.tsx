import ClassScope from "@/components/ClassScope";
import { redirect } from "next/navigation";
import TeamConfig from "@/components/TeamConfig";
import {
  buildPageHref,
  firstQueryValue,
  parsePageParam,
} from "@/components/Pagination";
import { getCurrentUser } from "@/lib/auth";
import {
  getAllyRosterPage,
  getUserSubRoles,
  getUserTeams,
  type RosterSortKey,
} from "@/lib/data";
import { UNASSIGNED_LABEL } from "@/lib/types";

const PAGE_SIZE = 10;

function parseSortKey(raw: string | undefined): RosterSortKey {
  if (raw === "name" || raw === "matchCount" || raw === "cls") return raw;
  return "cls";
}

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{
    team?: string | string[];
    cls?: string | string[];
    q?: string | string[];
    sort?: string | string[];
    dir?: string | string[];
    page?: string | string[];
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const [userTeams, userSubRoles] = await Promise.all([
    getUserTeams(user.id),
    getUserSubRoles(user.id),
  ]);
  const teamNames = userTeams.map((t) => t.name);
  const subRoleNames = userSubRoles.map((s) => s.name);

  const rawTeam = firstQueryValue(params.team)?.trim() || undefined;
  const teamFilter =
    rawTeam === UNASSIGNED_LABEL || (rawTeam && teamNames.includes(rawTeam))
      ? rawTeam
      : null;

  const clsFilter = firstQueryValue(params.cls)?.trim() ?? "";
  const search = firstQueryValue(params.q)?.trim() ?? "";
  const sortKey = parseSortKey(firstQueryValue(params.sort));
  const rawDir = firstQueryValue(params.dir);
  const sortDesc =
    rawDir === "desc"
      ? true
      : rawDir === "asc"
        ? false
        : sortKey === "matchCount";

  const rawPage = firstQueryValue(params.page);
  const requestedPage = parsePageParam(params.page);

  const rosterPage = await getAllyRosterPage(user.id, {
    teamNames,
    subRoleNames,
    teamFilter,
    clsFilter,
    search,
    sortKey,
    sortDesc,
    page: requestedPage,
    pageSize: PAGE_SIZE,
  });

  const teamInvalid = rawTeam !== undefined && teamFilter === null;
  const pageInvalid =
    rawPage !== undefined &&
    (String(rosterPage.page) !== rawPage || requestedPage !== rosterPage.page);

  if (teamInvalid || pageInvalid) {
    const isDefaultSort = sortKey === "cls" && !sortDesc;
    redirect(
      buildPageHref("/teams", rosterPage.page, {
        params: {
          team: teamFilter ?? undefined,
          cls: clsFilter || undefined,
          q: search || undefined,
          sort: isDefaultSort ? undefined : sortKey,
          dir: isDefaultSort ? undefined : sortDesc ? "desc" : "asc",
        },
      })
    );
  }

  return (
    <ClassScope>
      <TeamConfig
        rosterPage={rosterPage}
        teams={userTeams}
        subRoles={userSubRoles}
        teamFilter={teamFilter}
        clsFilter={clsFilter}
        search={search}
        sortKey={sortKey}
        sortDesc={sortDesc}
      />
    </ClassScope>
  );
}
