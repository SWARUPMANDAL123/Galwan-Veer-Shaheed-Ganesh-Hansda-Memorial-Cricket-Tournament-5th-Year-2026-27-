import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { MatchManager } from "@/components/match-manager";

export const dynamic = "force-dynamic";

export default async function MatchesAdminPage() {
  const user = (await auth())!.user;
  if (user.role === Role.VIEWER) redirect("/");
  const tournamentScope = user.role === Role.SUPER_ADMIN ? {} : { admins: { some: { userId: user.id } } };
  const [matches, tournaments, teams] = await Promise.all([
    prisma.match.findMany({
      where: user.role === Role.SUPER_ADMIN
        ? {}
        : user.role === Role.TOURNAMENT_ADMIN
          ? { tournament: tournamentScope }
          : { scorers: { some: { userId: user.id } } },
      include: { tournament: { select: { name: true } }, teamA: true, teamB: true },
      orderBy: { scheduledAt: "desc" },
    }),
    prisma.tournament.findMany({
      where: user.role === Role.SUPER_ADMIN ? {} : { admins: { some: { userId: user.id } } },
      select: { id: true, name: true, overs: true },
      orderBy: { name: "asc" },
    }),
    prisma.team.findMany({
      where: user.role === Role.SUPER_ADMIN ? {} : { tournament: tournamentScope },
      select: { id: true, name: true, shortName: true, tournamentId: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return <MatchManager
    matches={matches.map((match) => ({ ...match, scheduledAt: match.scheduledAt.toISOString() }))}
    tournaments={tournaments}
    teams={teams}
    role={user.role}
  />;
}
