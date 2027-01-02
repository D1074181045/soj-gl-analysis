import ClassScope from "@/components/ClassScope";
import { notFound, redirect } from "next/navigation";
import MatchView from "@/components/MatchView";
import { getCurrentUser } from "@/lib/auth";
import {
  getMatchForUser,
  getMatchTeamOverrides,
  getTeamAssignments,
  getUserSubRoles,
  getUserTeams,
} from "@/lib/data";

export default async function MatchPage(props: PageProps<"/match/[id]">) {
  const { id } = await props.params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const match = await getMatchForUser(id, user.id);
  if (!match) notFound();
  const [teams, matchTeams, userTeams, userSubRoles] = await Promise.all([
    getTeamAssignments(user.id),
    getMatchTeamOverrides(match.id),
    getUserTeams(user.id),
    getUserSubRoles(user.id),
  ]);
  const teamNames = userTeams.map((t) => t.name);
  const subRoleNames = userSubRoles.map((s) => s.name);

  return (
    <ClassScope>
      <MatchView
        match={match}
        teams={teams}
        matchTeams={matchTeams}
        teamNames={teamNames}
        subRoleNames={subRoleNames}
      />
    </ClassScope>
  );
}
